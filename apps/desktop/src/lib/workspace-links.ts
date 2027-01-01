const drive = /^[a-z]:[\\/]/i;
const scheme = /^[a-z][a-z\d+.-]*:/i;
const location = /:([1-9]\d*)(?::[1-9]\d*|-[1-9]\d*)?$/;
const fragment = /^(?:L([1-9]\d*)(?:C[1-9]\d*|-L?[1-9]\d*)?|(?:line=)?([1-9]\d*))$/i;

export function rewriteMarkdownFileUri(href: string): string {
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(href)) return href;
  let raw = href.split(/[?#]/, 1)[0] ?? "";
  if (/^file:\/\//i.test(raw)) {
    if (!/^file:\/\/(?:localhost)?\//i.test(raw)) return "";
    raw = raw.replace(/^file:\/\/(?:localhost)?/i, "").replace(/^\/(?=[a-z]:\/)/i, "");
  } else raw = raw.replace(/^sandbox:(?=\/)/i, "");
  const bare = raw.replace(location, "");
  if (!bare || bare.startsWith("//") || (scheme.test(bare) && !drive.test(bare))) return "";
  const hash = href.indexOf("#");
  return raw + (hash < 0 ? "" : href.slice(hash));
}

function decode(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function classifyLinkTarget(rawHref: string) {
  const href = rewriteMarkdownFileUri(rawHref);
  if (/^https?:\/\//i.test(href)) return { kind: "http", url: href } as const;
  if (/^(mailto|tel):/i.test(href)) return { kind: "os-handler", url: href } as const;
  const [raw = "", anchor = ""] = href.split("#");
  const hash = fragment.exec(decode(anchor));
  const decoded = decode(raw).replaceAll("\\", "/");
  const suffix = location.exec(decoded);
  const path = decoded.replace(location, "");
  const line = hash?.[1] ?? hash?.[2] ?? suffix?.[1];
  if (path && !path.includes("\0") && !path.startsWith("//") && (!scheme.test(path) || drive.test(path))) {
    return { kind: "file", path, line: line ? Number(line) : undefined } as const;
  }
  return { kind: "unsupported" } as const;
}

export function resolveRelativeFilePath(basePath: string, relativeHref: string): string {
  if (drive.test(relativeHref) || relativeHref.startsWith("/")) return relativeHref;
  const parts = basePath.replaceAll("\\", "/").split("/");
  parts.pop();
  for (const part of relativeHref.split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.length && parts.at(-1) !== "..") {
      if (parts.at(-1) && !/^[a-z]:$/i.test(parts.at(-1)!)) parts.pop();
    } else parts.push("..");
  }
  return parts.join("/");
}

export type InspectorFileFormat = "html" | "markdown" | "code" | "image" | "download";

export function inferInspectorFileFormat(path: string): InspectorFileFormat {
  const clean = path.toLowerCase();
  if (clean.endsWith(".html") || clean.endsWith(".htm")) return "html";
  if (clean.endsWith(".md") || clean.endsWith(".markdown")) return "markdown";
  if (/\.(?:png|jpe?g|gif|webp|svg)$/.test(clean)) return "image";
  if (/\.(?:zip|tar|gz|tgz|7z|rar|pdf|docx|xlsx|pptx)$/.test(clean)) return "download";
  return "code";
}

// Only an attachment response starts a native download. An error document loads
// in the sandbox instead, without navigating the workspace or buffering the file.
export function downloadWorkspaceFile(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.sandbox.add("allow-downloads");
    frame.src = url;
    // Attachments (including cancelled saves) do not fire a document load.
    const cleanup = window.setTimeout(() => {
      frame.remove();
      resolve();
    }, 60_000);
    frame.onload = () => {
      window.clearTimeout(cleanup);
      frame.remove();
      reject(new Error("Workspace download unavailable"));
    };
    document.body.append(frame);
  });
}

export function workspaceAssetUrl(threadId: string, path: string, route: "workspace-image" | "workspace-file/download") {
  return `/api/threads/${encodeURIComponent(threadId)}/${route}?${new URLSearchParams({ path })}`;
}
