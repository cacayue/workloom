/**
 * Pi SDK coordinator: orchestrates validate -> preflight -> round ->
 * result-only recovery -> normalized envelope. Session/credential/context
 * details live in pi-session-adapter.mjs and sdk-round-runner.mjs; the result
 * contract lives in tools/cli-subagent-contract.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createEventWriter, restrictFileAccess, sanitize, writeJsonAtomically } from "./event-sink.mjs";
import { validateTaskConfig, createSessionManager } from "./pi-session-adapter.mjs";
import { runSdkRound } from "./sdk-round-runner.mjs";
import { piFailureEnvelope } from "./pi-result-adapter.mjs";

const RESULT_RECOVERY_MESSAGE =
  "Immediately call submit_pi_agent_task_result based on the already completed work. Do not read, edit, or run anything else.";

function failedResult(message) {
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
export async function restrictSessionAccess(sessionDirectory, sessionPath) {
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
}

export async function restrictExistingSessionAccess(sessionDirectory, sessionPath) {
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
}

/** Run a bounded Pi SDK task from already parsed JSON configuration. */
export async function runPiAgentSdk(rawConfig) {
  const config = await validateTaskConfig(rawConfig);
  await mkdir(config.sessionDirectory, { recursive: true });
  await restrictExistingSessionAccess(config.sessionDirectory, config.sessionPath);
  await mkdir(config.eventsPath, { recursive: true }).catch(() => {});
  await writeFile(config.eventsPath, "", "utf8");

  const events = createEventWriter(config.eventsPath);
  let submittedResult;
  let session;
  const startedAt = new Date().toISOString();

  try {
    await events.write("TASK_ACCEPTED", { runId: config.runId, attempt: config.attempt, cwd: config.cwd, skills: config.skills.map((skill) => skill.split(/[\\/]/).pop()) });
    await events.write("PREFLIGHTING", { runId: config.runId, attempt: config.attempt });

    const { SettingsManager } = await import("@earendil-works/pi-coding-agent");
    const globalSettings = SettingsManager.create(config.cwd, undefined, { projectTrusted: false });
    const { createIsolatedSettings } = await import("./pi-session-adapter.mjs");
    const settingsManager = createIsolatedSettings(globalSettings, {
      compactionEnabled: config.compaction.enabled,
      contextWindowSize: config.compaction.contextWindowSize,
    });
    const { runPreflight } = await import("./pi-session-adapter.mjs");
    const preflight = await runPreflight(config, settingsManager);
    await writeJsonAtomically(config.resultPath.replace(/result\.json$/, "preflight.json"), preflight);
    await events.write("READY", { runId: config.runId, attempt: config.attempt, model: preflight.model, authType: preflight.authType });
    await events.write("RUNNING", { runId: config.runId, attempt: config.attempt });

    const sessionManager = await createSessionManager(config);
    const round = await runSdkRound(config, sessionManager, events, {
      startedAt,
      preflight,
      onResult: async (result) => {
        submittedResult = result;
        await events.write("RESULT_RECEIVED", { status: result.status, nextAction: result.nextAction });
      },
    });
    session = round.session;

    // One result-only recovery round on the same session when the first round
    // finished normally without submitting a result.
    if (!submittedResult) {
      await events.write("RESULT_MISSING", { runId: config.runId, attempt: config.attempt, recovery: true });
      const recoveryPath = `${config.resultPath}.recovery.json`;
      const recoveryConfig = { ...config, resultPath: recoveryPath };
      const recoveryRound = await runSdkRound(recoveryConfig, sessionManager, events, {
        startedAt,
        recovery: true,
        onResult: async (result) => {
          submittedResult = result;
          await events.write("RESULT_RECEIVED", { status: result.status, nextAction: result.nextAction, recovery: true });
        },
      });
      session = recoveryRound.session;
    }

    if (!submittedResult) {
      await saveLastAssistantArtifact(session, config);
      const failure = piFailureEnvelope({
        runId: config.runId,
        attempt: config.attempt,
        failureCode: "RESULT_MISSING",
        summary: "Pi finished without submit_pi_agent_task_result after one result-only recovery round.",
        startedAt,
        evidenceRefs: [".gos/runs/pi-agent/" + config.runId],
      });
      await writeJsonAtomically(config.resultPath, failure);
      await events.write("FAILED", { failureCode: "RESULT_MISSING" });
      await events.write("CLOSED", { status: failure.status });
      await events.flush();
      return failure;
    }

    await events.write("VERIFY_PENDING", { status: submittedResult.status, nextAction: submittedResult.nextAction });
    await events.write("CLOSED", { status: submittedResult.status });
    await events.flush();
    return submittedResult;
  } catch (error) {
    if (session?.sessionFile) {
      await restrictExistingSessionAccess(config.sessionDirectory, session.sessionFile);
    }
    const failureCode = error?.failureCode ?? "PROCESS_EXITED";
    const failure = piFailureEnvelope({
      runId: config.runId,
      attempt: config.attempt,
      failureCode,
      summary: error instanceof Error ? error.message : "Pi SDK runner failed",
      startedAt,
      evidenceRefs: [".gos/runs/pi-agent/" + config.runId],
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

async function saveLastAssistantArtifact(session, config) {
  try {
    const entries = typeof session?.getEntries === "function" ? await session.getEntries() : [];
    const assistantEntries = entries.filter((entry) => entry?.message?.role === "assistant" && typeof entry.message.content === "string");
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
