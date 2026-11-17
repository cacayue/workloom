import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  DEFAULT_MODEL,
  buildCapabilityArtifact,
  buildReviewEnvelope,
  classifyRunOutcome,
  loadReviewSchema,
  parseReviewPayload,
  parseReviewTaskSpec,
  reviewFailureEnvelope,
} from "./review-runner-core.mjs";

function taskSpec(overrides = {}) {
  return {
    mode: "combined",
    promptFile: "/tmp/review-prompt.md",
    evidenceFile: "/tmp/evidence.md",
    runId: "review-001",
    attempt: 1,
    model: DEFAULT_MODEL,
    timeoutSec: 900,
    ...overrides,
  };
}

function payload(overrides = {}) {
  return {
    verdict: "The page scope is sound with minor spacing drift.",
    summary: "Reviewed static source and diff evidence.",
    findings: [
      { severity: "P2", title: "Spacing drift", evidence: "Page.vue:42 uses hardcoded spacing", recommendation: "Use the shared spacing token." },
    ],
    evidenceLimits: ["Static source evidence only; no runtime or visual artifacts supplied."],
    ...overrides,
  };
}

test("parseReviewTaskSpec normalizes and validates", () => {
  const spec = parseReviewTaskSpec({ promptFile: "/tmp/p.md", evidenceFile: "/tmp/e.md", runId: "r1" });
  assert.equal(spec.mode, "combined");
  assert.equal(spec.model, DEFAULT_MODEL);
  assert.equal(spec.timeoutSec, 900);
  const explicit = parseReviewTaskSpec({ promptFile: "/tmp/p.md", evidenceFile: "/tmp/e.md", runId: "r1", model: "gemini-3.6-flash-low" });
  assert.equal(explicit.model, "gemini-3.6-flash-low");
  assert.throws(() => parseReviewTaskSpec({ promptFile: "/tmp/p.md", runId: "r1" }), /evidenceFile/);
  assert.throws(() => parseReviewTaskSpec({ promptFile: "/tmp/p.md", evidenceFile: "/tmp/e.md", runId: "../x" }), /runId/);
  assert.throws(() => parseReviewTaskSpec({ promptFile: "/tmp/p.md", evidenceFile: "/tmp/e.md", runId: "r1", mode: "backend" }), /mode must be/);
});

test("capability artifact records version-dependent flags", () => {
  const capability = buildCapabilityArtifact({
    agyPath: "/usr/bin/agy",
    version: "1.1.23",
    models: ["gemini-3.8-flash-high", "gemini-3.6-flash-low"],
    model: DEFAULT_MODEL,
    helpFlags: "--output-format --json-schema --sandbox --input-format",
  });
  assert.equal(capability.version, "1.1.23");
  assert.equal(capability.modelAvailable, true);
  assert.equal(capability.jsonSchemaSupported, true);
  assert.equal(capability.dangerouslySkippedPermissionsUsed, false);
});

test("parseReviewPayload accepts valid and wrapped JSON, rejects malformed", () => {
  assert.deepEqual(parseReviewPayload(JSON.stringify(payload())), { ok: true, payload: payload() });
  const wrapped = JSON.stringify({ response: payload() });
  const result = parseReviewPayload(wrapped);
  assert.equal(result.ok, true);
  assert.equal(result.payload.verdict, payload().verdict);
  const prefixed = `Some preamble text\n${JSON.stringify(payload())}\ntrailing`;
  assert.equal(parseReviewPayload(prefixed).ok, true);
  assert.equal(parseReviewPayload("").ok, false);
  assert.equal(parseReviewPayload("").failureCode, "RESULT_MISSING");
  assert.equal(parseReviewPayload("not json at all").failureCode, "RESULT_INVALID");
  assert.equal(parseReviewPayload('{"verdict": "x"}').failureCode, "RESULT_INVALID");
  const missingFinding = payload({ findings: [{ severity: "P1", title: "t", evidence: "e" }] });
  assert.equal(parseReviewPayload(JSON.stringify(missingFinding)).failureCode, "RESULT_INVALID");
  const emptyLimits = payload({ evidenceLimits: [] });
  assert.equal(parseReviewPayload(JSON.stringify(emptyLimits)).ok, true);
});

test("permission markers outrank exit code 0", () => {
  const denied = classifyRunOutcome({
    exitCode: 0,
    timedOut: false,
    stdoutText: "",
    stderrText: "Error: jetski auto-denied command 'cat secret.md' because headless mode cannot prompt.",
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.failureCode, "HEADLESS_PERMISSION_REQUIRED");

  const auth = classifyRunOutcome({
    exitCode: 0,
    timedOut: false,
    stdoutText: "",
    stderrText: "authentication required; please sign in with `agy`",
  });
  assert.equal(auth.failureCode, "AUTH_REQUIRED");

  const timeout = classifyRunOutcome({ exitCode: null, timedOut: true, stdoutText: "", stderrText: "" });
  assert.equal(timeout.failureCode, "TIMEOUT");

  const nonzero = classifyRunOutcome({ exitCode: 3, timedOut: false, stdoutText: "", stderrText: "boom" });
  assert.equal(nonzero.failureCode, "PROCESS_EXITED");

  const empty = classifyRunOutcome({ exitCode: 0, timedOut: false, stdoutText: "", stderrText: "no output produced" });
  assert.equal(empty.failureCode, "RESULT_MISSING");

  const ok = classifyRunOutcome({ exitCode: 0, timedOut: false, stdoutText: JSON.stringify(payload()), stderrText: "" });
  assert.equal(ok.ok, true);
});

test("buildReviewEnvelope enforces the read-only invariants", () => {
  const envelope = buildReviewEnvelope({
    taskSpec: taskSpec(),
    payload: payload(),
    startedAt: new Date(Date.now() - 5000).toISOString(),
    sandboxDir: "/tmp/sandbox",
    rawOutputRef: ".gos/runs/antigravity-frontend-review/review-001/attempts/001/raw-result.json",
  });
  assert.equal(envelope.adapter, "antigravity");
  assert.equal(envelope.role, "review");
  assert.equal(envelope.status, "COMPLETED");
  assert.deepEqual(envelope.changedFiles, []);
  assert.ok(envelope.evidenceRefs.length > 0);
  assert.ok(envelope.limitations.length > 0);
  assert.equal(envelope.findings.length, 1);
  assert.equal(envelope.nextAction, "VERIFY");
});

test("zero findings stays COMPLETED with explicit limitations", () => {
  const envelope = buildReviewEnvelope({
    taskSpec: taskSpec(),
    payload: payload({ findings: [] }),
    startedAt: new Date().toISOString(),
    sandboxDir: "/tmp/sandbox",
    rawOutputRef: ".gos/runs/antigravity-frontend-review/review-001/attempts/001/raw-result.json",
  });
  assert.equal(envelope.status, "COMPLETED");
  assert.deepEqual(envelope.findings, []);
  assert.ok(envelope.limitations.length > 0);
});

test("reviewFailureEnvelope normalizes failures", () => {
  const failed = reviewFailureEnvelope({
    taskSpec: taskSpec(),
    failureCode: "AUTH_REQUIRED",
    message: "agy authentication is missing.",
    startedAt: new Date().toISOString(),
  });
  assert.equal(failed.status, "FAILED_CLOSED");
  assert.equal(failed.failureCode, "AUTH_REQUIRED");
  assert.equal(failed.nextAction, "STOP");
  assert.deepEqual(failed.changedFiles, []);
});

test("loadReviewSchema exposes a JSON schema for --json-schema", () => {
  const schema = loadReviewSchema();
  assert.equal(schema.required.includes("findings"), true);
  assert.equal(schema.properties.findings.type, "array");
});

test("stub agy end-to-end: valid structured review produces artifacts and envelope", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agy-e2e-"));
  const binRoot = join(directory, "bin");
  const { mkdir: mkdirSync } = await import("node:fs/promises");
  await mkdirSync(binRoot, { recursive: true });
  const response = JSON.stringify({
    event: "result",
    result: {
      status: "SUCCESS",
      response: JSON.stringify({ verdict: "sound", summary: "ok", findings: [], evidenceLimits: ["static only"] }),
    },
  });
  const stubText = [
    "#!/usr/bin/env bash",
    'if [ "$1" = "--version" ]; then echo "agy 1.1.23"; exit 0; fi',
    'if [ "$1" = "--help" ]; then echo "--output-format --json-schema --sandbox --input-format"; exit 0; fi',
    'if [ "$1" = "models" ]; then printf "gemini-3.8-flash-high\\tGemini\\ngemini-3.6-flash-low\\tGemini\\n"; exit 0; fi',
    // The real invocation is --sandbox ... stream-json; assert full argv and stdin.
    'if [ "$1" = "--sandbox" ]; then',
    '  argv_file="$AGY_STUB_ARGV"',
    '  if [ -n "$AGY_STUB_ARGV" ]; then printf "%s\\n" "$@" > "$argv_file"; fi',
    '  stdin_file="$AGY_STUB_STDIN"',
    '  if [ -n "$AGY_STUB_STDIN" ]; then cat > "$stdin_file"; else cat > /dev/null; fi',
    "  echo '" + response + "'",
    "  exit 0",
    "fi",
    'echo "stub: unexpected argv $*" >&2',
    "exit 3",
  ].join("\n") + "\n";
  await writeFile(join(binRoot, "agy"), stubText, "utf8");
  await writeFile(join(binRoot, "agy"), await readFile(join(binRoot, "agy"), "utf8"));
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  await promisify(execFile)("chmod", ["+x", join(binRoot, "agy")]);

  const { runAntigravityReview } = await import("./review-runner.mjs");
  const spec = parseReviewTaskSpec({
    promptFile: join(directory, "prompt.md"),
    evidenceFile: join(directory, "evidence.md"),
    runId: "stub-run",
    runRoot: join(directory, "runs"),
  });
  await writeFile(spec.promptFile, "review prompt", "utf8");
  await writeFile(spec.evidenceFile, "evidence bundle", "utf8");

  const argvFile = join(directory, "stub-argv.txt");
  const stdinFile = join(directory, "stub-stdin.ndjson");
  const envelope = await runAntigravityReview(spec, {
    agyCommand: join(binRoot, "agy"),
    env: { AGY_STUB_ARGV: argvFile, AGY_STUB_STDIN: stdinFile },
  });
  assert.equal(envelope.status, "COMPLETED");
  assert.equal(envelope.summary, "sound");
  const attemptRoot = join(directory, "runs", "attempts", "001");
  const raw = JSON.parse(await readFile(join(attemptRoot, "raw-result.json"), "utf8"));
  assert.equal(raw.verdict, "sound");
  const capability = JSON.parse(await readFile(join(attemptRoot, "capability.json"), "utf8"));
  assert.equal(capability.modelAvailable, true);
  const events = await readFile(join(attemptRoot, "events.jsonl"), "utf8");
  assert.match(events, /TASK_ACCEPTED/);
  assert.match(events, /VERIFY_PENDING/);
  const runResult = JSON.parse(await readFile(join(directory, "runs", "result.json"), "utf8"));
  assert.equal(runResult.status, "COMPLETED");

  // Protocol assertions: exact argv and stdin NDJSON shape.
  const argv = (await readFile(argvFile, "utf8")).trim().split("\n");
  assert.ok(argv.includes("--sandbox"), "argv must include --sandbox");
  assert.equal(argv[argv.indexOf("--model") + 1], DEFAULT_MODEL);
  assert.ok(argv.includes("--output-format"), "argv must include --output-format");
  assert.equal(argv[argv.indexOf("--output-format") + 1], "stream-json");
  assert.ok(argv.includes("--input-format"), "argv must include --input-format");
  assert.equal(argv[argv.indexOf("--input-format") + 1], "stream-json");
  assert.ok(argv.includes("--json-schema"), "argv must include --json-schema");
  const schemaValue = JSON.parse(argv[argv.indexOf("--json-schema") + 1]);
  assert.equal(schemaValue.additionalProperties, false);
  assert.ok(schemaValue.required.includes("verdict"));
  assert.ok(!argv.includes("--dangerously-skip-permissions"), "must not pass --dangerously-skip-permissions");
  assert.ok(!argv.includes("--add-dir"), "evidence-only review must not pass --add-dir");

  const stdinLines = (await readFile(stdinFile, "utf8")).trim().split("\n");
  assert.equal(stdinLines.length, 1, "stdin must be one NDJSON line");
  const stdinMessage = JSON.parse(stdinLines[0]);
  assert.equal(stdinMessage.event, "user");
  assert.equal(stdinMessage.message.content[0].type, "text");
  assert.ok(stdinMessage.message.content[0].text.includes("review prompt"));
  assert.ok(stdinMessage.message.content[0].text.includes("evidence bundle"));

  const explicitSpec = parseReviewTaskSpec({
    promptFile: spec.promptFile,
    evidenceFile: spec.evidenceFile,
    runId: "stub-explicit-run",
    runRoot: join(directory, "runs-explicit"),
    model: "gemini-3.6-flash-low",
  });
  const explicitEnvelope = await runAntigravityReview(explicitSpec, {
    agyCommand: join(binRoot, "agy"),
    env: { AGY_STUB_ARGV: argvFile, AGY_STUB_STDIN: stdinFile },
  });
  assert.equal(explicitEnvelope.status, "COMPLETED");
  const explicitArgv = (await readFile(argvFile, "utf8")).trim().split("\n");
  assert.equal(explicitArgv[explicitArgv.indexOf("--model") + 1], "gemini-3.6-flash-low");
});

test("stub agy end-to-end: auth failure routes AUTH_REQUIRED with stop", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agy-auth-"));
  const binRoot = join(directory, "bin");
  const { mkdir: mkdirSync } = await import("node:fs/promises");
  await mkdirSync(binRoot, { recursive: true });
  await writeFile(join(binRoot, "agy"), "#!/usr/bin/env bash\nif [ \"$1\" = \"--version\" ]; then echo 'agy 1.1.23'; exit 0; fi\nif [ \"$1\" = \"--help\" ]; then echo '--output-format --json-schema'; exit 0; fi\nif [ \"$1\" = \"models\" ]; then printf 'gemini-3.8-flash-high\\tGemini\\n'; exit 0; fi\necho 'authentication required; please sign in' >&2\nexit 0\n", "utf8");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  await promisify(execFile)("chmod", ["+x", join(binRoot, "agy")]);

  const { runAntigravityReview } = await import("./review-runner.mjs");
  const spec = parseReviewTaskSpec({
    promptFile: join(directory, "prompt.md"),
    evidenceFile: join(directory, "evidence.md"),
    runId: "auth-run",
    runRoot: join(directory, "runs"),
  });
  await writeFile(spec.promptFile, "prompt", "utf8");
  await writeFile(spec.evidenceFile, "evidence", "utf8");
  const envelope = await runAntigravityReview(spec, { agyCommand: join(binRoot, "agy") });
  assert.equal(envelope.status, "FAILED_CLOSED");
  assert.equal(envelope.failureCode, "AUTH_REQUIRED");
});

test("stub agy end-to-end: exit 0 with permission marker routes HEADLESS_PERMISSION_REQUIRED", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agy-perm-"));
  const binRoot = join(directory, "bin");
  const { mkdir: mkdirSync } = await import("node:fs/promises");
  await mkdirSync(binRoot, { recursive: true });
  await writeFile(join(binRoot, "agy"), "#!/usr/bin/env bash\nif [ \"$1\" = \"--version\" ]; then echo 'agy 1.1.23'; exit 0; fi\nif [ \"$1\" = \"--help\" ]; then echo '--output-format --json-schema'; exit 0; fi\nif [ \"$1\" = \"models\" ]; then printf 'gemini-3.8-flash-high\\tGemini\\n'; exit 0; fi\necho 'permission check failed: jetski auto-denied tool call' >&2\nexit 0\n", "utf8");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  await promisify(execFile)("chmod", ["+x", join(binRoot, "agy")]);

  const { runAntigravityReview } = await import("./review-runner.mjs");
  const spec = parseReviewTaskSpec({
    promptFile: join(directory, "prompt.md"),
    evidenceFile: join(directory, "evidence.md"),
    runId: "perm-run",
    runRoot: join(directory, "runs"),
  });
  await writeFile(spec.promptFile, "prompt", "utf8");
  await writeFile(spec.evidenceFile, "evidence", "utf8");
  const envelope = await runAntigravityReview(spec, { agyCommand: join(binRoot, "agy") });
  assert.equal(envelope.status, "FAILED_CLOSED");
  assert.equal(envelope.failureCode, "HEADLESS_PERMISSION_REQUIRED");
});

test("schema validation enforces additionalProperties:false at top level and per finding", () => {
  const base = { verdict: "v", summary: "s", findings: [], evidenceLimits: ["l"] };
  assert.equal(parseReviewPayload(JSON.stringify(base)).ok, true);

  const extraTop = { ...base, extra: "x" };
  const extraTopResult = parseReviewPayload(JSON.stringify(extraTop));
  assert.equal(extraTopResult.ok, false);
  assert.match(extraTopResult.message, /top-level field 'extra' is not allowed/);

  const extraFinding = { ...base, findings: [{ severity: "P1", title: "t", evidence: "e", recommendation: "r", note: "n" }] };
  const extraFindingResult = parseReviewPayload(JSON.stringify(extraFinding));
  assert.equal(extraFindingResult.ok, false);
  assert.match(extraFindingResult.message, /findings\[0\] field 'note' is not allowed/);

  const missingRequired = { verdict: "v", findings: [] };
  assert.equal(parseReviewPayload(JSON.stringify(missingRequired)).ok, false);
  assert.match(parseReviewPayload(JSON.stringify(missingRequired)).message, /missing 'evidenceLimits'/);

  const emptyVerdict = { ...base, verdict: "  " };
  assert.match(parseReviewPayload(JSON.stringify(emptyVerdict)).message, /verdict must be a non-empty string/);

  const emptyFindingField = { ...base, findings: [{ severity: "", title: "t", evidence: "e", recommendation: "r" }] };
  assert.match(parseReviewPayload(JSON.stringify(emptyFindingField)).message, /findings\[0\].severity must be a non-empty string/);

  const emptyLimitsEntry = { ...base, evidenceLimits: ["ok", ""] };
  assert.match(parseReviewPayload(JSON.stringify(emptyLimitsEntry)).message, /evidenceLimits entries must be non-empty strings/);

  const wrongType = { ...base, findings: "not-an-array" };
  assert.match(parseReviewPayload(JSON.stringify(wrongType)).message, /findings must be an array/);
});

test("fenced JSON recovery still enforces the schema", () => {
  const fenced = "Prose preamble\n```json\n{\"verdict\":\"v\",\"summary\":\"s\",\"findings\":[],\"evidenceLimits\":[\"l\"],\"bogus\":1}\n```\ntrailing";
  const result = parseReviewPayload(fenced);
  assert.equal(result.ok, false);
  assert.match(result.message, /top-level field 'bogus' is not allowed/);

  const validFenced = "Prose\n```json\n{\"verdict\":\"v\",\"summary\":\"s\",\"findings\":[],\"evidenceLimits\":[\"l\"]}\n```\n";
  assert.equal(parseReviewPayload(validFenced).ok, true);
});

test("stream-json result event with status ERROR routes PROCESS_EXITED", () => {
  const line = JSON.stringify({ event: "result", result: { status: "ERROR", error: "model overloaded" } });
  const result = parseReviewPayload(line);
  assert.equal(result.ok, false);
  assert.equal(result.failureCode, "PROCESS_EXITED");
  assert.match(result.message, /model overloaded/);
});
