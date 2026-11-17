/**
 * Antigravity review runner: agy spawn, stdin prompt delivery, timeout with
 * process-tree reclamation, artifact capture, and repo status guard.
 * Classification and envelope mapping live in review-runner-core.mjs.
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, appendFile, rename } from "node:fs/promises";
import { dirname, join, basename } from "node:path";

import {
  buildCapabilityArtifact,
  buildReviewEnvelope,
  classifyRunOutcome,
  loadReviewSchema,
  parseReviewPayload,
  parseReviewTaskSpec,
  reviewFailureEnvelope,
} from "./review-runner-core.mjs";

function redact(text) {
  if (!text) return text;
  return String(text)
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]")
    .replace(/\b(api[-_ ]?key|authorization|token|secret|password|cookie)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]");
}

async function writeJsonAtomic(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporaryPath, path);
}

class EventLog {
  constructor(eventsPath) {
    this.eventsPath = eventsPath;
  }
  async write(type, data = {}) {
    const event = JSON.stringify({ at: new Date().toISOString(), type, ...data }) + "\n";
    await appendFile(this.eventsPath, redact(event), "utf8");
  }
}

function runAgy({ command, args, cwd, stdinText, timeoutSec, env }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: env ? { ...process.env, ...env } : process.env,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === "win32") {
          spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
        } else {
          try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
          setTimeout(() => {
            try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch {} }
          }, 2000);
        }
      } catch { try { child.kill("SIGKILL"); } catch {} }
    }, timeoutSec * 1000);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, failureCode: "BINARY_UNAVAILABLE", message: error.message, stdout, stderr, timedOut });
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ ok: true, exitCode, stdout, stderr, timedOut });
    });
    if (stdinText !== undefined) {
      child.stdin.on("error", () => {});
      child.stdin.end(stdinText);
    }
  });
}

async function captureRepoStatus(cwd, artifactPath) {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);
  try {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain=v1"], { cwd, timeout: 15000 });
    await writeFile(artifactPath, stdout, "utf8");
    return stdout;
  } catch (error) {
    await writeFile(artifactPath, `git status unavailable: ${error.message}\n`, "utf8");
    return "";
  }
}

/**
 * Execute one review attempt end to end and return the shared ResultEnvelope.
 */
export async function runAntigravityReview(taskSpec, options = {}) {
  const startedAt = new Date().toISOString();
  const runRoot = taskSpec.runRoot ?? join(taskSpec.cwd ?? process.cwd(), ".gos", "runs", "antigravity-frontend-review", taskSpec.runId);
  const attemptRoot = join(runRoot, "attempts", String(taskSpec.attempt).padStart(3, "0"));
  const sandboxDir = join(attemptRoot, "sandbox");
  await mkdir(sandboxDir, { recursive: true });
  const events = new EventLog(join(attemptRoot, "events.jsonl"));

  const fail = async (failureCode, message) => {
    const envelope = reviewFailureEnvelope({ taskSpec, failureCode, message, startedAt });
    await writeJsonAtomic(join(attemptRoot, "result.json"), envelope);
    await writeJsonAtomic(join(runRoot, "result.json"), envelope);
    await events.write("FAILED", { failureCode });
    await events.write("CLOSED", { status: "FAILED_CLOSED" });
    return envelope;
  };

  try {
    await events.write("TASK_ACCEPTED", { runId: taskSpec.runId, attempt: taskSpec.attempt, mode: taskSpec.mode });

    // Preflight: binary, version, help capability flags, models, auth signal.
    await events.write("PREFLIGHTING", {});
    const agy = options.agyCommand ?? "agy";
    const version = await runAgy({ command: agy, args: ["--version"], cwd: sandboxDir, timeoutSec: 30 });
    if (!version.ok) return await fail("BINARY_UNAVAILABLE", `agy is unavailable: ${redact(version.message)}`);
    const help = await runAgy({ command: agy, args: ["--help"], cwd: sandboxDir, timeoutSec: 30 });
    const helpFlags = help.ok ? help.stdout : "";
    const modelsRun = await runAgy({ command: agy, args: ["models"], cwd: sandboxDir, timeoutSec: 60 });
    const models = modelsRun.ok
      ? modelsRun.stdout.split("\n").map((line) => line.split("\t")[0].trim()).filter(Boolean)
      : [];
    const capability = buildCapabilityArtifact({
      agyPath: agy,
      version: version.stdout.trim(),
      models,
      model: taskSpec.model,
      helpFlags,
    });
    if (!capability.modelAvailable) {
      await writeJsonAtomic(join(attemptRoot, "capability.json"), capability);
      return await fail("MODEL_UNAVAILABLE", `Model '${taskSpec.model}' is not in the agy catalog. Available: ${models.join(", ") || "unknown (models listing failed)"}.`);
    }
    await writeJsonAtomic(join(attemptRoot, "capability.json"), capability);

    const prompt = await readFile(taskSpec.promptFile, "utf8");
    const evidence = await readFile(taskSpec.evidenceFile, "utf8");
    await writeFile(join(attemptRoot, "prompt.md"), prompt, "utf8");
    await writeFile(join(attemptRoot, "evidence.md"), evidence, "utf8");
    const repoStatusBefore = options.repoRoot ? await captureRepoStatus(options.repoRoot, join(attemptRoot, "repo-status-before.txt")) : "";

    await events.write("READY", { model: taskSpec.model, version: capability.version });
    await events.write("RUNNING", {});
    const schema = loadReviewSchema();
    const args = [
      "--sandbox",
      "--model", taskSpec.model,
      "--output-format", "stream-json",
      "--input-format", "stream-json",
      "--json-schema", JSON.stringify(schema),
    ];
    // agy 1.1.23 stream-json protocol: one NDJSON user message per line with
    // message.content typed blocks. Structured review is enforced via
    // --json-schema on the final result. --print is implied by
    // --input-format/--output-format stream-json in 1.1.23; no -p flag needed.
    const userMessage = JSON.stringify({
      event: "user",
      message: { content: [{ type: "text", text: `${prompt}\n\n=== EVIDENCE BUNDLE ===\n${evidence}` }] },
    });
    const run = await runAgy({
      command: agy,
      args,
      cwd: sandboxDir,
      stdinText: `${userMessage}\n`,
      timeoutSec: taskSpec.timeoutSec,
      env: options.env,
    });
    await writeFile(join(attemptRoot, "stdout.log"), redact(run.stdout ?? ""), "utf8");
    await writeFile(join(attemptRoot, "stderr.log"), redact(run.stderr ?? ""), "utf8");

    const outcome = classifyRunOutcome({ exitCode: run.exitCode, timedOut: run.timedOut, stdoutText: run.stdout, stderrText: run.stderr });
    if (!outcome.ok) {
      return await fail(outcome.failureCode, outcome.message);
    }

    const parsed = parseReviewPayload(run.stdout);
    if (!parsed.ok) {
      return await fail(parsed.failureCode, parsed.message);
    }
    await writeJsonAtomic(join(attemptRoot, "raw-result.json"), parsed.payload);

    if (options.repoRoot) {
      const repoStatusAfter = await captureRepoStatus(options.repoRoot, join(attemptRoot, "repo-status-after.txt"));
      const before = new Set(repoStatusBefore.split("\n").filter(Boolean));
      const after = repoStatusAfter.split("\n").filter(Boolean);
      const newDelta = after.find((line) => !before.has(line) && !line.includes(".gos/"));
      if (newDelta) {
        return await fail("SCOPE_VIOLATION", `Repository delta appeared during an evidence-only review: ${redact(newDelta)}`);
      }
    }

    const envelope = buildReviewEnvelope({
      taskSpec,
      payload: parsed.payload,
      startedAt,
      sandboxDir,
      rawOutputRef: `.gos/runs/antigravity-frontend-review/${taskSpec.runId}/attempts/${String(taskSpec.attempt).padStart(3, "0")}/raw-result.json`,
    });
    await writeJsonAtomic(join(attemptRoot, "result.json"), envelope);
    await writeJsonAtomic(join(runRoot, "result.json"), envelope);
    await events.write("RESULT_RECEIVED", { status: envelope.status, findings: envelope.findings.length });
    await events.write("VERIFY_PENDING", { status: envelope.status });
    await events.write("CLOSED", { status: envelope.status });
    return envelope;
  } catch (error) {
    return await fail("PROCESS_EXITED", error instanceof Error ? error.message : "Antigravity review runner failed");
  }
}

/** CLI entry: node review-runner.mjs <config.json> */
if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const [configPath] = process.argv.slice(2);
  if (!configPath) {
    console.error("Expected exactly one JSON config file path");
    process.exit(2);
  }
  const raw = JSON.parse(await readFile(configPath, "utf8"));
  const spec = parseReviewTaskSpec(raw);
  const envelope = await runAntigravityReview(spec, { repoRoot: raw.repoRoot });
  process.stdout.write(`${JSON.stringify(envelope)}\n`);
  process.exitCode = envelope.status === "FAILED_CLOSED" ? 2 : 0;
}
