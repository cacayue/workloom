import type { IncomingMessage, ServerResponse } from "node:http";
import { openReadOnly, openWorkspaceFile } from "../../runtime/workspace-file-guard.ts";
import { readCheckpointFile } from "../../runtime/git-diff-summary.ts";
import { extname } from "node:path";
import { pipeline } from "node:stream/promises";
import { ORPCError } from "@orpc/server";
import { type AttachmentStore, rasterMime } from "../../runtime/attachment-store.ts";

function decoded(value: string) {
  try { return decodeURIComponent(value); } catch { throw new ORPCError("BAD_REQUEST"); }
}

export async function serveAttachment(req: IncomingMessage, res: ServerResponse, store: AttachmentStore,
  workspaceRoot: (id: string) => Promise<string | undefined>) {
  const [path] = (req.url ?? "").split("?");
  const upload = req.method === "POST" && path === "/api/attachments";
  const content = req.method === "GET" && /^\/api\/attachments\/([^/]+)\/content$/.exec(path!);
  const remove = req.method === "DELETE" && /^\/api\/attachments\/([^/]+)$/.exec(path!);
  const image = req.method === "GET" && /^\/api\/threads\/([^/]+)\/workspace-image$/.exec(path!);
  if (!upload && !content && !remove && !image) return false;
  try {
    await store.sweep();
    if (upload) {
      const origin = req.headers["x-attachment-source"];
      if (origin !== undefined && origin !== "pasted-text") throw new ORPCError("BAD_REQUEST");
      const ref = await store.upload(req.iterator({ destroyOnReturn: false }), String(req.headers["x-attachment-kind"] ?? ""),
        decoded(String(req.headers["x-attachment-name"] ?? "")), String(req.headers["content-type"] ?? "application/octet-stream").split(";")[0]!.toLowerCase(), origin);
      res.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify(ref));
    } else if (remove) {
      await store.remove(decoded(remove[1]!));
      res.writeHead(204).end();
    } else {
      let handle;
      let mime: string;
      if (image) {
        const imageThreadId = decoded(image[1]!);
        const bound = await workspaceRoot(imageThreadId);
        if (!bound) throw new ORPCError("NOT_FOUND");
        const query = new URL(req.url!, "http://localhost").searchParams;
        const rel = query.get("path");
        if (!rel || rel.includes("\0")) throw new ORPCError("BAD_REQUEST");
        const runId = query.get("runId") ?? undefined;
        const rawPhase = query.get("phase");
        const phase = rawPhase === "before" ? "before" : "after";
        if (runId !== undefined) {
          const snapshot = await readCheckpointFile(bound, imageThreadId, runId, rel, 10 * 1024 * 1024, phase);
          if (snapshot.kind === "forbidden") throw new ORPCError("FORBIDDEN");
          if (snapshot.kind === "too_large") throw new ORPCError("PAYLOAD_TOO_LARGE");
          if (snapshot.kind !== "ready") throw new ORPCError("NOT_FOUND");
          const ext = extname(snapshot.path).slice(1).toLowerCase();
          mime = ext === "svg" ? "image/svg+xml" : "image/" + (ext === "jpg" ? "jpeg" : ext);
          if (mime !== "image/svg+xml" && rasterMime(snapshot.data.subarray(0, 12)) !== mime) {
            throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
          }
          res.writeHead(200, { "Content-Type": mime, "Content-Length": snapshot.sizeBytes, "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
            "Cache-Control": "private, no-store" }).end(snapshot.data);
          return true;
        }
        const opened = await openWorkspaceFile(bound, rel, true);
        handle = opened.handle;
        const ext = extname(opened.path).slice(1).toLowerCase();
        mime = ext === "svg" ? "image/svg+xml" : "image/" + (ext === "jpg" ? "jpeg" : ext);
      } else if (content) {
        const found = store.content(decoded(content[1]!));
        handle = await openReadOnly(found.absPath); mime = found.mimeType;
      } else return false;
      try {
        const info = await handle.stat();
        if (!info.isFile()) throw new ORPCError("NOT_FOUND");
        if (image && mime !== "image/svg+xml") {
          const header = Buffer.alloc(12);
          const { bytesRead } = await handle.read(header, 0, header.length, 0);
          if (rasterMime(header.subarray(0, bytesRead)) !== mime) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
        }
        res.writeHead(200, { "Content-Type": mime, "Content-Length": info.size, "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
          "Cache-Control": image ? "private, no-cache" : "private, max-age=31536000, immutable" });
        await pipeline(handle.createReadStream({ start: 0 }), res);
      } finally { await handle.close(); }
    }
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw new ORPCError("NOT_FOUND");
    throw error;
  }
}
