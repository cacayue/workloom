import type { DirectoryBrowseEntry, DirectoryBrowseResult } from "@workloom/contracts";

export type { DirectoryBrowseEntry, DirectoryBrowseResult };

export type AddProjectRequest =
  | { readonly mode: "register"; readonly workspaceRoot: string; readonly name: string }
  | { readonly mode: "create"; readonly parentDir: string; readonly name: string; readonly initGit: boolean };

export interface SplitBrowsePath {
  readonly directoryPath: string;
  readonly filterQuery: string;
  readonly hasTrailingSeparator: boolean;
}

export function isPathLikeInput(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "~" || trimmed.startsWith("~/") || trimmed.startsWith("~\\") || trimmed.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(trimmed);
}

/**
 * Splits a raw user path into the directory to list on the host and the leaf filter query.
 * Splitting happens exclusively on the client so the host API only enumerates exact directories.
 */
export function splitBrowsePath(rawInput: string, separator: "/" | "\\" = "/"): SplitBrowsePath {
  const value = rawInput.trim();
  if (!value || value === "~") {
    return { directoryPath: "~", filterQuery: "", hasTrailingSeparator: true };
  }
  if (value === "~/" || value === "~\\") {
    return { directoryPath: "~", filterQuery: "", hasTrailingSeparator: true };
  }
  if (value === "/" || /^[a-zA-Z]:[\\/]$/.test(value)) {
    return { directoryPath: value, filterQuery: "", hasTrailingSeparator: true };
  }
  const endsWithSep = value.endsWith("/") || value.endsWith("\\");
  if (endsWithSep) {
    return {
      directoryPath: value.replace(/[\\/]+$/, "") || separator,
      filterQuery: "",
      hasTrailingSeparator: true,
    };
  }
  const lastSep = Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\"));
  if (lastSep < 0) {
    return { directoryPath: "~", filterQuery: value, hasTrailingSeparator: false };
  }
  const dirPart = lastSep === 0 ? value.slice(0, 1) : value.slice(0, lastSep);
  const leaf = value.slice(lastSep + 1);
  return {
    directoryPath: dirPart === "~" ? "~" : dirPart,
    filterQuery: leaf,
    hasTrailingSeparator: false,
  };
}

export function abbreviateHomePath(fullPath: string, homeDir: string, separator: "/" | "\\" = "/"): string {
  const cleanHome = homeDir.replace(/[\\/]+$/, "");
  if (!cleanHome) return fullPath;
  if (fullPath === cleanHome) return `~${separator}`;
  if (fullPath.startsWith(cleanHome + separator)) {
    return `~${separator}${fullPath.slice(cleanHome.length + 1)}`;
  }
  return fullPath;
}

export function ensureTrailingSeparator(path: string, separator: "/" | "\\" = "/"): string {
  if (!path) return `~${separator}`;
  return path.endsWith("/") || path.endsWith("\\") ? path : `${path}${separator}`;
}

export function joinChildPath(parentDir: string, leaf: string, separator: "/" | "\\" = "/"): string {
  const cleanParent = parentDir.replace(/[\\/]+$/, "");
  if (!cleanParent) return `${separator}${leaf}`;
  return `${cleanParent}${separator}${leaf}`;
}

export function pathBasename(path: string): string {
  return path.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).at(-1) ?? "";
}

function isRootDirectory(path: string): boolean {
  const trimmed = path.trim();
  return trimmed === "/" || /^[a-zA-Z]:[\\/]?$/.test(trimmed);
}

export function filterBrowseEntries(
  entries: readonly DirectoryBrowseEntry[],
  filterQuery: string,
): { readonly visibleEntries: readonly DirectoryBrowseEntry[]; readonly exactEntry: DirectoryBrowseEntry | null } {
  const showHidden = filterQuery.startsWith(".");
  const candidates = entries.filter(entry => showHidden || !entry.name.startsWith("."));
  if (!filterQuery) {
    return { visibleEntries: candidates, exactEntry: null };
  }
  const normalizedQuery = filterQuery.normalize("NFC").toLowerCase();
  const scored: { entry: DirectoryBrowseEntry; rank: number }[] = [];
  for (const entry of candidates) {
    const normalizedName = entry.name.normalize("NFC").toLowerCase();
    if (normalizedName === normalizedQuery) {
      scored.push({ entry, rank: 0 });
    } else if (normalizedName.startsWith(normalizedQuery)) {
      scored.push({ entry, rank: 1 });
    } else if (normalizedName.includes(normalizedQuery)) {
      scored.push({ entry, rank: 2 });
    }
  }
  scored.sort((a, b) => a.rank - b.rank || a.entry.name.localeCompare(b.entry.name, undefined, { numeric: true }));
  const visibleEntries = scored.map(item => item.entry);
  const exactEntry =
    visibleEntries.find(entry => entry.name === filterQuery) ??
    visibleEntries.find(entry => entry.name.normalize("NFC") === filterQuery.normalize("NFC")) ??
    null;
  return { visibleEntries, exactEntry };
}

export function getBrowseTabCompletion(
  visibleEntries: readonly DirectoryBrowseEntry[],
  filterQuery: string,
): { readonly name: string; readonly isComplete: boolean } | null {
  const lowerQuery = filterQuery.normalize("NFC").toLowerCase();
  const prefixEntries = visibleEntries.filter(entry =>
    entry.name.normalize("NFC").toLowerCase().startsWith(lowerQuery),
  );
  if (prefixEntries.length === 0) return null;
  if (prefixEntries.length === 1) {
    return { name: prefixEntries[0]!.name, isComplete: true };
  }
  // Compute longest common prefix using original entry names so we never write back normalized strings.
  const first = Array.from(prefixEntries[0]!.name);
  let len = first.length;
  for (const entry of prefixEntries.slice(1)) {
    const chars = Array.from(entry.name);
    let i = 0;
    while (i < len && i < chars.length && first[i]!.toLowerCase() === chars[i]!.toLowerCase()) {
      i += 1;
    }
    len = i;
    if (len === 0) return null;
  }
  const common = first.slice(0, len).join("");
  return common.length > filterQuery.length ? { name: common, isComplete: false } : null;
}

export function isValidFolderName(name: string): boolean {
  const trimmed = name.trim();
  return Boolean(
    trimmed &&
    !/[\\/\0]/.test(trimmed) &&
    trimmed !== "." &&
    trimmed !== ".." &&
    trimmed.toLowerCase() !== ".git",
  );
}

export type BrowseSubmitAction =
  | { readonly kind: "register"; readonly path: string }
  | { readonly kind: "create"; readonly parentDir: string; readonly name: string; readonly fullPath: string };

/**
 * Resolves the action for the current browse input:
 * - Trailing separator: register the listed ready directory (non-root).
 * - Exact entry match: register that exact child directory.
 * - Zero matching entries + valid new folder name inside a non-root ready directory: create & add.
 * - Fuzzy matches without exact match: null (never fall back to registering the parent directory).
 */
export function resolveBrowseAction(input: {
  readonly result: DirectoryBrowseResult | null;
  readonly isStale: boolean;
  readonly split: SplitBrowsePath;
  readonly visibleEntries: readonly DirectoryBrowseEntry[];
  readonly exactEntry: DirectoryBrowseEntry | null;
}): BrowseSubmitAction | null {
  const { result, isStale, split, visibleEntries, exactEntry } = input;
  if (!result || isStale || result.status !== "ready") return null;
  if (split.hasTrailingSeparator) {
    return isRootDirectory(result.currentPath) ? null : { kind: "register", path: result.currentPath };
  }
  if (exactEntry) {
    return isRootDirectory(exactEntry.fullPath) ? null : { kind: "register", path: exactEntry.fullPath };
  }
  if (visibleEntries.length === 0 && !isRootDirectory(result.currentPath) && isValidFolderName(split.filterQuery)) {
    const name = split.filterQuery.trim();
    return {
      kind: "create",
      parentDir: result.currentPath,
      name,
      fullPath: joinChildPath(result.currentPath, name, result.separator),
    };
  }
  return null;
}
