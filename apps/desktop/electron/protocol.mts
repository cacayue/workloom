import { app, net, protocol } from "electron";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Connection } from "./host.mts";

export const origin = "workloom://app";

export function trustedPage(raw: string) {
  const url = URL.parse(raw);
  return url?.protocol === "workloom:" && url.host === "app" && !url.username && !url.password && url.pathname === "/";
}

async function forward(request: Request, url: URL, current: () => Connection | undefined,
  initial: Promise<void>) {
  const from = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const previewAsset = request.method === "GET" && /^\/api\/workspace-preview\/[A-Za-z0-9_-]{32,}\//.test(url.pathname);
  if (!previewAsset && ((from !== null && from !== origin) || (site && site !== "same-origin"))) return new Response(null, { status: 403 });
  if (previewAsset && from !== null && from !== "null" && from !== origin) return new Response(null, { status: 403 });
  // The local renderer can start before the verified Host. Only reads may wait for it.
  if (!current() && (request.method === "GET" || request.method === "HEAD")) await initial;
  const host = current();
  if (!host || host.signal.aborted) return new Response(null, { status: 503 });
  const headers = new Headers({ authorization: host.authorization });
  for (const name of ["accept", "content-type", "x-workloom-local", "x-attachment-name", "x-attachment-kind", "x-attachment-source"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // Chromium omits Fetch Metadata on custom schemes; frame navigations request HTML.
  if (previewAsset && request.headers.get("accept")?.startsWith("text/html")) {
    headers.set("sec-fetch-dest", "iframe");
    headers.set("accept-language", app.getLocale());
  }
  if (previewAsset && from === "null") headers.set("origin", "null");
  const init: RequestInit & { duplex: "half" } = {
    method: request.method, headers, body: request.body, duplex: "half", redirect: "error",
    signal: AbortSignal.any([request.signal, host.signal]),
  };
  const response = await fetch(host.url + url.pathname + url.search, init);
  const outgoing = new Headers(response.headers);
  for (const name of ["transfer-encoding", "connection", "keep-alive", "set-cookie", "location", "x-workloom-file"]) outgoing.delete(name);
  return new Response(response.body, { status: response.status, headers: outgoing });
}

export function serve(directory: string, current: () => Connection | undefined, initial: Promise<void>) {
  const html = readFileSync(join(directory, "index.html"), "utf8");
  protocol.handle("workloom", request => {
    const url = new URL(request.url);
    if (url.host !== "app" || url.username || url.password) return new Response(null, { status: 403 });
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") return forward(request, url, current, initial);
    if (request.method !== "GET") return new Response(null, { status: 405 });
    if (/^\/assets\/[\w.-]+$/.test(url.pathname) || url.pathname === "/favicon.svg") {
      return net.fetch(pathToFileURL(join(directory, url.pathname)).href);
    }
    const nonce = randomBytes(18).toString("base64");
    return new Response(html.replace("<script>", '<script nonce="' + nonce + '">'), { headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'self'; script-src 'self' 'nonce-" + nonce + "' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    } });
  });
}
