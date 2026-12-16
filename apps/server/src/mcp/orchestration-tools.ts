import { RUNTIME_MODES } from "@workloom/contracts";

const string = { type: "string" };
const object = (properties: object, required: string[] = []) => ({ type: "object", properties, required });
const target = object({
  instanceId: string, model: string,
  options: { type: "array", items: object({ id: string, value: { type: ["string", "boolean"] } }, ["id", "value"]) },
}, ["instanceId", "model"]);

const position = object({ threadId: string, inputId: string }, ["threadId", "inputId"]);
export const boardTools = [
  { name: "board_read", description: "Read {} for input IDs and directory, blockId for one body or after for changes. Replace blocks.", inputSchema: object({
    blockId: string, after: { type: "integer" },
  }) },
  { name: "board_write", description: "Save goal changes, vetoes, key findings or handoffs. Edit with blockId + baseRevision.", inputSchema: object({
    requestKey: string, blockId: string, baseRevision: { type: "integer" }, title: string, markdown: string,
    kind: { type: "string", enum: ["proposal", "decision", "counterexample", "question", "note"] },
    visibility: { type: "string", enum: ["parent", "members", "shared"] },
    memberThreadIds: { type: "array", items: string },
    sources: { type: "array", items: position }, checkedThrough: { type: "array", items: position },
    supersedes: object({ blockId: string, revision: { type: "integer" } }, ["blockId", "revision"]),
  }, ["requestKey", "title", "markdown", "kind"]) },
] as const;

export const orchestrationTools = [
  { name: "agent_targets", description: "List instances. instanceId pages models; add model for options. Use nextOffset as offset.", inputSchema: object({
    instanceId: string, model: string, offset: { type: "integer" },
  }) },
  { name: "agent_spawn", description: "Spawn; shared, inherits mode. Example: {\"prompt\":\"...\",\"presetId\":\"p\"}", inputSchema: object({
    presetId: string,
    target, prompt: string, refs: { type: "array", items: string }, requestKey: string,
    role: string, title: string,
    isolation: { type: "string", enum: ["shared", "worktree"] },
    runtimeMode: { type: "string", enum: RUNTIME_MODES },
    interactionMode: { type: "string", enum: ["default", "plan"] },
  }, ["prompt"]) },
  { name: "agent_ps", description: "List child tasks. Match the original spawn requestKey in this parent, including finished tasks.", inputSchema: object({
    requestKey: string, handle: string, delegationId: string, boundRunId: string, includeTerminal: { type: "boolean" },
  }) },
  { name: "agent_read_result", description: "Read with handle from spawn, e.g. {\"handle\":\"d1\"}, not delegationId.", inputSchema: object({ handle: string, boundRunId: string }, ["handle"]) },
  { name: "agent_follow_up", description: "Queue or steer a message to a child.", inputSchema: object({
    childThreadId: string, commandId: string, prompt: string, deliveryMode: string, expectedRunId: string,
  }, ["childThreadId", "commandId", "prompt"]) },
  { name: "agent_read_thread", description: "Self/direct child: omit view for runs, rounds for ledger, input + inputId for original messages.", inputSchema: object({
    threadId: string, offset: { type: "integer" }, limit: { type: "integer" },
    view: { type: "string", enum: ["rounds", "input"] }, inputId: string, beforeInputId: string,
  }, ["threadId"]) },
  { name: "agent_answer", description: "Answer non-secret child questions from agent_ps. Approvals require a human.", inputSchema: object({
    handle: string, boundRunId: string, attemptId: string, requestId: string,
    answers: { type: "array", items: object({ id: string, values: { type: "array", items: string } }, ["id", "values"]) },
  }, ["handle", "boundRunId", "attemptId", "requestId", "answers"]) },
  { name: "agent_kill", description: "Cancel a child task.", inputSchema: object({ handle: string, reason: string }, ["handle"]) },
  { name: "agent_presets", description: "Read-only presets and crews: omit view for catalog, crew + crewId, or preset + presetId.", inputSchema: object({
    view: { type: "string", enum: ["catalog", "crew", "preset"] }, crewId: string, presetId: string,
  }) },
  ...boardTools,
] as const;

function check(schema: unknown) {
  if (!schema || typeof schema !== "object" || !("type" in schema)) throw new Error("Invalid MCP schema");
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (!types.length || types.some(t => !["object", "string", "boolean", "array", "integer"].includes(t)))
    throw new Error("Invalid MCP type");
  if (Object.keys(schema).some(k => !["type", "properties", "items", "required", "enum"].includes(k)))
    throw new Error("Unknown MCP keyword");
  if (types.includes("array")) check("items" in schema && schema.items);
  if (types.includes("object")) {
    const props = "properties" in schema && schema.properties;
    if (!props || typeof props !== "object" || !("required" in schema) || !Array.isArray(schema.required)
      || schema.required.some(key => !Object.hasOwn(props, key))) throw new Error("Invalid MCP object");
    Object.values(props).forEach(check);
  }
}

export function assertOrchestrationToolSchemas() {
  for (const tool of orchestrationTools) {
    if (tool.inputSchema.type !== "object") throw new Error("Invalid MCP input schema: " + tool.name);
    check(tool.inputSchema);
  }
}
assertOrchestrationToolSchemas();
