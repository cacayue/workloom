import type {Config} from "./pi-session-adapter.mts";
import type {SessionManager} from "@earendil-works/pi-coding-agent";
import type {createEventWriter} from "./event-sink.mts";
type Events = ReturnType<typeof createEventWriter>;
import { createAgentSession } from "@earendil-works/pi-coding-agent";

import { resolveVisionExtensionPath } from "./vision-bridge.mts";
import { createBoundaryEnforcedBaseTools } from "./pi-boundary.mts";
import {
  buildTaskPreamble,
  createGovernedResourceLoader,
  createIsolatedSettings,
  createPreflightModelRuntime,
  createSessionManager,
  resolveModel,
  runPreflight,
} from "./pi-session-adapter.mts";
import { RESULT_TOOL_NAME, createTaskResultTool } from "./pi-result-adapter.mts";
import { restrictFileAccess } from "./event-sink.mts";

export { resolveVisionExtensionPath, runPreflight };

export const BUILTIN_TOOL_ALLOWLIST = ["read", "grep", "find", "ls", "bash", "edit", "write"];
export const TOOL_ALLOWLIST = [...BUILTIN_TOOL_ALLOWLIST, RESULT_TOOL_NAME];

async function loadSettings(config: Config) {
  const { SettingsManager } = await import("@earendil-works/pi-coding-agent");
  // Read only default model-selection scalars from global Pi settings. Packages and paths stay isolated.
  const globalSettings = SettingsManager.create(config.cwd, undefined, { projectTrusted: false });
  return createIsolatedSettings(globalSettings, {
    compactionEnabled: config.compaction.enabled,
    contextWindowSize: config.compaction.contextWindowSize,
  });
}

function visionExtensionPaths(events: Events) {
  const visionExtension = resolveVisionExtensionPath();
  if (visionExtension) {
    void events.write("vision_extension_loaded", { path: visionExtension });
    return [visionExtension];
  }
  return [];
}

const RECOVERY_SYSTEM_PROMPT = [
  "Immediately call submit_pi_agent_task_result based on the work already completed in this session.",
  "Do not read, edit, write, or run any command. Submit the result now.",
];

/**
 * Run one SDK round. When options.recovery is true the round registers only
 * the result tool and instructs the model to submit immediately.
 */
export async function runSdkRound(config: Config, sessionManager: SessionManager, events: Events, options: {recovery?: boolean; startedAt?: string; onResult?: (result: Record<string, unknown>) => void; preflight?: {model: string}} = {}) {
  const settingsManager = await loadSettings(config);
  const modelRuntime = await createPreflightModelRuntime();
  const model = resolveModel(modelRuntime, config.model, settingsManager);
  const recovery = options.recovery === true;
  const startedAt = options.startedAt ?? new Date().toISOString();
  const boundaryTools = recovery ? undefined : createBoundaryEnforcedBaseTools(config);
  const taskResultTool = createTaskResultTool(config.resultPath, async (result) => {
    await options.onResult?.(result);
  }, { runIdentity: { runId: config.runId, attempt: config.attempt, startedAt } });

  const resourceLoader = createGovernedResourceLoader(config, settingsManager, {
    additionalExtensionPaths: recovery ? [] : visionExtensionPaths(events),
    appendSystemPrompt: recovery
      ? RECOVERY_SYSTEM_PROMPT
      : [buildTaskPreamble(config, options.preflight)],
  });
  await resourceLoader.reload();

  const baseTools = boundaryTools;
  const { session } = await createAgentSession({
    cwd: config.cwd,
    modelRuntime,
    ...(model ? { model } : {}),
    thinkingLevel: config.thinking ?? settingsManager.getDefaultThinkingLevel(),
    tools: recovery ? [RESULT_TOOL_NAME] : TOOL_ALLOWLIST,
    customTools: [taskResultTool],
    ...(baseTools ? {baseToolsOverride: baseTools} : {}),
    resourceLoader,
    sessionManager,
    settingsManager,
  });
  session.agent.toolExecution = "sequential";
  const unsubscribe = session.subscribe((event) => {
    void events.write("pi_event", event);
  });
  try {
    await session.prompt(
      recovery
        ? `Submit the task result for run ${config.runId} attempt ${config.attempt} now.`
        : config.prompt,
    );
  } finally {
    unsubscribe();
  }
  await restrictFileAccess(config.sessionDirectory, 0o700);
  if (session.sessionFile) {
    await restrictFileAccess(session.sessionFile, 0o600);
  }
  return { session, recovery };
}

export { createSessionManager };
