

import { failedEnvelope, validateResultEnvelope } from "./result-contract.mts";
import { RESULT_TOOL_NAME, defineTaskResultTool } from "./pi-result-tool.mts";

export { RESULT_TOOL_NAME, defineTaskResultTool, failedEnvelope, validateResultEnvelope };

// Re-export the shared tool factory with Pi-specific prompt guidance baked in.
export function createTaskResultTool(resultPath: string, onSubmit: Parameters<typeof defineTaskResultTool>[1] = () => {}, options: Parameters<typeof defineTaskResultTool>[2] = {}) {
  return defineTaskResultTool(resultPath, onSubmit, {
    promptGuidelines: [
      "Call submit_pi_agent_task_result exactly once as the final action.",
      "Use repository-relative POSIX paths for changedFiles and evidenceRefs.",
      "Report only commands that actually ran and their observed exit codes.",
    ],
    ...options,
  });
}

export function piFailureEnvelope(input: Omit<Parameters<typeof failedEnvelope>[0], "adapter" | "role">) {
  return failedEnvelope({ adapter: "pi", role: "implementation", ...input });
}

export function validatePiResult(result: unknown) {
  return validateResultEnvelope(result, { adapter: "pi", role: "implementation" });
}
