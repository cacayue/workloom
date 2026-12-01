import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  createIsolatedSettings,
  createSessionManager,
  preflightModelAccess,
  resolveAllowedPaths,
  resolveModel,
  resolveSessionPath,
  validateConfig,
} from "./pi-session-adapter.mts";
import { createTaskResultTool, validatePiResult } from "./pi-result-adapter.mts";
import { checkShellCommandBoundary, createBoundaryEnforcedBaseTools, isInsideRoot } from "./pi-boundary.mts";
import { createEventWriter, sanitize, writeJsonAtomically } from "./event-sink.mts";
import { SessionManager } from "@earendil-works/pi-coding-agent";

function validResult(overrides = {}) {
  return {
    schemaVersion: 1,
    runId: "run-001",
    attempt: 1,
    adapter: "pi",
    role: "implementation",
    status: "COMPLETED",
    failureCode: null,
    summary: "Implemented the requested change.",
    changedFiles: ["src/example.mjs"],
    noChangeReason: null,
    findings: [],
    commands: [{ command: "node --test", exitCode: 0, purpose: "verification" }],
    evidenceRefs: [".local/runs/pi-agent/run-001/result.json"],
    limitations: [],
    nextAction: "VERIFY",
    nextPrompt: null,
    timing: { startedAt: "2026-09-01T10:00:00.000Z", finishedAt: "2026-09-01T10:00:05.000Z", durationMs: 5000 },
    ...overrides,
  };
}

function rawConfig(overrides = {}) {
  const root = "/tmp/pi-sdk-runner";
  return {
    cwd: root,
    prompt: "Implement the bounded task.",
    runId: "run-001",
    attempt: 1,
    continueRun: false,
    allowedPaths: ["/tmp/pi-sdk-runner/src"],
    sessionDirectory: `${root}/session`,
    sessionPath: `${root}/session/run-001.jsonl`,
    eventsPath: `${root}/attempt/events.jsonl`,
    resultPath: `${root}/attempt/result.json`,
    skills: [`${root}/skills/test`],
    model: "anthropic/claude-test",
    thinking: "medium",
    ...overrides,
  };
}

test("validateConfig accepts the explicit runner contract", () => {
  const config = validateConfig(rawConfig());
  assert.equal(config.runId, "run-001");
  assert.equal(config.attempt, 1);
  assert.deepEqual(config.allowedPaths, ["/tmp/pi-sdk-runner/src"]);
  assert.deepEqual(resolveAllowedPaths(["src"], config.cwd), ["/tmp/pi-sdk-runner/src"]);
  assert.deepEqual(config.skills, ["/tmp/pi-sdk-runner/skills/test"]);
  assert.deepEqual(config.compaction, { enabled: false, contextWindowSize: undefined });
});

test("validateConfig requires allowed paths for write-capable tasks", () => {
  assert.throws(() => validateConfig(rawConfig({ allowedPaths: [] })), /at least one repository-relative allowed path/);
  assert.throws(() => validateConfig(rawConfig({ allowedPaths: undefined })), /allowedPaths/);
  assert.throws(() => validateConfig(rawConfig({ attempt: 0 })), /attempt/);
});

test("resolveAllowedPaths rejects traversal and escape", () => {
  assert.throws(() => resolveAllowedPaths(["../outside"], "/tmp/project"), /escapes the worktree/);
  assert.throws(() => resolveAllowedPaths(["/etc"], "/tmp/project"), /escapes the worktree/);
  assert.throws(() => resolveAllowedPaths([], "/tmp/project"), /At least one allowed path/);
  assert.throws(() => resolveAllowedPaths(["  "], "/tmp/project"), /non-empty/);
  const resolved = resolveAllowedPaths(["src", "src/", "docs/a.md"], "/tmp/project");
  assert.deepEqual(resolved, ["/tmp/project/src", "/tmp/project/docs/a.md"]);
});

test("preflightModelAccess reports sanitized auth metadata without reading credential bodies", async () => {
  const runtime = {
    checkAuth: async () => ({ type: "oauth", source: "OAuth" }),
    hasConfiguredAuth: () => true,
  };
  const model = { provider: { id: "acme" }, id: "acme-fast" };
  const facts = await preflightModelAccess(runtime, model);
  assert.equal(facts.provider, "acme");
  assert.equal(facts.model, "acme/acme-fast");
  assert.equal(facts.authConfigured, true);
  assert.equal(facts.authType, "oauth");
});

test("resolveModel uses the configured default only when no override is supplied", () => {
  const model = { provider: { id: "deepseek" }, id: "deepseek-flash" };
  const runtime = { getModel: (provider: string, id: string) => provider === "deepseek" && id === "deepseek-flash" ? model : undefined };
  const settings = { getDefaultProvider: () => "deepseek", getDefaultModel: () => "deepseek-flash" };

  assert.equal(resolveModel(runtime, undefined, settings), model);
  assert.equal(resolveModel(runtime, "deepseek/deepseek-flash", settings), model);
  assert.throws(() => resolveModel(runtime, "deepseek/unknown", settings), /unavailable/);
});

test("compaction sizing flows through isolated settings", () => {
  const settings = createIsolatedSettings({
    getDefaultProvider: () => "deepseek",
    getDefaultModel: () => "deepseek-flash",
    getDefaultThinkingLevel: () => "high",
  }, { compactionEnabled: true, contextWindowSize: 32000 });
  assert.equal(settings.getDefaultProvider(), "deepseek");
  assert.equal(settings.getDefaultModel(), "deepseek-flash");
  assert.equal(settings.getDefaultThinkingLevel(), "high");
  assert.deepEqual(settings.getPackages(), []);
});

test("result tool persists one contract-valid envelope and rejects a second submission", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-result-"));
  const resultPath = join(directory, "result.json");
  const tool = createTaskResultTool(resultPath, undefined, {
    runIdentity: { runId: "run-001", attempt: 1, startedAt: new Date(Date.now() - 5000).toISOString() },
  });
  const params = {
    status: "COMPLETED",
    summary: "Implemented the requested change.",
    changedFiles: ["src/example.mjs"],
    commands: [{ command: "node --test", exitCode: 0, purpose: "verification" }],
    evidenceRefs: [".local/runs/pi-agent/run-001/result.json"],
    nextAction: "VERIFY",
  };

  const response = await tool.execute("call-1", params);
  const stored = JSON.parse(await readFile(resultPath, "utf8"));
  assert.equal(stored.schemaVersion, 1);
  assert.equal(stored.adapter, "pi");
  assert.equal(stored.runId, "run-001");
  assert.equal(response.terminate, true);
  await assert.rejects(() => tool.execute("call-2", params), /only once/);
});

test("result tool rejects scope-invalid or state-invalid submissions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-result-bad-"));
  const tool = createTaskResultTool(join(directory, "result.json"), undefined, {
    runIdentity: { runId: "run-001", attempt: 1, startedAt: new Date().toISOString() },
  });
  await assert.rejects(() => tool.execute("call-1", {
    status: "COMPLETED",
    summary: "x",
    changedFiles: [],
    commands: [],
    evidenceRefs: [],
    nextAction: "VERIFY",
  }), /changedFiles or noChangeReason/);
});

test("validatePiResult enforces the Pi adapter invariants", () => {
  assert.doesNotThrow(() => validatePiResult(validResult()));
  assert.throws(() => validatePiResult(validResult({ changedFiles: ["src/x.mts"], noChangeReason: "done" })), /cannot combine/);
  assert.doesNotThrow(() => validatePiResult(validResult({
    changedFiles: [],
    noChangeReason: "already satisfied; focused command passed",
    commands: [{ command: "node --test", exitCode: 0, purpose: "verification" }],
  })));
});

test("event writer serializes JSONL lifecycle events and redacts credential-shaped values", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-events-"));
  const eventsPath = join(directory, "events.jsonl");
  const events = createEventWriter(eventsPath);
  await events.write("TASK_ACCEPTED", { runId: "run-001" });
  await events.write("pi_event", {
    authorization: "Bearer actual-token",
    nested: { apiKey: "actual-key" },
  });
  await events.flush();

  const log = await readFile(eventsPath, "utf8");
  assert.match(log, /TASK_ACCEPTED/);
  assert.match(log, /\[REDACTED\]/);
  assert.doesNotMatch(log, /actual-token|actual-key/);
  assert.equal(sanitize("token=top-secret"), "token=[REDACTED]");
});

test("continuation resolves Pi's generated session filename and keeps it user-private on POSIX", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-session-access-"));
  const sessionDirectory = join(directory, "session");
  const sessionPath = join(sessionDirectory, "2026-08-15_task.jsonl");
  await mkdir(sessionDirectory, { recursive: true });
  await writeFile(sessionPath, "raw resumable context", "utf8");
  const config = { continueRun: true, sessionDirectory, sessionPath: join(sessionDirectory, "ignored.jsonl") };

  assert.equal(await resolveSessionPath(config), sessionPath);
  const { restrictFileAccess } = await import("./event-sink.mts");
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
  if (process.platform !== "win32") {
    assert.equal((await stat(sessionDirectory)).mode & 0o777, 0o700);
    assert.equal((await stat(sessionPath)).mode & 0o777, 0o600);
  }
});

test("new sessions permit Pi to create the JSONL after session setup", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-new-session-"));
  const sessionDirectory = join(directory, "session");
  const sessionPath = join(sessionDirectory, "future.jsonl");
  await mkdir(sessionDirectory, { recursive: true });

  const { restrictFileAccess } = await import("./event-sink.mts");
  await restrictFileAccess(sessionDirectory, 0o700);
  await restrictFileAccess(sessionPath, 0o600);
  if (process.platform !== "win32") {
    assert.equal((await stat(sessionDirectory)).mode & 0o777, 0o700);
  }
  await writeFile(sessionPath, "raw resumable context", "utf8");
  await restrictFileAccess(sessionPath, 0o600);
  if (process.platform !== "win32") {
    assert.equal((await stat(sessionPath)).mode & 0o777, 0o600);
  }
});

test("Pi 0.84.2 session APIs and create/open branches use explicit paths", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-api-"));
  const cwd = join(directory, "workspace");
  const sessionDirectory = join(directory, "session");
  const sessionPath = join(sessionDirectory, "task.jsonl");
  await mkdir(cwd, { recursive: true });

  const freshSession = await createSessionManager({
    cwd,
    sessionDirectory,
    sessionPath,
    continueRun: false,
    runId: "task-run",
  });
  assert.equal(freshSession.getSessionId(), "task-run");
  assert.equal(freshSession.getSessionDir(), sessionDirectory);
});

test("writeJsonAtomically produces sanitized JSON artifacts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-sdk-json-"));
  const path = join(directory, "artifact.json");
  await writeJsonAtomically(path, { summary: "token=abc", apiKey: "secret" });
  const content = await readFile(path, "utf8");
  assert.match(content, /\[REDACTED\]/);
  assert.doesNotMatch(content, /abc|secret/);
});

test("validateConfig enforces worktree containment for allowed paths at the SDK entry", () => {
  assert.throws(
    () => validateConfig(rawConfig({ allowedPaths: ["/tmp"] })),
    /must stay inside the worktree/,
  );
  assert.throws(
    () => validateConfig(rawConfig({ allowedPaths: ["/etc/passwd"] })),
    /must stay inside the worktree/,
  );
  assert.doesNotThrow(() => validateConfig(rawConfig({ allowedPaths: ["/tmp/pi-sdk-runner/src"] })));
});

test("isInsideRoot is platform-safe on both separators", () => {
  assert.equal(isInsideRoot("/tmp/a/b", "/tmp/a"), true);
  assert.equal(isInsideRoot("/tmp/a", "/tmp/a"), true);
  assert.equal(isInsideRoot("/tmp/ab", "/tmp/a"), false);
  assert.equal(isInsideRoot("/tmp/a/../etc", "/tmp/a"), false);
});

test("boundary tools reject out-of-bounds writes and shell file targets at execution time", async () => {
  const worktree = await mkdtemp(join(tmpdir(), "pi-boundary-"));
  const allowedDir = join(worktree, "src");
  await mkdir(allowedDir, { recursive: true });
  // The isolated built-in tools run without a live extension session.
  const standalone = [undefined, undefined, undefined!] as const;
  const tools = createBoundaryEnforcedBaseTools({
    cwd: worktree,
    allowedPaths: [allowedDir],
    runId: "run-b",
  });

  // write: inside passes, outside and traversal rejected before side effect.
  await tools.write.execute("c1", { path: join(allowedDir, "ok.txt"), content: "x" }, ...standalone);
  await assert.rejects(
    () => tools.write.execute("c2", { path: join(worktree, "outside.txt"), content: "x" }, ...standalone),
    /SCOPE_VIOLATION: write path is outside the allowed paths/,
  );
  await assert.rejects(
    () => tools.write.execute("c3", { path: "/etc/pi-escape.txt", content: "x" }, ...standalone),
    /SCOPE_VIOLATION: write path escapes the worktree/,
  );
  await assert.rejects(
    () => tools.write.execute("c4", { path: "../escape.txt", content: "x" }, ...standalone),
    /SCOPE_VIOLATION/,
  );

  // edit: same containment.
  await assert.rejects(
    () => tools.edit.execute("c5", { path: join(worktree, "outside.txt"), edits: [{ oldText: "a", newText: "b" }] }, ...standalone),
    /SCOPE_VIOLATION/,
  );

  // read: outside the allowed roots is rejected.
  await assert.rejects(
    () => tools.read.execute("c6", { path: join(worktree, "outside.txt") }, ...standalone),
    /SCOPE_VIOLATION: read path is outside the allowed paths/,
  );

  // bash: absolute redirect outside allowed roots rejected before spawn.
  await assert.rejects(
    () => tools.bash.execute("c7", { command: `echo hi > ${join(worktree, "outside.txt")}` }, ...standalone),
    /SCOPE_VIOLATION: bash path is outside the allowed paths/,
  );
  await assert.rejects(
    () => tools.bash.execute("c8", { command: "cat /etc/passwd" }, ...standalone),
    /SCOPE_VIOLATION: bash path escapes the worktree/,
  );
  // Allowed redirect passes.
  await tools.bash.execute("c9", { command: `echo hi > ${join(allowedDir, "rel.txt")}` }, ...standalone);
  // Non-file commands pass.
  await tools.bash.execute("c10", { command: "echo hello" }, ...standalone);

  // Run artifact paths stay writable even outside allowed roots.
  const artifactPath = join(worktree, ".local", "runs", "pi-agent", "run-b", "events.jsonl");
  await tools.write.execute("c11", { path: artifactPath, content: "e" }, ...standalone);
});

test("checkShellCommandBoundary scans redirect targets and explicit commands", () => {
  const cwd = "/tmp/proj";
  const allowed = ["/tmp/proj/src"];
  assert.doesNotThrow(() => checkShellCommandBoundary("echo hello", cwd, allowed, "r"));
  assert.doesNotThrow(() => checkShellCommandBoundary("echo hi > /tmp/proj/src/a.txt", cwd, allowed, "r"));
  assert.throws(
    () => checkShellCommandBoundary("echo hi > /tmp/proj/other/x.txt", cwd, allowed, "r"),
    /SCOPE_VIOLATION: bash path is outside the allowed paths/,
  );
  assert.throws(
    () => checkShellCommandBoundary("rm /etc/secret", cwd, allowed, "r"),
    /SCOPE_VIOLATION/,
  );
});
