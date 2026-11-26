import { rename, writeFile } from "node:fs/promises";
import { defineTool, type ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";

const statuses = ["COMPLETED", "PARTIAL_DONE", "BLOCKED", "NEEDS_INPUT", "FAILED_CLOSED"] as const;
const nextActions = ["VERIFY", "CONTINUE", "ASK_USER", "STOP"] as const;
const purposes = ["implementation", "verification"] as const;

const taskResultSchema = Type.Object({
  status: Type.Union(statuses.map((value) => Type.Literal(value))),
  summary: Type.String(),
  changedFiles: Type.Array(Type.String()),
  commands: Type.Array(Type.Object({
    command: Type.String(),
    exitCode: Type.Integer(),
    purpose: Type.Union(purposes.map((value) => Type.Literal(value))),
  })),
  evidenceRefs: Type.Array(Type.String()),
  nextAction: Type.Union(nextActions.map((value) => Type.Literal(value))),
  nextPrompt: Type.Optional(Type.String()),
});

type TaskResult = {
  status: (typeof statuses)[number];
  summary: string;
  changedFiles: string[];
  commands: Array<{ command: string; exitCode: number; purpose: (typeof purposes)[number] }>;
  evidenceRefs: string[];
  nextAction: (typeof nextActions)[number];
  nextPrompt?: string;
};

let submitted = false;

const taskResultTool = defineTool({
  name: "submit_pi_agent_task_result",
  label: "Submit Pi Agent Task Result",
  description: "Submit the single machine-readable result after executing the assigned coding task.",
  promptSnippet: "Submit exactly one task result after the task work is complete",
  promptGuidelines: [
    "Use submit_pi_agent_task_result exactly once as the final action.",
    "List only repository-relative changedFiles and evidenceRefs that you actually inspected or created.",
    "Report commands with their observed exit codes; do not infer success from an unrun command.",
  ],
  parameters: taskResultSchema,

  async execute(_toolCallId, params) {
    if (submitted) {
      throw new Error("submit_pi_agent_task_result may be called only once");
    }

    const resultPath = process.env.PI_AGENT_TASK_RESULT_PATH;
    if (!resultPath) {
      throw new Error("PI_AGENT_TASK_RESULT_PATH is required");
    }

    submitted = true;
    const temporaryPath = `${resultPath}.${process.pid}.tmp`;
    await writeFile(temporaryPath, `${JSON.stringify(params, null, 2)}\n`, "utf8");
    await rename(temporaryPath, resultPath);

    return {
      content: [{ type: "text", text: "Task result saved." }],
      details: params as TaskResult,
      terminate: true,
    };
  },
});

export default function registerTaskResultExtension(pi: ExtensionAPI): void {
  pi.registerTool(taskResultTool);
}
