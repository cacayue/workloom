import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { basename, extname } from "node:path";
import { WORKSPACE_FILE_MAX_BYTES, type WorkspaceFileErrorResponse, type WorkspaceFileReadResponse } from "@workloom/contracts";
import { hasGitMetadata, openWorkspaceFile } from "../../runtime/workspace-file-guard.ts";
import { readCheckpointFile } from "../../runtime/git-diff-summary.ts";
import { isLoopbackOrigin } from "./write-guard.ts";

const types: Record<string, string> = { ".html": "text/html", ".htm": "text/html", ".md": "text/markdown", ".markdown": "text/markdown", ".json": "application/json" };

const PREVIEW_MEDIA_MAX_BYTES = 10 * 1024 * 1024;
const PREVIEW_TOKEN_TTL_MS = 4 * 60 * 60 * 1000;
const PREVIEW_TOKEN_MAX_ENTRIES = 256;

const PREVIEW_ASSET_TYPES: Readonly<Record<string, { readonly mime: string; readonly maxBytes: number }>> = {
  ".html": { mime: "text/html; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".htm": { mime: "text/html; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".js": { mime: "text/javascript; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".mjs": { mime: "text/javascript; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".cjs": { mime: "text/javascript; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".css": { mime: "text/css; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".json": { mime: "application/json; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".txt": { mime: "text/plain; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".csv": { mime: "text/csv; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".xml": { mime: "application/xml; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".map": { mime: "application/json; charset=utf-8", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".svg": { mime: "image/svg+xml", maxBytes: WORKSPACE_FILE_MAX_BYTES },
  ".png": { mime: "image/png", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".jpg": { mime: "image/jpeg", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".jpeg": { mime: "image/jpeg", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".gif": { mime: "image/gif", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".webp": { mime: "image/webp", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".ico": { mime: "image/x-icon", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".avif": { mime: "image/avif", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".woff": { mime: "font/woff", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".woff2": { mime: "font/woff2", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".ttf": { mime: "font/ttf", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".otf": { mime: "font/otf", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".mp3": { mime: "audio/mpeg", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".wav": { mime: "audio/wav", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".ogg": { mime: "audio/ogg", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".mp4": { mime: "video/mp4", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
  ".webm": { mime: "video/webm", maxBytes: PREVIEW_MEDIA_MAX_BYTES },
};

interface PreviewTokenEntry {
  readonly token: string;
  readonly threadId: string;
  readonly root: string;
  expiresAt: number;
}

export class WorkspacePreviewRegistry {
  private readonly byToken = new Map<string, PreviewTokenEntry>();
  private readonly byScope = new Map<string, string>();

  private readonly pending = new Set<{ threadId: string; revoked: boolean }>();

  track(threadId: string) {
    const read = { threadId, revoked: false };
    this.pending.add(read);
    return { revoked: () => read.revoked, release: () => this.pending.delete(read) };
  }

  invalidate(ids: readonly string[]) {
    const affected = new Set(ids);
    for (const read of this.pending) if (affected.has(read.threadId)) read.revoked = true;
    for (const entry of this.byToken.values()) if (affected.has(entry.threadId)) this.revoke(entry.token);
  }

  issue(threadId: string, root: string): string {
    const now = Date.now();
    this.prune(now);
    const scopeKey = `${threadId}\0${root}`;
    const existingToken = this.byScope.get(scopeKey);
    if (existingToken) {
      const existing = this.byToken.get(existingToken);
      if (existing && existing.expiresAt > now) {
        existing.expiresAt = now + PREVIEW_TOKEN_TTL_MS;
        this.byToken.delete(existingToken);
        this.byToken.set(existingToken, existing);
        return existingToken;
      }
      this.byScope.delete(scopeKey);
      if (existing) this.byToken.delete(existingToken);
    }
    if (this.byToken.size >= PREVIEW_TOKEN_MAX_ENTRIES) {
      const oldest = this.byToken.values().next().value;
      if (oldest) this.revoke(oldest.token);
    }
    const token = randomBytes(32).toString("base64url");
    this.byToken.set(token, { token, threadId, root, expiresAt: now + PREVIEW_TOKEN_TTL_MS });
    this.byScope.set(scopeKey, token);
    return token;
  }

  resolve(token: string): { readonly threadId: string; readonly root: string } | undefined {
    const entry = this.byToken.get(token);
    if (!entry) return undefined;
    const now = Date.now();
    if (entry.expiresAt <= now) {
      this.revoke(token);
      return undefined;
    }
    entry.expiresAt = now + PREVIEW_TOKEN_TTL_MS;
    this.byToken.delete(token);
    this.byToken.set(token, entry);
    return { threadId: entry.threadId, root: entry.root };
  }

  revoke(token: string): void {
    const entry = this.byToken.get(token);
    if (!entry) return;
    this.byToken.delete(token);
    const scopeKey = `${entry.threadId}\0${entry.root}`;
    if (this.byScope.get(scopeKey) === token) this.byScope.delete(scopeKey);
  }

  revokeThread(threadId: string): void {
    for (const entry of [...this.byToken.values()]) {
      if (entry.threadId === threadId) this.revoke(entry.token);
    }
  }

  private prune(now: number): void {
    for (const entry of this.byToken.values()) {
      if (entry.expiresAt <= now) this.revoke(entry.token);
    }
  }
}

function encodePreviewPath(relativePath: string): string {
  return relativePath.replaceAll("\\", "/").split("/").map(encodeURIComponent).join("/");
}

function decodePreviewPath(encoded: string): string | null {
  if (!encoded) return null;
  const segments = encoded.split("/");
  const decoded: string[] = [];
  for (const raw of segments) {
    if (!raw) return null;
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (!segment || segment === "." || segment === ".." || segment.includes("\0") || segment.includes("/") || segment.includes("\\")) {
      return null;
    }
    if (hasGitMetadata(segment)) return null;
    decoded.push(segment);
  }
  return decoded.join("/");
}

function buildPreviewDocumentCsp(token: string, desktop: boolean): string {
  const prefix = `/api/workspace-preview/${token}/`;
  const sources = [
    `http://127.0.0.1:*${prefix}`,
    `http://localhost:*${prefix}`,
    ...(desktop ? [`workloom://app${prefix}`] : []),
  ].join(" ");
  return [
    "sandbox allow-scripts",
    "default-src 'none'",
    `script-src 'unsafe-inline' ${sources}`,
    `style-src 'unsafe-inline' ${sources}`,
    `img-src data: blob: ${sources}`,
    `font-src data: ${sources}`,
    `media-src data: blob: ${sources}`,
    `connect-src ${sources}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
}

// Only frame navigations need a human-readable document. API and asset reads keep their JSON errors.
export function sendPreviewFrameError(req: IncomingMessage, res: ServerResponse, status: number) {
  if (req.headers["sec-fetch-dest"] !== "iframe" || !req.url?.startsWith("/api/workspace-preview/")) return false;
  const zh = req.headers["accept-language"]?.toLowerCase().startsWith("zh");
  const title = zh ? "无法加载预览" : "Preview unavailable";
  const detail = zh ? "请关闭后重新打开，或检查文件是否仍可访问。"
    : "Close and reopen the preview, or check that the file is still accessible.";
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  }).end(`<!doctype html><html lang="${zh ? "zh-Hans" : "en"}"><title>${title}</title><body><h2>${title}</h2><p>${detail}</p></body></html>`);
  return true;
}

export async function serveWorkspacePreview(
  req: IncomingMessage,
  res: ServerResponse,
  previews: WorkspacePreviewRegistry,
  workspaceRoot: (id: string, root: string) => Promise<string | undefined>,
  desktop = false,
) {
  const pathname = req.url?.split("?")[0] ?? "";
  const match = req.method === "GET" && /^\/api\/workspace-preview\/([A-Za-z0-9_-]{32,})\/(.+)$/.exec(pathname);
  if (!match) return false;
  const send = (status: number, body: WorkspaceFileErrorResponse) => {
    if (sendPreviewFrameError(req, res, status)) return true;
    res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" }).end(JSON.stringify(body));
    return true;
  };
  const rawOrigin = req.headers.origin;
  const allowedOrigin = rawOrigin === undefined || rawOrigin === "null" || isLoopbackOrigin(rawOrigin) || (desktop && rawOrigin === "workloom://app");
  if (!allowedOrigin) return send(403, { code: "OUT_OF_SCOPE", message: "拒绝跨站访问工作区预览" });

  const token = match[1]!;
  const entry = previews.resolve(token);
  if (!entry) return send(404, { code: "NOT_FOUND", message: "预览会话已失效" });
  const currentRoot = await workspaceRoot(entry.threadId, entry.root).catch(error => {
    previews.revoke(token);
    throw error;
  });
  if (!currentRoot || currentRoot !== entry.root) {
    previews.revoke(token);
    return send(404, { code: "NOT_FOUND", message: "线程工作区已变更" });
  }
  const relPath = decodePreviewPath(match[2]!);
  if (!relPath) return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
  const ext = extname(relPath).toLowerCase();
  const asset = PREVIEW_ASSET_TYPES[ext];
  if (!asset) return send(403, { code: "OUT_OF_SCOPE", message: "预览不支持此文件类型" });

  try {
    const file = await openWorkspaceFile(currentRoot, relPath);
    try {
      if (!previews.resolve(token)) return send(404, { code: "NOT_FOUND", message: "预览会话已失效" });
      if (file.info.size > asset.maxBytes) return send(413, { code: "TOO_LARGE", message: "预览资源超过大小上限" });
      const headers: Record<string, string | number> = {
        "Content-Type": asset.mime,
        "Content-Length": file.info.size,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      };
      if (rawOrigin === "null") {
        headers["Access-Control-Allow-Origin"] = "null";
        headers["Vary"] = "Origin";
      }
      if (ext === ".html" || ext === ".htm") {
        headers["Content-Security-Policy"] = buildPreviewDocumentCsp(token, desktop);
      } else if (ext === ".svg") {
        headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
      }
      res.writeHead(200, headers);
      if (!file.info.size) res.end();
      else await pipeline(file.handle.createReadStream({ end: file.info.size - 1 }), res);
      return true;
    } finally {
      await file.handle.close();
    }
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      if (["ENOENT", "ENOTDIR", "ENXIO", "NOT_FOUND"].includes(String(error.code))) return send(404, { code: "NOT_FOUND", message: "线程或文件不存在" });
      if (["FORBIDDEN", "ELOOP"].includes(String(error.code))) return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
    }
    throw error;
  }
}

export async function serveWorkspaceFile(
  req: IncomingMessage,
  res: ServerResponse,
  workspaceRoot: (id: string) => Promise<string | undefined>,
  desktop = false,
  previews?: WorkspacePreviewRegistry,
) {
  const reveal = desktop && req.method === "HEAD" && req.headers["x-workloom-reveal"] === "1";
  const match = (req.method === "GET" || reveal) && /^\/api\/threads\/([^/?]+)\/workspace-file(\/download)?$/.exec(req.url?.split("?")[0] ?? "");
  if (!match || reveal && match[2]) return false;
  const send = (status: number, body: WorkspaceFileReadResponse | WorkspaceFileErrorResponse) => {
    res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache" }).end(JSON.stringify(body));
    return true;
  };
  const missing = () => send(404, { code: "NOT_FOUND", message: "线程或文件不存在" });
  const tooLarge = () => send(413, { code: "TOO_LARGE", message: "文件超过 2 MiB" });
  let read: ReturnType<WorkspacePreviewRegistry["track"]> | undefined;
  try {
    const threadId = decodeURIComponent(match[1]!);
    read = previews?.track(threadId);
    const root = await workspaceRoot(threadId);
    if (!root) return missing();
    const parsedUrl = new URL(req.url!, "http://localhost");
    const path = parsedUrl.searchParams.get("path") ?? "";
    const runId = parsedUrl.searchParams.get("runId") ?? undefined;
    if (hasGitMetadata(path)) return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
    if (runId !== undefined) {
      if (reveal) return send(403, { code: "OUT_OF_SCOPE", message: "历史快照不支持在本地目录定位" });
      const download = Boolean(match[2]);
      const limit = download ? 50 * 1024 * 1024 : WORKSPACE_FILE_MAX_BYTES;
      const snapshot = await readCheckpointFile(root, threadId, runId, path, limit, "after");
      if (read?.revoked()) return missing();
      if (snapshot.kind === "forbidden") return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
      if (snapshot.kind === "too_large") return send(413, { code: "TOO_LARGE", message: download ? "文件超过 50 MiB" : "文件超过 2 MiB" });
      if (snapshot.kind !== "ready") return missing();
      if (download) {
        const name = basename(snapshot.path);
        const encoded = encodeURIComponent(name).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": snapshot.sizeBytes,
          "Content-Disposition": `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, "_")}"; filename*=UTF-8''${encoded}`,
          "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" }).end(snapshot.data);
        return true;
      }
      if (snapshot.data.subarray(0, 8192).includes(0)) return send(415, { code: "BINARY", message: "文件包含二进制内容" });
      const mimeType = types[extname(snapshot.path).toLowerCase()] ?? "text/plain";
      // Never issue an interactive previewUrl for historical snapshots so HTML reports remain strictly static.
      return send(200, { path: snapshot.path, content: snapshot.data.toString("utf8"), sizeBytes: snapshot.sizeBytes, mimeType, snapshotRunId: runId });
    }
    const file = await openWorkspaceFile(root, path);
    try {
      if (read?.revoked()) return missing();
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
      if (read?.revoked()) return missing();
      const data = Buffer.concat(chunks);
      if (data.subarray(0, 8192).includes(0)) return send(415, { code: "BINARY", message: "文件包含二进制内容" });
      const mimeType = types[extname(file.path).toLowerCase()] ?? "text/plain";
      const previewUrl = mimeType === "text/html" && previews
        ? `/api/workspace-preview/${previews.issue(threadId, root)}/${encodePreviewPath(file.path)}?v=${Math.trunc(file.info.mtimeMs)}-${file.info.size}`
        : undefined;
      return send(200, { path: file.path, content: data.toString("utf8"), sizeBytes, mimeType, ...(previewUrl && { previewUrl }) });
    } finally { await file.handle.close(); }
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      if (["ENOENT", "ENOTDIR", "ENXIO", "NOT_FOUND"].includes(String(error.code))) return missing();
      if (["FORBIDDEN", "ELOOP"].includes(String(error.code))) return send(403, { code: "OUT_OF_SCOPE", message: "路径超出工作区范围" });
    }
    throw error;
  } finally { read?.release(); }
}
