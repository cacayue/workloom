export type Config = ReturnType<typeof validateConfig>;
/**
 * Pi SDK session adapter: task-config validation, allowed-path resolution,
 * credential/model preflight, governance context loading, session
 * creation/continuation, and the result-only recovery round.
 * sdk-runner-core.mts stays the thin coordinator.
 */
import { readdir, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

import {
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";

import { isInsideRoot } from "./pi-boundary.mts";

export const THINKING_LEVELS = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);

function fail(field: string, message: string): never {
  throw new Error(`Invalid Pi SDK config ${field}: ${message}`);
}

function isRequiredString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateAbsolutePath(value: unknown, field: string) {
  if (!isRequiredString(value) || !isAbsolute(value)) {
    fail(field, "an absolute path is required");
  }
  return resolve(value);
}

/** Validate data supplied across the wrapper/SDK process boundary. */
export function validateConfig(value: Record<string, any>) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    fail("root", "an object is required");
  }

  const cwd = validateAbsolutePath(value.cwd, "cwd");
  const sessionDirectory = validateAbsolutePath(value.sessionDirectory, "sessionDirectory");
  const sessionPath = validateAbsolutePath(value.sessionPath, "sessionPath");
  const eventsPath = validateAbsolutePath(value.eventsPath, "eventsPath");
  const resultPath = validateAbsolutePath(value.resultPath, "resultPath");

  if (!isRequiredString(value.prompt)) {
    fail("prompt", "a non-empty string is required");
  }
  if (!isRequiredString(value.runId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(value.runId)) {
    fail("runId", "must match the run artifact identifier format");
  }
  const attempt = value.attempt ?? 1;
  if (!Number.isInteger(attempt) || attempt < 1) {
    fail("attempt", "a positive integer is required");
  }
  if (typeof value.continueRun !== "boolean") {
    fail("continueRun", "a boolean is required");
  }
  const allowedPaths: string[] = (value.allowedPaths ?? []).map((path: unknown, index: number) => validateAbsolutePath(path, `allowedPaths[${index}]`));
  if (allowedPaths.length === 0) {
    fail("allowedPaths", "at least one repository-relative allowed path is required for a write-capable task");
  }
  // Execution-time boundary: every allowed path must live inside the worktree.
  for (const [index, path] of allowedPaths.entries()) {
    if (!isInsideRoot(path, cwd)) {
      fail(`allowedPaths[${index}]`, `must stay inside the worktree (${cwd}); got ${path}`);
    }
  }
  const model = value.model ?? undefined;
  const thinking = value.thinking ?? undefined;
  if (model !== undefined && !isRequiredString(model)) {
    fail("model", "must be a non-empty string when provided");
  }
  if (thinking !== undefined && (!isRequiredString(thinking) || !THINKING_LEVELS.has(thinking))) {
    fail("thinking", "must be a supported Pi thinking level");
  }
  if (value.skills !== undefined && !Array.isArray(value.skills)) {
    fail("skills", "must be an array when provided");
  }
  const skills: string[] = (value.skills ?? []).map((skill: unknown, index: number) => validateAbsolutePath(skill, `skills[${index}]`));
  if (new Set(skills).size !== skills.length) {
    fail("skills", "must not contain duplicate paths");
  }
  const compaction = value.compaction ?? { enabled: false };
  if (typeof compaction.enabled !== "boolean") {
    fail("compaction.enabled", "a boolean is required when provided");
  }
  const contextWindowSize = compaction.contextWindowSize ?? undefined;
  if (contextWindowSize !== undefined && (!Number.isInteger(contextWindowSize) || contextWindowSize < 1)) {
    fail("compaction.contextWindowSize", "a positive integer is required when provided");
  }

  return {
    cwd,
    prompt: value.prompt,
    runId: value.runId,
    attempt,
    continueRun: value.continueRun,
    allowedPaths,
    sessionDirectory,
    sessionPath,
    eventsPath,
    resultPath,
    skills,
    model,
    thinking,
    compaction: { enabled: compaction.enabled, contextWindowSize },
  };
}

/**
 * Resolve allowed paths: absolutize, require containment in the target
 * worktree, and reject traversal. Returns absolute paths for SDK use.
 */
export function resolveAllowedPaths(rawPaths: unknown, cwd: string) {
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    throw new Error("At least one allowed path is required");
  }
  const resolvedRoot = resolve(cwd);
  const seen = new Set();
  const paths = [];
  for (const raw of rawPaths) {
    if (!isRequiredString(raw)) {
      throw new Error("Allowed paths must be non-empty strings");
    }
    const absolute = isAbsolute(raw) ? resolve(raw) : resolve(resolvedRoot, raw);
    const prefix = resolvedRoot.endsWith("/") ? resolvedRoot : `${resolvedRoot}/`;
    if (absolute !== resolvedRoot && !absolute.startsWith(prefix)) {
      throw new Error(`Allowed path escapes the worktree: ${raw}`);
    }
    const key = absolute.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    paths.push(absolute);
  }
  return paths;
}

/** Copy only model-selection scalars from Pi settings into an isolated runtime. */
export function createIsolatedSettings(sourceSettings: Pick<SettingsManager, "getDefaultProvider" | "getDefaultModel" | "getDefaultThinkingLevel">, options: {compactionEnabled?: boolean; contextWindowSize?: number | undefined} = {}) {
  const settingsManager = SettingsManager.inMemory({
    compaction: { enabled: options.compactionEnabled === true, ...(options.contextWindowSize === undefined ? {} : { contextWindowSize: options.contextWindowSize }) },
    retry: { enabled: true, maxRetries: 2 },
  });
  const provider = sourceSettings?.getDefaultProvider();
  const model = sourceSettings?.getDefaultModel();
  const thinking = sourceSettings?.getDefaultThinkingLevel();

  if (isRequiredString(provider) && isRequiredString(model)) {
    settingsManager.setDefaultModelAndProvider(provider, model);
  }
  if (isRequiredString(thinking) && THINKING_LEVELS.has(thinking)) {
    settingsManager.setDefaultThinkingLevel(thinking);
  }
  return settingsManager;
}

export function resolveModel<T>(modelRuntime: {getModel(provider: string, id: string): T | undefined}, modelReference: string | undefined, settingsManager: Pick<SettingsManager, "getDefaultProvider" | "getDefaultModel">) {
  const defaultProvider = settingsManager?.getDefaultProvider();
  const defaultModel = settingsManager?.getDefaultModel();
  const effectiveReference = modelReference ?? (defaultProvider && defaultModel ? `${defaultProvider}/${defaultModel}` : undefined);
  if (!effectiveReference) {
    return undefined;
  }
  const separator = effectiveReference.indexOf("/");
  if (separator < 1 || separator === effectiveReference.length - 1) {
    throw new Error("model must use provider/model-id format");
  }
  const model = modelRuntime.getModel(effectiveReference.slice(0, separator), effectiveReference.slice(separator + 1));
  if (!model) {
    throw new Error("configured model is unavailable in Pi's local catalog");
  }
  return model;
}

/**
 * Credential/model preflight: confirm the target provider resolves stored
 * credential metadata and the model exists, without reading credential
 * bodies. Returns sanitized preflight facts for the artifact.
 */
export async function preflightModelAccess(modelRuntime: {checkAuth(provider: string): Promise<{type?: string; source?: string} | undefined>; hasConfiguredAuth(provider: string): boolean}, model: {provider: string | {id: string}; id: string}) {
  const providerId = typeof model.provider === "string" ? model.provider : model.provider.id;
  const check = await modelRuntime.checkAuth(providerId).catch(() => undefined);
  return {
    provider: providerId,
    model: `${providerId}/${model.id}`,
    authConfigured: check !== undefined || modelRuntime.hasConfiguredAuth(providerId),
    authType: check?.type ?? null,
    authSource: check?.source ?? null,
  };
}

/** Run credential/model preflight before any session is created. */
export async function runPreflight(config: Config, settingsManager: SettingsManager) {
  const modelRuntime = await createPreflightModelRuntime();
  try {
    const model = resolveModel(modelRuntime, config.model, settingsManager);
    if (!model) throw new Error("No model configured");
    const facts = await preflightModelAccess(modelRuntime, model);
    if (!facts.authConfigured) {
      const error = new Error(`No configured credential for provider '${facts.provider}'. Complete provider sign-in, then retry.`);
      Object.assign(error, { failureCode: "AUTH_REQUIRED" });
      throw error;
    }
    return facts;
  } finally {
    if ("dispose" in modelRuntime && typeof modelRuntime.dispose === "function") await modelRuntime.dispose();
  }
}

/**
 * Create the resource loader: repository governance context via Pi's native
 * loader, isolated global resources, and only TaskSpec-approved extras.
 */
export function createGovernedResourceLoader(config: Config, settingsManager: SettingsManager, options: {additionalExtensionPaths?: string[]; appendSystemPrompt?: string[]} = {}) {
  return new DefaultResourceLoader({
    cwd: config.cwd,
    agentDir: join(config.sessionDirectory, ".pi-agent-sdk"),
    settingsManager,
    additionalSkillPaths: config.skills,
    additionalExtensionPaths: options.additionalExtensionPaths ?? [],
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    // Load AGENTS.md context files so the delegated session sees governance rules.
    noContextFiles: false,
    appendSystemPrompt: options.appendSystemPrompt ?? [
      "Execute the assigned coding task in the configured worktree.",
      "Use only enabled tools. Submit submit_pi_agent_task_result exactly once as the final action.",
    ],
  });
}

/** Select the persisted session API branch without reusing implicit recent-session state. */
export async function resolveSessionPath(config: Pick<Config, "continueRun" | "sessionPath" | "sessionDirectory">) {
  if (!config.continueRun) {
    return config.sessionPath;
  }
  const candidates = (await readdir(config.sessionDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    .map((entry) => join(config.sessionDirectory, entry.name));
  if (candidates.length !== 1) {
    fail("sessionDirectory", "continuation requires exactly one persisted JSONL session");
  }
  return candidates[0]!;
}

export async function createSessionManager(config: Pick<Config, "continueRun" | "sessionPath" | "sessionDirectory" | "cwd" | "runId">) {
  const sessionPath = await resolveSessionPath(config);
  return config.continueRun
    ? SessionManager.open(sessionPath, config.sessionDirectory, config.cwd)
    : SessionManager.create(config.cwd, config.sessionDirectory, { id: config.runId });
}

async function assertDirectory(path: string, field: string) {
  try {
    if (!(await stat(path)).isDirectory()) {
      fail(field, "must identify an existing directory");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      fail(field, "must identify an existing directory");
    }
    throw error;
  }
}

async function assertSkillDirectories(skills: string[]) {
  for (const skill of skills) {
    await assertDirectory(skill, "skills");
    try {
      if (!(await stat(join(skill, "SKILL.md"))).isFile()) {
        fail("skills", "each entry must contain SKILL.md");
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        fail("skills", "each entry must contain SKILL.md");
      }
      throw error;
    }
  }
}

/** Task-config validation that also requires the directories to exist. */
export async function validateTaskConfig(rawConfig: Parameters<typeof validateConfig>[0]) {
  const config = validateConfig(rawConfig);
  await assertDirectory(config.cwd, "cwd");
  await assertSkillDirectories(config.skills);
  return config;
}

/** Build the ModelRuntime used for preflight and the live session. */
export async function createPreflightModelRuntime() {
  return ModelRuntime.create({ refreshOnCreate: false });
}

/** Build the system prompt preamble naming governance sources and boundaries. */
export function buildTaskPreamble(config: Config, preflight?: {model: string}) {
  return [
    "Execute the assigned coding task in the configured worktree.",
    `Allowed write paths (repository-relative): ${config.allowedPaths.join(", ")}`,
    "Repository AGENTS.md governance files are loaded into context; follow them.",
    config.skills.length > 0
      ? `Approved Skills for this task: ${config.skills.map((skill) => skill.split(/[\\/]/).pop()).join(", ")}.`
      : "",
    preflight ? `Resolved model: ${preflight.model}.` : "",
    "Use only enabled tools. Submit submit_pi_agent_task_result exactly once as the final action.",
  ]
    .filter(Boolean)
    .join(" ");
}
