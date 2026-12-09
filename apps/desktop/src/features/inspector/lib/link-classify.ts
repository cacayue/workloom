import { defaultUrlTransform } from "react-markdown";

const drive = /^[a-z]:[\\/]/i;
const scheme = /^[a-z][a-z\d+.-]*:/i;
const location = /(?:#L|:)([1-9]\d*)$/;

export function rewriteMarkdownFileUri(href: string): string {
  if (/^file:\/\//i.test(href)) {
    try {
      const url = new URL(href);
      if (url.hostname || url.search) return "";
      return url.pathname.replace(/^\/(?=[a-z]:\/)/i, "") + url.hash;
    } catch { return ""; }
  }
  if (drive.test(href) || /^tel:/i.test(href) || location.test(href) && !scheme.test(href.replace(location, ""))) return href;
  return defaultUrlTransform(href);
}

export function classifyLinkTarget(rawHref: string) {
  const href = rewriteMarkdownFileUri(rawHref);
  if (/^https?:\/\//i.test(href)) return { kind: "http", url: href } as const;
  if (/^(mailto|tel):/i.test(href)) return { kind: "os-handler", url: href } as const;
  const match = location.exec(href);
  const path = href.replace(location, "").replaceAll("\\", "/");
  if (path && !path.startsWith("//") && !path.startsWith("#") && !path.startsWith("?") && (drive.test(path) || !scheme.test(path))) {
    try {
      return { kind: "file", path: decodeURIComponent(path), line: match ? Number(match[1]) : undefined } as const;
    } catch { /* Invalid URI encoding. */ }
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
