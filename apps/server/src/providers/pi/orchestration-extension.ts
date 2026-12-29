import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";
import { mountedDefinitions } from "../../mcp/mcp-session-registry.ts";
import { Effect } from "effect";
import { writeExtension } from "./extensions.ts";

export type ResolveTools = typeof mountedDefinitions;

export function mountExtension(mount: ProviderOrchestrationMcpMount, definitions = mountedDefinitions(mount)) {
  if (!definitions) return Effect.fail(new Error("Pi 协作挂载已失效"));
  return writeExtension("orchestration", `
export default function register(pi) {
  const token = process.env.WORKLOOM_MCP_TOKEN;
  delete process.env.WORKLOOM_MCP_TOKEN;
  if (!token) throw new Error("Missing Workloom credential");
  for (const { name, description, inputSchema, ...metadata } of ${JSON.stringify(definitions)}) {
    pi.registerTool({
      name, label: name, description, parameters: inputSchema, ...metadata,
      async execute(id, args, signal) {
        const response = await fetch(${JSON.stringify(mount.endpointUrl)}, {
          method: "POST", signal, redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
        });
        if (!response.ok) throw new Error("Workloom HTTP " + response.status);
        const { result, error } = await response.json();
        if (error) throw new Error(error.message);
        if (result.isError) throw new Error(result.content[0].text);
        return { content: result.content, details: result.structuredContent ?? {} };
      },
    });
  }
  pi.on("session_start", (_, ctx) => ctx.ui.notify("workloom:mcp:v1"));
}
`);
}
