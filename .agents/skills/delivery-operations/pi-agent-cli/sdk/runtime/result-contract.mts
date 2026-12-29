/**
 * SubagentResultContract — shared result semantics for the Pi implementation
 * subagent and the Antigravity read-only review subagent.
 *
 * Zero-dependency Node ESM module. The JSON Schema in result.schema.json
 * documents the envelope structure; this module is the executable validator
 * and owns the deterministic status->nextAction routing plus the adapter- and
 * role-specific invariants. Provider-specific CLI parameters stay in the
 * adapters; nothing here may branch on a concrete CLI.
 */

export const SCHEMA_VERSION = 1;

export const ADAPTERS = /** @type {const} */ (["pi", "antigravity"]);
export const ROLES = /** @type {const} */ (["implementation", "review"]);
export const STATUSES = /** @type {const} */ ([
  "COMPLETED",
  "PARTIAL_DONE",
  "BLOCKED",
  "NEEDS_INPUT",
  "FAILED_CLOSED",
]);
export const NEXT_ACTIONS = /** @type {const} */ (["VERIFY", "CONTINUE", "ASK_USER", "STOP"]);
export const FAILURE_CODES = /** @type {const} */ ([
  "BINARY_UNAVAILABLE",
  "MODEL_UNAVAILABLE",
  "AUTH_REQUIRED",
  "HEADLESS_PERMISSION_REQUIRED",
  "TIMEOUT",
  "RESULT_MISSING",
  "RESULT_INVALID",
  "SCOPE_VIOLATION",
  "PROCESS_EXITED",
]);
export const COMMAND_PURPOSES = /** @type {const} */ (["implementation", "verification"]);

/** Deterministic routing from status to the allowed nextAction set. */
export const STATUS_ROUTES = Object.freeze({
  COMPLETED: ["VERIFY"],
  PARTIAL_DONE: ["CONTINUE", "VERIFY"],
  BLOCKED: ["STOP"],
  NEEDS_INPUT: ["ASK_USER"],
  FAILED_CLOSED: ["STOP"],
});

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isRequiredString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** @param {string} message - never returns */
function invalid(message: string): never {
  throw new Error(`Invalid ResultEnvelope: ${message}`);
}

/** Validate a repository-relative POSIX path; artifact refs may use `.local/**`. */
export function isRepositoryRelativePosixPath(value: unknown) {
  if (!isRequiredString(value) || value.includes("\\") || value.startsWith("/")) return false;
  const segments = value.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

function assertRepoRelativePaths(value: unknown, field: string) {
  if (!Array.isArray(value)) invalid(`${field} must be an array`);
  for (const entry of value) {
    if (!isRepositoryRelativePosixPath(entry)) {
      invalid(`${field} entries must be repository-relative POSIX paths: ${JSON.stringify(entry)}`);
    }
  }
}

function assertTiming(timing: unknown) {
  if (!isPlainObject(timing)) invalid("timing must be an object");
  for (const field of ["startedAt", "finishedAt", "durationMs"]) {
    if (!(field in timing)) invalid(`timing is missing '${field}'`);
  }
  for (const field of ["startedAt", "finishedAt"]) {
    const value = timing[field];
    if (!isRequiredString(value) || Number.isNaN(Date.parse(value))) {
      invalid(`timing.${field} must be an ISO-8601 timestamp`);
    }
  }
  if (!Number.isInteger(timing.durationMs) || timing.durationMs < 0) {
    invalid("timing.durationMs must be a non-negative integer");
  }
  const started = Date.parse(timing.startedAt);
  const finished = Date.parse(timing.finishedAt);
  if (finished < started) invalid("timing.finishedAt precedes timing.startedAt");
}

function assertCommands(commands: unknown) {
  if (!Array.isArray(commands)) invalid("commands must be an array");
  for (const command of commands) {
    if (!isPlainObject(command)) invalid("commands entries must be objects");
    for (const field of ["command", "exitCode", "purpose"]) {
      if (!(field in command)) invalid(`command is missing '${field}'`);
    }
    if (!isRequiredString(command.command)) invalid("command.command must be a non-empty string");
    if (!Number.isInteger(command.exitCode)) invalid("command.exitCode must be an integer");
    if (!COMMAND_PURPOSES.includes(command.purpose)) {
      invalid(`command.purpose must be one of ${COMMAND_PURPOSES.join(", ")}`);
    }
  }
}

function assertFindings(findings: unknown) {
  if (!Array.isArray(findings)) invalid("findings must be an array");
  for (const finding of findings) {
    if (!isPlainObject(finding)) invalid("findings entries must be objects");
    for (const field of ["severity", "title", "evidence", "recommendation"]) {
      if (!(field in finding)) invalid(`finding is missing '${field}'`);
      if (!isRequiredString(finding[field])) invalid(`finding.${field} must be a non-empty string`);
    }
  }
}

function assertAdapterInvariants(envelope: Record<string, any>, adapter: string) {
  if (adapter === "pi") {
    // Pi completed a real change, or it explained why the tree is untouched
    // with a passing focused command as proof.
    if (envelope.status === "COMPLETED" && envelope.changedFiles.length === 0 && !envelope.noChangeReason) {
      invalid("pi COMPLETED requires changedFiles or noChangeReason with a passing focused verification");
    }
    if (envelope.status === "COMPLETED" && envelope.changedFiles.length > 0 && envelope.noChangeReason) {
      invalid("pi COMPLETED cannot combine changedFiles with noChangeReason");
    }
  } else if (adapter === "antigravity") {
    // The reviewer never writes; changedFiles stays empty and every completed
    // review names its evidence and its limits.
    if (envelope.changedFiles.length > 0) {
      invalid("antigravity changedFiles must always be empty");
    }
    if (envelope.status === "COMPLETED" && (envelope.evidenceRefs.length === 0 || envelope.limitations.length === 0)) {
      invalid("antigravity COMPLETED requires evidenceRefs and limitations");
    }
  }
}

/**
 * Validate one ResultEnvelope against the shared contract.
 *
 * @param {unknown} value
 * @param {{ adapter?: string, role?: string }} [options]
 *   When adapter/role are supplied they must match the envelope and the
 *   adapter-specific invariants are enforced.
 * @returns {Record<string, unknown>} the validated envelope
 */
export function validateResultEnvelope(value: unknown, options: {adapter?: string; role?: string} = {}) {
  if (!isPlainObject(value)) invalid("an object is required");

  if (value.schemaVersion !== SCHEMA_VERSION) invalid(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!isPlainObject(value.timing)) invalid("timing is required");

  for (const field of ["runId", "attempt", "adapter", "role", "status", "summary", "changedFiles", "commands", "evidenceRefs", "nextAction"]) {
    if (!(field in value)) invalid(`missing '${field}'`);
  }

  if (!isRequiredString(value.runId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(value.runId)) {
    invalid("runId must match the run artifact identifier format");
  }
  if (!Number.isInteger(value.attempt) || value.attempt < 1) invalid("attempt must be a positive integer");
  if (!ADAPTERS.includes(value.adapter)) invalid(`adapter must be one of ${ADAPTERS.join(", ")}`);
  if (!ROLES.includes(value.role)) invalid(`role must be one of ${ROLES.join(", ")}`);
  if (!STATUSES.includes(value.status)) invalid(`status must be one of ${STATUSES.join(", ")}`);
  if (!isRequiredString(value.summary)) invalid("summary must be a non-empty string");

  assertRepoRelativePaths(value.changedFiles, "changedFiles");
  assertRepoRelativePaths(value.evidenceRefs, "evidenceRefs");
  assertCommands(value.commands);
  if (!Array.isArray(value.limitations)) invalid("limitations must be an array");
  if (!value.limitations.every(isRequiredString)) invalid("limitations entries must be non-empty strings");
  assertFindings(value.findings);
  assertTiming(value.timing);

  if (!NEXT_ACTIONS.includes(value.nextAction)) invalid(`nextAction must be one of ${NEXT_ACTIONS.join(", ")}`);
  const allowedRoutes = STATUS_ROUTES[value.status as keyof typeof STATUS_ROUTES];
  if (!allowedRoutes.includes(value.nextAction)) {
    invalid(`status ${value.status} requires nextAction ${allowedRoutes.join(" or ")}`);
  }
  if (["CONTINUE", "ASK_USER"].includes(value.nextAction) && !isRequiredString(value.nextPrompt)) {
    invalid(`nextAction ${value.nextAction} requires a non-empty nextPrompt`);
  }
  if (value.nextPrompt !== undefined && value.nextPrompt !== null && !isRequiredString(value.nextPrompt)) {
    invalid("nextPrompt must be a non-empty string when present");
  }

  if (value.failureCode != null) {
    if (!FAILURE_CODES.includes(value.failureCode)) {
      invalid(`failureCode must be null or one of ${FAILURE_CODES.join(", ")}`);
    }
    if (["COMPLETED", "PARTIAL_DONE", "NEEDS_INPUT"].includes(value.status)) {
      invalid(`status ${value.status} cannot carry a failureCode`);
    }
  }
  if (["BLOCKED", "FAILED_CLOSED"].includes(value.status) && value.failureCode === undefined) {
    invalid(`status ${value.status} requires failureCode`);
  }
  if (["COMPLETED", "PARTIAL_DONE", "NEEDS_INPUT"].includes(value.status) && value.failureCode != null) {
    invalid(`status ${value.status} cannot carry a failureCode`);
  }

  if (options.adapter !== undefined) {
    if (options.adapter !== value.adapter) invalid(`adapter mismatch: expected ${options.adapter}`);
    assertAdapterInvariants(value, value.adapter);
  }
  if (options.role !== undefined && options.role !== value.role) {
    invalid(`role mismatch: expected ${options.role}`);
  }
  return value;
}

/**
 * Build a normalized failed-closed envelope for adapter-level failures
 * (preflight, timeout, missing result, scope violation).
 *
 * @param {{ adapter: string, role: string, runId: string, attempt: number,
 *           failureCode: string, summary: string, startedAt?: string,
 *           evidenceRefs?: string[], limitations?: string[] }} input
 */
export function failedEnvelope(input: {adapter: string; role: string; runId: string; attempt: number; failureCode: string; summary: string; startedAt?: string; evidenceRefs?: string[]; limitations?: string[]}) {
  const startedAt = input.startedAt ?? new Date().toISOString();
  const finishedAt = new Date().toISOString();
  return validateResultEnvelope(
    {
      schemaVersion: SCHEMA_VERSION,
      runId: input.runId,
      attempt: input.attempt,
      adapter: input.adapter,
      role: input.role,
      status: "FAILED_CLOSED",
      failureCode: input.failureCode,
      summary: input.summary,
      changedFiles: [],
      noChangeReason: null,
      findings: [],
      commands: [],
      evidenceRefs: input.evidenceRefs ?? [],
      limitations: input.limitations ?? [],
      nextAction: "STOP",
      nextPrompt: null,
      timing: { startedAt, finishedAt, durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)) },
    },
    { adapter: input.adapter, role: input.role },
  );
}

/** Map a status to its deterministic single nextAction when the route is unique. */
export function nextActionFor(status: keyof typeof STATUS_ROUTES) {
  const routes = STATUS_ROUTES[status];
  if (!routes) invalid(`unknown status ${status}`);
  return routes.length === 1 ? routes[0] : routes;
}
