import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { basename, extname } from "node:path";
import { WORKSPACE_FILE_MAX_BYTES, type WorkspaceFileErrorResponse, type WorkspaceFileReadResponse } from "@workloom/contracts";
import { openWorkspaceFile } from "../../runtime/workspace-file-guard.ts";

const types: Record<string, string> = { ".html": "text/html", ".htm": "text/html", ".md": "text/markdown", ".markdown": "text/markdown", ".json": "application/json" };

export async function serveWorkspaceFile(req: IncomingMessage, res: ServerResponse, workspaceRoot: (id: string) => Promise<string | undefined>, desktop = false) {
  const reveal = desktop && req.method === "HEAD" && req.headers["x-workloom-reveal"] === "1";
  const match = (req.method === "GET" || reveal) && /^\/api\/threads\/([^/?]+)\/workspace-file(\/download)?$/.exec(req.url?.split("?")[0] ?? "");
  if (!match || reveal && match[2]) return false;
  const send = (status: number, body: WorkspaceFileReadResponse | WorkspaceFileErrorResponse) => {
    res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache" }).end(JSON.stringify(body));
    return true;
  };
  const missing = () => send(404, { code: "NOT_FOUND", message: "线程或文件不存在" });
  const tooLarge = () => send(413, { code: "TOO_LARGE", message: "文件超过 2 MiB" });
  try {
    const root = await workspaceRoot(decodeURIComponent(match[1]!));
    if (!root) return missing();
    const path = new URL(req.url!, "http://localhost").searchParams.get("path") ?? "";
    const file = await openWorkspaceFile(root, path);
    try {
      if (reveal) {
        res.writeHead(204, { "x-workloom-file": encodeURIComponent(file.canonicalPath), "Cache-Control": "no-store" }).end();
        return true;
      }
      if (match[2]) {
        if (file.info.size > 50 * 1024 * 1024) return send(413, { code: "TOO_LARGE", message: "文件超过 50 MiB" });
        const name = basename(file.path);
        const encoded = encodeURIComponent(name).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": file.info.size,
          "Content-Disposition": `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, "_")}"; filename*=UTF-8''${encoded}`,
          "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
        if (!file.info.size) res.end();
        else await pipeline(file.handle.createReadStream({ end: file.info.size - 1 }), res);
        return true;
      }
      if (file.info.size > WORKSPACE_FILE_MAX_BYTES) return tooLarge();
      const chunks: Buffer[] = [];
      let sizeBytes = 0;
      for await (const chunk of file.handle.createReadStream({ end: WORKSPACE_FILE_MAX_BYTES, autoClose: false })) {
        sizeBytes += chunk.length;
        if (sizeBytes > WORKSPACE_FILE_MAX_BYTES) return tooLarge();
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (data.subarray(0, 8192).includes(0)) return send(415, { code: "BINARY", message: "文件包含二进制内容" });
      return send(200, { path: file.path, content: data.toString("utf8"), sizeBytes, mimeType: types[extname(file.path).toLowerCase()] ?? "text/plain" });
    } finally { await file.handle.close(); }
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      if (["ENOENT", "ENOTDIR", "ENXIO", "NOT_FOUND"].includes(String(error.code))) return missing();
      if (["FORBIDDEN", "ELOOP"].includes(String(error.code))) return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
    }
    throw error;
  }
}
