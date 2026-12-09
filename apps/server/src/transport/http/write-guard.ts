import type { IncomingMessage } from "node:http";
import { ORPCError } from "@orpc/server";

function isLoopbackOrigin(rawOrigin: string): boolean {
  try {
    const origin = new URL(rawOrigin);
    return origin.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  } catch {
    return false;
  }
}

export function guardWrite(req: IncomingMessage): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method ?? "GET")) return;
  const deny = () => { throw new ORPCError("FORBIDDEN", {
    data: { error: { code: "Http:ForbiddenCrossSite", message: "拒绝跨站写入" } },
  }); };
  if (req.headers["sec-fetch-site"] === "cross-site") deny();
  if (req.headers.origin !== undefined) {
    if (!isLoopbackOrigin(req.headers.origin)) deny();
    const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    const upload = req.method === "POST" && req.url?.split("?")[0] === "/api/attachments" && !!req.headers["x-attachment-kind"];
    if (hasBody && !upload && !req.headers["content-type"]?.startsWith("application/json")) deny();
  }
}

export function guardLocalFilesystemRead(req: IncomingMessage): void {
  const path = req.url?.split("?")[0] ?? "";
  if (path !== "/api/filesystem/directories" && !/^\/api\/threads\/[^/]+\/(?:workspace-file(?:\/download)?|diff\/(?:summary|patch))\/?$/.test(path)) return;
  const deny = () => { throw new ORPCError("FORBIDDEN", {
    data: { error: { code: "Http:ForbiddenCrossSite", message: "拒绝跨站访问本地目录" } },
  }); };
  if (req.headers["sec-fetch-site"] === "cross-site") deny();
  if (req.headers.origin !== undefined && !isLoopbackOrigin(req.headers.origin)) deny();
}
