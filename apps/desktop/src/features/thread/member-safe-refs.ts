const PR_URL_RE =
  /^https?:\/\/[^/\s]+\/([^/\s]+\/[^/\s]+)\/(?:pull|merge_requests)\/(\d+)(?:[/?#].*)?$/i;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTERNAL_ID_RE =
  /^(?:run|attempt|del|delegation|thread|call|req|msg|turn|input|cmd|session|provider)[_-][a-z0-9_-]{3,}$/i;
const HEX_HASH_RE = /^[0-9a-f]{16,}$/i;
const SCHEME_RE = /^[a-z][a-z\d+.-]*:/i;
const DRIVE_RE = /^[a-z]:/i;
const OPAQUE_PLACEHOLDER_RE =
  /^(?:opaque|internal|unresolvable|unknown|未解析的内部引用|内部引用)$/i;

export interface SafeMemberRefItem {
  readonly key: string;
  readonly kind: "file" | "url";
  readonly label: string;
  readonly href?: string | undefined;
}

function normalizeSafeRelativePath(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.includes("\0") ||
    SCHEME_RE.test(trimmed) ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/")
  ) {
    return null;
  }
  const slashPath = trimmed.replaceAll("\\", "/");
  if (DRIVE_RE.test(slashPath)) return null;
  const segments = slashPath.split("/");
  const out: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === ".." || seg.toLowerCase() === ".git") return null;
    out.push(seg);
  }
  if (out.length === 0) return null;
  const normalized = out.join("/");
  if (
    UUID_RE.test(normalized) ||
    INTERNAL_ID_RE.test(normalized) ||
    HEX_HASH_RE.test(normalized) ||
    OPAQUE_PLACEHOLDER_RE.test(normalized)
  ) {
    return null;
  }
  const hasFileShape = normalized.includes("/") || /\.[a-z0-9]{1,10}$/i.test(normalized);
  return hasFileShape ? normalized : null;
}

function parseSafeHttpRef(raw: string): SafeMemberRefItem | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const prMatch = PR_URL_RE.exec(trimmed);
    if (prMatch) {
      return {
        key: `url:${parsed.origin}${parsed.pathname}`,
        kind: "url",
        label: `${prMatch[1]}#${prMatch[2]}`,
        href: parsed.toString(),
      };
    }
    const cleanPath = parsed.pathname === "/" ? "" : parsed.pathname;
    return {
      key: `url:${parsed.origin}${parsed.pathname}`,
      kind: "url",
      label: `${parsed.hostname}${cleanPath}`,
      href: parsed.toString(),
    };
  } catch {
    return null;
  }
}

function extractSafeRefCandidate(ref: unknown): string | null {
  if (typeof ref === "string") return ref.trim() || null;
  if (ref && typeof ref === "object" && !Array.isArray(ref)) {
    const record = ref as Record<string, unknown>;
    for (const key of ["path", "url", "ref", "title", "label"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return null;
}

/**
 * Filters raw `result.refs` strictly to safe, human-readable, deduplicated items.
 * Excludes UUIDs, bare internal IDs, hex hashes, placeholder labels, unsafe schemes,
 * traversal paths, and raw JSON from the reading flow while counting them for diagnostics.
 */
export function filterSafeMemberRefs({
  rawRefs,
  seenPaths,
  seenUrls,
}: {
  readonly rawRefs: readonly unknown[];
  readonly seenPaths?: ReadonlySet<string> | undefined;
  readonly seenUrls?: ReadonlySet<string> | undefined;
}): {
  readonly safeRefs: readonly SafeMemberRefItem[];
  readonly opaqueRefCount: number;
} {
  const knownPaths = new Set(seenPaths);
  const knownUrls = new Set(seenUrls);
  const safeRefs: SafeMemberRefItem[] = [];
  let opaqueRefCount = 0;

  for (const raw of rawRefs) {
    const candidate = extractSafeRefCandidate(raw);
    if (!candidate) {
      opaqueRefCount += 1;
      continue;
    }
    const httpRef = parseSafeHttpRef(candidate);
    if (httpRef) {
      if (!knownUrls.has(httpRef.key)) {
        knownUrls.add(httpRef.key);
        safeRefs.push(httpRef);
      }
      continue;
    }
    const safePath = normalizeSafeRelativePath(candidate);
    if (safePath) {
      if (!knownPaths.has(safePath)) {
        knownPaths.add(safePath);
        safeRefs.push({
          key: `file:${safePath}`,
          kind: "file",
          label: safePath,
        });
      }
      continue;
    }
    opaqueRefCount += 1;
  }

  return { safeRefs, opaqueRefCount };
}
