import { Type } from "typebox";

import { failedEnvelope, validateResultEnvelope } from "../../../../../../tools/cli-subagent-contract/contract.mjs";
import { RESULT_TOOL_NAME, defineTaskResultTool } from "./pi-result-tool.mjs";

export { RESULT_TOOL_NAME, defineTaskResultTool, failedEnvelope, validateResultEnvelope };

// Re-export the shared tool factory with Pi-specific prompt guidance baked in.
export function createTaskResultTool(resultPath, onSubmit = () => {}, options = {}) {
  return defineTaskResultTool(resultPath, onSubmit, {
    promptGuidelines: [
      "Call submit_pi_agent_task_result exactly once as the final action.",
      "Use repository-relative POSIX paths for changedFiles and evidenceRefs.",
      "Report only commands that actually ran and their observed exit codes.",
    ],
    ...options,
  });
}

export function piFailureEnvelope(input) {
  return failedEnvelope({ adapter: "pi", role: "implementation", ...input });
}

export function validatePiResult(result) {
  return validateResultEnvelope(result, { adapter: "pi", role: "implementation" });
}
