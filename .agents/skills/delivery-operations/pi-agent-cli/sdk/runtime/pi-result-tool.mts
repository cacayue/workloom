
import { Type } from "typebox";

import { SCHEMA_VERSION, validateResultEnvelope } from "./result-contract.mts";
import { sanitize, writeJsonAtomically } from "./event-sink.mts";

export const RESULT_TOOL_NAME = "submit_pi_agent_task_result";

const STATUSES = ["COMPLETED", "PARTIAL_DONE", "BLOCKED", "NEEDS_INPUT", "FAILED_CLOSED"];
const NEXT_ACTIONS = ["VERIFY", "CONTINUE", "ASK_USER", "STOP"];
const PURPOSES = ["implementation", "verification"];

const taskResultSchema = Type.Object({
  schemaVersion: Type.Optional(Type.Integer()),
  runId: Type.Optional(Type.String()),
  attempt: Type.Optional(Type.Integer()),
  status: Type.Union(STATUSES.map((value) => Type.Literal(value))),
  summary: Type.String(),
  changedFiles: Type.Array(Type.String()),
  noChangeReason: Type.Optional(Type.String()),
  commands: Type.Array(
    Type.Object({
      command: Type.String(),
      exitCode: Type.Integer(),
      purpose: Type.Union(PURPOSES.map((value) => Type.Literal(value))),
    }),
  ),
  evidenceRefs: Type.Array(Type.String()),
  limitations: Type.Optional(Type.Array(Type.String())),
  nextAction: Type.Union(NEXT_ACTIONS.map((value) => Type.Literal(value))),
  nextPrompt: Type.Optional(Type.String()),
});

/**
 * Create the only SDK-added tool. The model supplies task semantics; run
 * identity fields (schemaVersion, runId, attempt, adapter, role, timing) are
 * filled by the adapter so the envelope always satisfies the shared contract.
 */
export function defineTaskResultTool(resultPath: string, onSubmit: (result: ReturnType<typeof validateResultEnvelope>) => void = () => {}, options: {promptGuidelines?: string[]; runIdentity?: {runId?: string; startedAt?: string; attempt?: number}} = {}) {
  let submitted = false;
  const runIdentity = options.runIdentity ?? {};
  return {
    name: RESULT_TOOL_NAME,
    label: "Submit Pi Agent Task Result",
    description: "Submit the final machine-readable result exactly once after the coding task is complete.",
    promptSnippet: "Submit exactly one final task result.",
    promptGuidelines: options.promptGuidelines ?? [
      "Call submit_pi_agent_task_result exactly once as the final action.",
      "Use repository-relative POSIX paths for changedFiles and evidenceRefs.",
      "Report only commands that actually ran and their observed exit codes.",
    ],
    parameters: taskResultSchema,
    executionMode: "sequential" as const,
    async execute(_toolCallId: string, params: {status: string; summary: string; changedFiles: string[]; noChangeReason?: string; commands: {command: string; exitCode: number; purpose: string}[]; evidenceRefs: string[]; limitations?: string[]; nextAction: string; nextPrompt?: string}) {
      if (submitted) {
        throw new Error("submit_pi_agent_task_result may be called only once");
      }
      const startedAt = runIdentity.startedAt ?? new Date().toISOString();
      const finishedAt = new Date().toISOString();
      const envelope = validateResultEnvelope(
        {
          schemaVersion: SCHEMA_VERSION,
          runId: runIdentity.runId ?? "unknown-run",
          attempt: runIdentity.attempt ?? 1,
          adapter: "pi",
          role: "implementation",
          status: params.status,
          failureCode: null,
          summary: params.summary,
          changedFiles: params.changedFiles,
          noChangeReason: params.noChangeReason ?? null,
          findings: [],
          commands: params.commands,
          evidenceRefs: params.evidenceRefs,
          limitations: params.limitations ?? [],
          nextAction: params.nextAction,
          nextPrompt: params.nextPrompt ?? null,
          timing: { startedAt, finishedAt, durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)) },
        },
        { adapter: "pi", role: "implementation" },
      );
      submitted = true;
      await writeJsonAtomically(resultPath, envelope);
      await onSubmit(envelope);
      return {
        content: [{ type: "text" as const, text: "Task result saved. End the task now." }],
        details: sanitize(envelope),
        terminate: true,
      };
    },
  };
}

export { Type };
