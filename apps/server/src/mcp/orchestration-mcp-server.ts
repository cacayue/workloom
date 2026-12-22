import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { DelegationScopeError } from "../runtime/policy-resolver.ts";
import { ToolError, type createOrchestrationHandler } from "./orchestration-handlers.ts";
import type { McpSessionRegistry } from "./mcp-session-registry.ts";
import { boardTools, orchestrationTools, rootTools } from "./orchestration-tools.ts";

const rpcSchema = z.object({
  jsonrpc: z.literal("2.0"),
  method: z.string(),
  id: z.union([z.string(), z.number()]).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

export function createMcpServer(sessions: McpSessionRegistry, call: ReturnType<typeof createOrchestrationHandler>) {
  return async (req: IncomingMessage, res: ServerResponse, excludeQuery?: () => void) => {
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? ""))
      return res.writeHead(403).end();
    if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
    const token = /^Bearer ([\w-]+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token || !sessions.lookup(token)) return res.writeHead(401).end();
    let id: string | number | null = null;
    function send(value: object) {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id, ...value }));
    }
    const error = (code: number, message: string) => send({ error: { code, message } });
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    if (!sessions.lookup(token)) return res.writeHead(401).end();
    let raw: unknown;
    try { raw = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { return error(-32700, "Parse error"); }
    const parsedRpc = rpcSchema.safeParse(raw);
    if (!parsedRpc.success) return error(-32600, "Invalid Request");
    const { method, params } = parsedRpc.data;
    if (parsedRpc.data.id === undefined) return res.writeHead(202).end();
    id = parsedRpc.data.id;
    if (method === "initialize") {
      const requested = params?.protocolVersion;
      const protocolVersion = requested === "2025-03-26" || !requested ? "2025-03-26" : "2025-06-18";
      return send({ result: { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "workloom", version: "1" } } });
    }
    if (method === "tools/list") {
      const scope = sessions.lookup(token)?.scope;
      const tools = scope === "parent" ? orchestrationTools : scope === "root" ? rootTools : boardTools;
      return send({ result: { tools } });
    }
    if (method !== "tools/call") return error(-32601, "Method not found");
    if (typeof params?.name !== "string") return error(-32602, "Invalid params");
    const runDetails = params.name === "agent_query_run_details";
    if (runDetails) excludeQuery?.();
    try {
      const value = await call(token, params.name, params.arguments ?? {}, id);
      send({ result: {
        content: [{ type: "text", text: JSON.stringify(value) }],
        ...(runDetails && { structuredContent: value }),
      } });
    } catch (cause) {
      if (cause instanceof z.ZodError) return error(-32602, "Invalid params");
      const code = cause instanceof ToolError ? cause.code : cause instanceof DelegationScopeError ? cause.code : undefined;
      if (!code) return error(-32603, "Internal error");
      const primary = cause instanceof ToolError
        ? {
          code,
          ...(cause.field !== undefined && { field: cause.field }),
          ...(cause.diagnostics === undefined && cause.hint !== undefined && { hint: cause.hint }),
        }
        : { code };
      const content: { type: "text"; text: string }[] = [{ type: "text", text: JSON.stringify(primary) }];
      if (cause instanceof ToolError && cause.diagnostics !== undefined) {
        const detail = {
          code,
          ...(cause.hint !== undefined && { hint: cause.hint }),
          diagnostics: cause.diagnostics,
        };
        content.push({ type: "text", text: JSON.stringify(detail, null, 2) });
      }
      send({ result: { isError: true, content } });
    }
  };
}
