/**
 * Antigravity review runner core: CLI capability preflight, failure
 * classification, review payload validation, and ResultEnvelope mapping.
 * review-runner.mjs handles spawn/stdin/timeouts/artifacts; this module stays
 * pure and testable against a stub `agy`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { SCHEMA_VERSION, failedEnvelope, validateResultEnvelope } from "../../../../../tools/cli-subagent-contract/contract.mjs";

export const DEFAULT_MODEL = "gemini-3.8-flash-high";
export const REVIEW_MODES = ["page-static", "page-visual", "architecture", "combined"];

const PERMISSION_MARKERS = [
  "jetski",
  "auto-denied",
  "permission check failed",
  "cannot prompt",
  "permission denied",
];
const AUTH_MARKERS = ["not logged in", "authentication required", "please sign in", "unauthorized"];
const EMPTY_OUTPUT_MARKERS = ["no output produced"];

function isRequiredString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/** Normalize wrapper parameters into a validated review TaskSpec. */
export function parseReviewTaskSpec(raw) {
  const errors = [];
  const mode = raw.mode ?? "combined";
  if (!REVIEW_MODES.includes(mode)) errors.push(`mode must be one of ${REVIEW_MODES.join(", ")}`);
  if (!isRequiredString(raw.promptFile)) errors.push("promptFile is required");
  if (!isRequiredString(raw.evidenceFile)) errors.push("evidenceFile is required");
  if (!isRequiredString(raw.runId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(raw.runId)) {
    errors.push("runId must match the run artifact identifier format");
  }
  const attempt = raw.attempt ?? 1;
  if (!Number.isInteger(attempt) || attempt < 1) errors.push("attempt must be a positive integer");
  const timeoutSec = raw.timeoutSec ?? 900;
  if (!Number.isInteger(timeoutSec) || timeoutSec < 1) errors.push("timeoutSec must be a positive integer");
  if (raw.model !== undefined && raw.model !== null && !isRequiredString(raw.model)) {
    errors.push("model must be a non-empty string when provided");
  }
  if (errors.length > 0) {
    throw new Error(`Invalid review TaskSpec: ${errors.join("; ")}`);
  }
  return {
    mode,
    promptFile: raw.promptFile,
    evidenceFile: raw.evidenceFile,
    runId: raw.runId,
    attempt,
    model: raw.model ?? DEFAULT_MODEL,
    timeoutSec,
    cwd: raw.cwd,
    runRoot: raw.runRoot,
  };
}

/** Aggregate preflight facts recorded to capability.json. */
export function buildCapabilityArtifact({ agyPath, version, models, model, helpFlags }) {
  return {
    agyPath,
    version,
    model,
    modelAvailable: models.includes(model),
    availableModels: models,
    outputFormatSupported: helpFlags.includes("--output-format"),
    jsonSchemaSupported: helpFlags.includes("--json-schema"),
    sandboxSupported: helpFlags.includes("--sandbox"),
    inputFormatSupported: helpFlags.includes("--input-format"),
    dangerouslySkippedPermissionsUsed: false,
  };
}

/** Parse one review payload from plain JSON or an agy stream-json result event. */
export function extractStreamJsonResult(stdoutText) {
  const lines = stdoutText.split("\n").filter((line) => line.trim());
  for (const line of lines.reverse()) {
    try {
      const parsed = JSON.parse(line);
      if (parsed?.event === "result" && parsed?.result) {
        return parsed.result;
      }
    } catch { /* not the result line */ }
  }
  return undefined;
}

/**
 * Extract the first JSON object from a mixed-prose response. Candidates come
 * from fenced blocks first, then balanced-brace scans. Returns the first
 * object that satisfies the review schema, or undefined when none qualifies.
 */
export function extractFirstSchemaValidObject(text, schema = loadReviewSchema()) {
  const candidates = [];
  const fenceRe = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/g;
  for (const match of text.matchAll(fenceRe)) {
    candidates.push(match[1]);
  }
  // Balanced-brace scan for top-level objects outside fences.
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (const [index, char] of [...text].entries()) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      if (depth === 0) start = index;
      depth++;
    } else if (char === "}") {
      depth--;
      if (depth === 0 && start >= 0) {
        candidates.push(text.slice(start, index + 1));
        start = -1;
      }
    }
  }
  let firstParseError = null;
  for (const candidate of candidates) {
    let parsed;
    try {
      parsed = JSON.parse(candidate);
    } catch (error) {
      firstParseError ??= error.message;
      continue;
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) continue;
    if (validatePayloadAgainstSchema(parsed, schema) === null) {
      return parsed;
    }
  }
  return undefined;
}

/**
 * Validate payload against the bundled review-schema.json constraints:
 * required fields, types, non-empty strings, and additionalProperties:false
 * at both top level and per finding. Returns an error message or null.
 */
export function validatePayloadAgainstSchema(payload, schema = loadReviewSchema()) {
  if (schema.additionalProperties === false) {
    const allowed = new Set(Object.keys(schema.properties ?? {}));
    for (const key of Object.keys(payload)) {
      if (!allowed.has(key)) {
        return `top-level field '${key}' is not allowed by the review schema`;
      }
    }
  }
  for (const field of schema.required ?? []) {
    if (!(field in payload)) return `review payload is missing '${field}'`;
  }
  for (const [field, spec] of Object.entries(schema.properties ?? {})) {
    if (!(field in payload)) continue;
    const value = payload[field];
    if (spec.type === "string") {
      if (!isRequiredString(value)) return `${field} must be a non-empty string`;
    } else if (spec.type === "array") {
      if (!Array.isArray(value)) return `${field} must be an array`;
      const itemSchema = spec.items;
      if (itemSchema?.type === "string") {
        if (!value.every(isRequiredString)) return `${field} entries must be non-empty strings`;
      } else if (itemSchema?.type === "object") {
        for (const [index, finding] of value.entries()) {
          const findingError = validateFindingAgainstSchema(finding, itemSchema, index);
          if (findingError) return findingError;
        }
      }
    }
  }
  return null;
}

function validateFindingAgainstSchema(finding, schema, index) {
  if (finding === null || typeof finding !== "object" || Array.isArray(finding)) {
    return `findings[${index}] must be an object`;
  }
  if (schema.additionalProperties === false) {
    const allowed = new Set(Object.keys(schema.properties ?? {}));
    for (const key of Object.keys(finding)) {
      if (!allowed.has(key)) {
        return `findings[${index}] field '${key}' is not allowed by the review schema`;
      }
    }
  }
  for (const field of schema.required ?? []) {
    if (!(field in finding)) return `findings[${index}] is missing '${field}'`;
  }
  for (const [field, spec] of Object.entries(schema.properties ?? {})) {
    if (!(field in finding)) continue;
    if (spec.type === "string" && !isRequiredString(finding[field])) {
      return `findings[${index}].${field} must be a non-empty string`;
    }
  }
  return null;
}

/** Structured review payload contract produced by the model via --json-schema. */
export function parseReviewPayload(stdoutText) {
  if (!isRequiredString(stdoutText)) {
    return { ok: false, failureCode: "RESULT_MISSING", message: "agy produced empty stdout." };
  }
  let parsed;
  const streamResult = extractStreamJsonResult(stdoutText);
  if (streamResult) {
    if (streamResult.status && streamResult.status !== "SUCCESS") {
      return { ok: false, failureCode: "PROCESS_EXITED", message: `agy result status ${streamResult.status}: ${streamResult.error ?? "unknown"}` };
    }
    parsed = streamResult;
  } else {
    try {
      parsed = JSON.parse(stdoutText);
    } catch (error) {
      const start = stdoutText.indexOf("{");
      const end = stdoutText.lastIndexOf("}");
      if (start >= 0 && end > start) {
        try {
          parsed = JSON.parse(stdoutText.slice(start, end + 1));
        } catch {
          return { ok: false, failureCode: "RESULT_INVALID", message: `agy stdout is not valid JSON: ${error.message}` };
        }
      } else {
        return { ok: false, failureCode: "RESULT_INVALID", message: `agy stdout is not valid JSON: ${error.message}` };
      }
    }
    if (parsed && typeof parsed === "object" && "response" in parsed) {
      parsed = parsed.response;
    }
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return { ok: false, failureCode: "RESULT_INVALID", message: "agy response is prose instead of schema-validated JSON." };
      }
    }
  }
  // Stream-json result events carry the payload inside `response`.
  let payload = parsed;
  if (payload && typeof payload === "object" && "response" in payload) {
    payload = payload.response;
  }
  if (typeof payload === "string") {
    // The model may wrap JSON in a markdown fence, append tool-echo JSON
    // objects, or emit prose plus a fenced object. Scan candidate JSON
    // objects in order and accept the first one that parses AND validates
    // against the schema; otherwise report the first parse error.
    payload = extractFirstSchemaValidObject(payload);
    if (payload === undefined) {
      return { ok: false, failureCode: "RESULT_INVALID", message: "agy response contains no schema-valid JSON object." };
    }
  }
  if (payload === null || typeof payload !== "object") {
    return { ok: false, failureCode: "RESULT_INVALID", message: "agy payload is not an object." };
  }
  const schemaError = validatePayloadAgainstSchema(payload);
  if (schemaError) {
    return { ok: false, failureCode: "RESULT_INVALID", message: `agy payload violates the review schema: ${schemaError}` };
  }
  return { ok: true, payload };
}

/**
 * Classify one finished CLI run. Permission/auth markers outrank exit code 0
 * because Antigravity headless can auto-deny and still exit successfully.
 */
export function classifyRunOutcome({ exitCode, timedOut, stdoutText, stderrText }) {
  if (timedOut) {
    return { ok: false, failureCode: "TIMEOUT", message: `agy timed out and the process tree was reclaimed.` };
  }
  const combined = `${stdoutText ?? ""}\n${stderrText ?? ""}`;
  if (PERMISSION_MARKERS.some((marker) => combined.toLowerCase().includes(marker))) {
    return {
      ok: false,
      failureCode: "HEADLESS_PERMISSION_REQUIRED",
      message: "agy auto-denied a permission request in headless mode; supply the evidence in the prompt instead.",
    };
  }
  if (AUTH_MARKERS.some((marker) => combined.toLowerCase().includes(marker))) {
    return {
      ok: false,
      failureCode: "AUTH_REQUIRED",
      message: "agy authentication is missing; run `agy` interactively once to complete sign-in.",
    };
  }
  if (exitCode !== 0) {
    return { ok: false, failureCode: "PROCESS_EXITED", message: `agy exited with code ${exitCode}.` };
  }
  if (EMPTY_OUTPUT_MARKERS.some((marker) => combined.toLowerCase().includes(marker)) && !isRequiredString(stdoutText)) {
    return { ok: false, failureCode: "RESULT_MISSING", message: "agy produced no output." };
  }
  return { ok: true };
}

/** Map a validated review payload into the shared ResultEnvelope. */
export function buildReviewEnvelope({ taskSpec, payload, startedAt, sandboxDir, rawOutputRef }) {
  const finishedAt = new Date().toISOString();
  const evidenceRefs = [
    rawOutputRef,
    `prompt:${taskSpec.promptFile}`,
    `evidence:${taskSpec.evidenceFile}`,
  ];
  const limitations = [...payload.evidenceLimits];
  if (limitations.length === 0) {
    limitations.push("Evidence-only review: no repository, runtime, or visual access beyond the supplied bundle.");
  }
  return validateResultEnvelope(
    {
      schemaVersion: SCHEMA_VERSION,
      runId: taskSpec.runId,
      attempt: taskSpec.attempt,
      adapter: "antigravity",
      role: "review",
      status: "COMPLETED",
      failureCode: null,
      summary: payload.verdict,
      changedFiles: [],
      noChangeReason: null,
      findings: payload.findings,
      commands: [],
      evidenceRefs,
      limitations,
      nextAction: "VERIFY",
      nextPrompt: null,
      timing: {
        startedAt,
        finishedAt,
        durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
      },
    },
    { adapter: "antigravity", role: "review" },
  );
}

export function reviewFailureEnvelope({ taskSpec, failureCode, message, startedAt }) {
  return failedEnvelope({
    adapter: "antigravity",
    role: "review",
    runId: taskSpec.runId,
    attempt: taskSpec.attempt,
    failureCode,
    summary: message,
    startedAt,
    limitations: ["Review did not complete; see artifacts for diagnostics."],
  });
}

export function loadReviewSchema() {
  const schemaPath = fileURLToPath(new URL("./review-schema.json", import.meta.url));
  return JSON.parse(readFileSync(schemaPath, "utf8"));
}
