import type { IncomingMessage } from "node:http";
import { ORPCError } from "@orpc/server";

export function guardWrite(req: IncomingMessage): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method ?? "GET")) return;
  const deny = () => { throw new ORPCError("FORBIDDEN", {
    data: { error: { code: "Http:ForbiddenCrossSite", message: "拒绝跨站写入" } },
  }); };
  if (req.headers["sec-fetch-site"] === "cross-site") deny();
  if (req.headers.origin !== undefined) {
    let origin: URL;
    try { origin = new URL(req.headers.origin); } catch { return deny(); }
    if (origin.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) deny();
    const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    const upload = req.method === "POST" && req.url?.split("?")[0] === "/api/attachments" && !!req.headers["x-attachment-kind"];
    if (hasBody && !upload && !req.headers["content-type"]?.startsWith("application/json")) deny();
  }
}
