import { DELEGATION_RESULT_DISPOSITIONS, RUNTIME_MODES, runDetailsPageSchema, runDetailsQuerySchema } from "@workloom/contracts";

const string = { type: "string" };
const object = (properties: object, required: string[] = []) => ({ type: "object", properties, required });
const target = object({
  instanceId: string, model: string,
  options: { type: "array", items: object({ id: string, value: { type: ["string", "boolean"] } }, ["id", "value"]) },
}, ["instanceId", "model"]);

const position = object({ threadId: string, inputId: string }, ["threadId", "inputId"]);
const readThreadTool = {
  name: "agent_read_thread",
  description: "Read authorized thread history: omit view for runs, rounds for ledger, or input + inputId.",
  inputSchema: object({
    threadId: string, offset: { type: "integer" }, limit: { type: "integer" },
    view: { type: "string", enum: ["rounds", "input"] }, inputId: string, beforeInputId: string,
  }, ["threadId"]),
} as const;

const runDetailsTool = {
  name: "agent_query_run_details",
  description: "Read authorized send, waits and result history. Page by cursor; limit 1–500 (default 100).",
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: object({
    by: { type: "string", enum: runDetailsQuerySchema.shape.by.options },
    id: string, cursor: string, limit: { type: "integer" },
  }, ["by", "id"]),
  outputSchema: runDetailsPageSchema.toJSONSchema(),
} as const;

export const diagnosticTools = [
  { name: "diagnostics_status", description: "Check current thread diagnostic coverage, not live service health.", inputSchema: object({}) },
  { name: "diagnostics_list_incidents", description: "List current thread connection failures. Page by cursor.",
    inputSchema: object({ cursor: string, limit: { type: "integer" } }) },
  { name: "diagnostics_inspect_incident", description: "Read one current thread incident by id, up to 50 events per page.",
    inputSchema: object({ id: string, offset: { type: "integer" } }, ["id"]) },
] as const;

const sharedBoardTools = [
  { name: "job_start", description: "Run a full-access background command in this thread. preview: http://127.0.0.1:port/path",
    inputSchema: object({ name: string, command: string, args: { type: "array", items: string }, requestKey: string, preview: string }, ["name", "command", "args", "requestKey"]) },
  { name: "job_list", description: "List this thread's background tasks.", inputSchema: object({}) },
  ...["job_logs", "job_stop", "job_restart"].map(name => ({
    name, description: name + " by task id in this thread.", inputSchema: object({ id: string }, ["id"]),
  })),
  { name: "preview_publish", description: "Save a built static directory with index.html. Optional route begins with ? or #.",
    inputSchema: object({ name: string, directory: string, route: string }, ["name", "directory"]) },
  { name: "preview_list", description: "List this thread's saved static previews.", inputSchema: object({}) },
  { name: "board_read", description: "Read {} for input IDs and directory, blockId for one body or after for changes. Replace blocks.", inputSchema: object({
    blockId: string, after: { type: "integer" },
  }) },
  { name: "board_write", description: "Save goal changes, vetoes, key findings or handoffs. Edit with blockId + baseRevision.", inputSchema: object({
    requestKey: string, blockId: string, baseRevision: { type: "integer" }, title: string, markdown: string,
    nextAction: object({ label: string, scope: string }, ["label", "scope"]),
    kind: { type: "string", enum: ["proposal", "counterexample", "question", "note"] },
    visibility: { type: "string", enum: ["parent", "members", "shared"] },
    memberThreadIds: { type: "array", items: string },
    sources: { type: "array", items: position },
  }, ["requestKey", "title", "markdown", "kind"]) },
] as const;

export const boardTools = [
  ...sharedBoardTools,
  readThreadTool,
  runDetailsTool,
] as const;

export const rootTools = [
  ...sharedBoardTools,
  readThreadTool,
  runDetailsTool,
] as const;

export const orchestrationTools = [
  { name: "agent_targets", description: "List instances. instanceId pages models; add model for options. Use nextOffset as offset.", inputSchema: object({
    instanceId: string, model: string, offset: { type: "integer" },
  }) },
  { name: "agent_spawn", description: "Spawn child; shared writes wait on parent turn. Use isolation:'worktree' for parallel writes.", inputSchema: object({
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
  { name: "agent_follow_up", description: "Queue or steer a child follow-up; pass selection within existing permissions.", inputSchema: object({
    childThreadId: string, commandId: string, prompt: string,
    deliveryMode: { type: "string", enum: ["queue", "steer"] },
    expectedRunId: string,
    selection: target,
  }, ["childThreadId", "commandId", "prompt"]) },
  readThreadTool,
  { name: "agent_answer", description: "Answer non-secret child questions from agent_ps. Approvals require a human.", inputSchema: object({
    handle: string, boundRunId: string, attemptId: string, requestId: string,
    answers: { type: "array", items: object({ id: string, values: { type: "array", items: string } }, ["id", "values"]) },
  }, ["handle", "boundRunId", "attemptId", "requestId", "answers"]) },
  { name: "agent_kill", description: "Cancel a child task.", inputSchema: object({ handle: string, reason: string }, ["handle"]) },
  { name: "agent_interrupt", description: "Interrupt one active child Run by handle and expectedRunId without cancelling the member.", inputSchema: object({
    handle: string, expectedRunId: string, requestKey: string, reason: string,
  }, ["handle", "expectedRunId"]) },
  { name: "agent_record_disposition", description: "Record adopted, rejected or pending_review disposition for a child result with an optional note.", inputSchema: object({
    handle: string,
    disposition: { type: "string", enum: [...DELEGATION_RESULT_DISPOSITIONS] },
    note: string,
  }, ["handle", "disposition"]) },
  { name: "agent_presets", description: "Read-only presets and crews: omit view for catalog, crew + crewId, or preset + presetId.", inputSchema: object({
    view: { type: "string", enum: ["catalog", "crew", "preset"] }, crewId: string, presetId: string,
  }) },
  ...sharedBoardTools,
  runDetailsTool,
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
  for (const tool of [...orchestrationTools, ...rootTools, ...boardTools, ...diagnosticTools]) {
    if (tool.inputSchema.type !== "object") throw new Error("Invalid MCP input schema: " + tool.name);
    check(tool.inputSchema);
  }
}
assertOrchestrationToolSchemas();
