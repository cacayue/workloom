import type { IncomingMessage, ServerResponse } from "node:http";
import { open, realpath, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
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
      let file: string;
      let mime: string;
      let root: string | undefined;
      if (image) {
        const bound = await workspaceRoot(decoded(image[1]!));
        if (!bound) throw new ORPCError("NOT_FOUND");
        root = await realpath(bound);
        const rel = new URL(req.url!, "http://localhost").searchParams.get("path");
        if (!rel || isAbsolute(rel) || rel.includes("\0")) throw new ORPCError("BAD_REQUEST");
        file = await realpath(resolve(root, rel));
        const child = relative(root, file);
        if (!child || child === ".." || child.startsWith(".." + sep) || isAbsolute(child)) throw new ORPCError("FORBIDDEN");
        const ext = extname(file).slice(1).toLowerCase();
        mime = "image/" + (ext === "jpg" ? "jpeg" : ext);
      } else if (content) {
        const found = store.content(decoded(content[1]!));
        file = found.absPath; mime = found.mimeType;
      } else return false;
      const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (!info.isFile()) throw new ORPCError("NOT_FOUND");
        if (root) {
          if (process.platform === "linux" && await realpath(`/proc/self/fd/${handle.fd}`) !== file) throw new ORPCError("FORBIDDEN");
          if (await realpath(file) !== file) throw new ORPCError("FORBIDDEN");
          const current = await stat(file);
          if (current.ino !== info.ino || current.dev !== info.dev) throw new ORPCError("FORBIDDEN");
          const header = Buffer.alloc(12);
          const { bytesRead } = await handle.read(header, 0, header.length, 0);
          if (rasterMime(header.subarray(0, bytesRead)) !== mime) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
        }
        res.writeHead(200, { "Content-Type": mime, "Content-Length": info.size, "X-Content-Type-Options": "nosniff",
          "Cache-Control": root ? "private, no-cache" : "private, max-age=31536000, immutable" });
        await pipeline(handle.createReadStream({ start: 0 }), res);
      } finally { await handle.close(); }
    }
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw new ORPCError("NOT_FOUND");
    throw error;
  }
}
