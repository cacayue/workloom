import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";
import { orchestrationTools } from "../../mcp/orchestration-tools.ts";

export function mountExtension(mount: ProviderOrchestrationMcpMount) {
  return Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.tryPromise(() => mkdtemp(join(tmpdir(), "workloom-pi-"))),
      path => Effect.promise(() => rm(path, { recursive: true, force: true })),
    );
    const file = join(dir, "orchestration.mjs");
    const source = `
export default function register(pi) {
  const token = process.env.WORKLOOM_MCP_TOKEN;
  delete process.env.WORKLOOM_MCP_TOKEN;
  if (!token) throw new Error("Missing Workloom credential");
  for (const { name, description, inputSchema, ...metadata } of ${JSON.stringify(orchestrationTools.filter(tool => mount.tools.includes(tool.name)))}) {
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
`;
    yield* Effect.tryPromise(() => writeFile(file, source, { mode: 0o400 }));
    return file;
  });
}
