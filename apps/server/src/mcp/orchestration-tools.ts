const string = { type: "string" };
const object = (properties: object, required: string[] = []) => ({ type: "object", properties, required });
const target = object({
  instanceId: string, model: string,
  options: { type: "array", items: object({ id: string, value: { type: ["string", "boolean"] } }, ["id", "value"]) },
}, ["instanceId", "model"]);

export const orchestrationTools = [
  { name: "agent_spawn", inputSchema: object({
    target, prompt: string, refs: { type: "array", items: string }, requestKey: string,
  }, ["target", "prompt"]) },
  { name: "agent_ps", inputSchema: object({ includeTerminal: { type: "boolean" } }) },
  { name: "agent_read_result", inputSchema: object({ handle: string, boundRunId: string }, ["handle"]) },
  { name: "agent_follow_up", inputSchema: object({
    childThreadId: string, commandId: string, prompt: string, deliveryMode: string,
  }, ["childThreadId", "commandId", "prompt"]) },
  { name: "agent_read_thread", inputSchema: object({
    threadId: string, offset: { type: "integer" }, limit: { type: "integer" },
  }, ["threadId"]) },
  { name: "agent_kill", inputSchema: object({ handle: string, reason: string }, ["handle"]) },
] as const;

function check(schema: unknown) {
  if (!schema || typeof schema !== "object" || !("type" in schema)) throw new Error("Invalid MCP schema");
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (!types.length || types.some(t => !["object", "string", "boolean", "array", "integer"].includes(t)))
    throw new Error("Invalid MCP type");
  if (Object.keys(schema).some(k => !["type", "properties", "items", "required"].includes(k)))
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
    if (tool.inputSchema.type !== "object" || Buffer.byteLength(JSON.stringify(tool), "utf8") >= 500)
      throw new Error("Invalid MCP tool or size: " + tool.name);
    check(tool.inputSchema);
  }
}
assertOrchestrationToolSchemas();
