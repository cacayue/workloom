/**
 * Pi SDK coordinator: orchestrates validate -> preflight -> round ->
 * result-only recovery -> normalized envelope. Session/credential/context
 * details live in pi-session-adapter.mts and sdk-round-runner.mts; the result
 * contract lives in result-contract.mts.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createEventWriter, restrictFileAccess, sanitize, writeJsonAtomically } from "./event-sink.mts";
import { validateTaskConfig, createSessionManager } from "./pi-session-adapter.mts";
import { runSdkRound } from "./sdk-round-runner.mts";
import { piFailureEnvelope } from "./pi-result-adapter.mts";

const RESULT_RECOVERY_MESSAGE =
  "Immediately call submit_pi_agent_task_result based on the already completed work. Do not read, edit, or run anything else.";

function failedResult(message: string) {
  return {
    status: "FAILED_CLOSED",
    summary: sanitize(message),
    changedFiles: [],
    commands: [],
    evidenceRefs: [],
    nextAction: "STOP",
  };
}

/** Keep raw, resumable model context local to the current OS user on POSIX hosts. */
export async function restrictSessionAccess(sessionDirectory: string, sessionPath: string) {
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
}

export async function restrictExistingSessionAccess(sessionDirectory: string, sessionPath: string) {
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
}

/** Run a bounded Pi SDK task from already parsed JSON configuration. */
export async function runPiAgentSdk(rawConfig: Parameters<typeof validateTaskConfig>[0]) {
  const config = await validateTaskConfig(rawConfig);
  await mkdir(config.sessionDirectory, { recursive: true });
  await restrictExistingSessionAccess(config.sessionDirectory, config.sessionPath);
  await mkdir(config.eventsPath, { recursive: true }).catch(() => {});
  await writeFile(config.eventsPath, "", "utf8");

  const events = createEventWriter(config.eventsPath);
  const submission: {result?: Record<string, unknown>} = {};
  let session;
  const startedAt = new Date().toISOString();

  try {
    await events.write("TASK_ACCEPTED", { runId: config.runId, attempt: config.attempt, cwd: config.cwd, skills: config.skills.map((skill) => skill.split(/[\\/]/).pop()) });
    await events.write("PREFLIGHTING", { runId: config.runId, attempt: config.attempt });

    const { SettingsManager } = await import("@earendil-works/pi-coding-agent");
    const globalSettings = SettingsManager.create(config.cwd, undefined, { projectTrusted: false });
    const { createIsolatedSettings } = await import("./pi-session-adapter.mts");
    const settingsManager = createIsolatedSettings(globalSettings, {
      compactionEnabled: config.compaction.enabled,
      contextWindowSize: config.compaction.contextWindowSize,
    });
    const { runPreflight } = await import("./pi-session-adapter.mts");
    const preflight = await runPreflight(config, settingsManager);
    await writeJsonAtomically(config.resultPath.replace(/result\.json$/, "preflight.json"), preflight);
    await events.write("READY", { runId: config.runId, attempt: config.attempt, model: preflight.model, authType: preflight.authType });
    await events.write("RUNNING", { runId: config.runId, attempt: config.attempt });

    const sessionManager = await createSessionManager(config);
    const round = await runSdkRound(config, sessionManager, events, {
      startedAt,
      preflight,
      onResult: async (result) => {
        submission.result = result;
        await events.write("RESULT_RECEIVED", { status: result.status, nextAction: result.nextAction });
      },
    });
    session = round.session;

    // One result-only recovery round on the same session when the first round
    // finished normally without submitting a result.
    if (!submission.result) {
      await events.write("RESULT_MISSING", { runId: config.runId, attempt: config.attempt, recovery: true });
      const recoveryPath = `${config.resultPath}.recovery.json`;
      const recoveryConfig = { ...config, resultPath: recoveryPath };
      const recoveryRound = await runSdkRound(recoveryConfig, sessionManager, events, {
        startedAt,
        recovery: true,
        onResult: async (result) => {
          submission.result = result;
          await events.write("RESULT_RECEIVED", { status: result.status, nextAction: result.nextAction, recovery: true });
        },
      });
      session = recoveryRound.session;
    }

    if (!submission.result) {
      await saveLastAssistantArtifact(session, config);
      const failure = piFailureEnvelope({
        runId: config.runId,
        attempt: config.attempt,
        failureCode: "RESULT_MISSING",
        summary: "Pi finished without submit_pi_agent_task_result after one result-only recovery round.",
        startedAt,
        evidenceRefs: [".local/runs/pi-agent/" + config.runId],
      });
      await writeJsonAtomically(config.resultPath, failure);
      await events.write("FAILED", { failureCode: "RESULT_MISSING" });
      await events.write("CLOSED", { status: failure.status });
      await events.flush();
      return failure;
    }

    await events.write("VERIFY_PENDING", { status: submission.result.status, nextAction: submission.result.nextAction });
    await events.write("CLOSED", { status: submission.result.status });
    await events.flush();
    return submission.result;
  } catch (error) {
    if (session?.sessionFile) {
      await restrictExistingSessionAccess(config.sessionDirectory, session.sessionFile);
    }
    const failureCode = (error as {failureCode?: string} | null)?.failureCode ?? "PROCESS_EXITED";
    const failure = piFailureEnvelope({
      runId: config.runId,
      attempt: config.attempt,
      failureCode,
      summary: error instanceof Error ? error.message : "Pi SDK runner failed",
      startedAt,
      evidenceRefs: [".local/runs/pi-agent/" + config.runId],
    });
    await writeJsonAtomically(config.resultPath, failure);
    await events.write("FAILED", { failureCode, message: failure.summary });
    await events.write("CLOSED", { status: "FAILED_CLOSED" });
    await events.flush();
    return failure;
  } finally {
    session?.dispose();
  }
}

async function saveLastAssistantArtifact(session: any, config: Awaited<ReturnType<typeof validateTaskConfig>>) {
  try {
    const entries = typeof session?.getEntries === "function" ? await session.getEntries() : [];
    const assistantEntries = entries.filter((entry: {message?: {role?: string; content?: unknown}}) => entry?.message?.role === "assistant" && typeof entry.message.content === "string");
    const last = assistantEntries.at(-1);
    if (last) {
      await writeJsonAtomically(config.resultPath.replace(/result\.json(\.recovery\.json)?$/, "last-assistant.json"), {
        text: last.message.content,
      });
    }
  } catch {
    // Diagnostic artifact only; absence must not mask the RESULT_MISSING failure.
  }
}
