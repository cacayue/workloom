type DiffSource = "checkpoint" | "git-working" | "tool-report";
export type DiffFileStatus = "added" | "modified" | "deleted" | "renamed" | "untracked";
export type DiffScope = "turn" | "working" | "branch";
export type DiffViewMode = "unified" | "split";

export interface DiffFileStat {
  readonly path: string;
  readonly oldPath?: string | undefined;
  readonly status: DiffFileStatus;
  readonly additions?: number | undefined;
  readonly deletions?: number | undefined;
  readonly isBinary?: boolean | undefined;
}

export interface RunDiffSummary {
  readonly source: DiffSource;
  readonly runId?: string | undefined;
  readonly files: readonly DiffFileStat[];
  readonly total: {
    readonly fileCount: number;
    readonly additions?: number | undefined;
    readonly deletions?: number | undefined;
    readonly truncated: boolean;
  };
}

export interface DiffPatchPayload {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly patch?: string | undefined;
  readonly truncated?: boolean | undefined;
  readonly skipReason?: "binary" | "too_large" | "not_found" | "not_git" | undefined;
  readonly errorMessage?: string | undefined;
}

export type DiffTreeNode =
  | {
      readonly kind: "directory";
      readonly id: string;
      readonly label: string;
      readonly fileCount: number;
      readonly additions?: number | undefined;
      readonly deletions?: number | undefined;
      readonly children: readonly DiffTreeNode[];
    }
  | {
      readonly kind: "file";
      readonly id: string;
      readonly label: string;
      readonly file: DiffFileStat;
    };

interface MutableDir {
  name: string;
  path: string;
  dirs: Map<string, MutableDir>;
  files: DiffFileStat[];
}

function normalizePath(raw: string): string {
  return raw.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
}

function addOptional(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined && b === undefined) return undefined;
  return (a ?? 0) + (b ?? 0);
}

function finalizeDir(dir: MutableDir): Extract<DiffTreeNode, { kind: "directory" }> {
  let current = dir;
  let label = dir.name;
  while (current.files.length === 0 && current.dirs.size === 1) {
    const next = [...current.dirs.values()][0]!;
    label = `${label}/${next.name}`;
    current = next;
  }

  const childDirs = [...current.dirs.values()]
    .map(finalizeDir)
    .sort((a, b) => a.label.localeCompare(b.label));
  const childFiles: Extract<DiffTreeNode, { kind: "file" }>[] = [...current.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(file => ({
      kind: "file",
      id: file.path,
      label: file.path.split("/").at(-1) ?? file.path,
      file,
    }));

  const children: DiffTreeNode[] = [...childDirs, ...childFiles];
  let fileCount = 0;
  let additions: number | undefined;
  let deletions: number | undefined;

  for (const child of children) {
    if (child.kind === "directory") {
      fileCount += child.fileCount;
      additions = addOptional(additions, child.additions);
      deletions = addOptional(deletions, child.deletions);
    } else {
      fileCount += 1;
      additions = addOptional(additions, child.file.additions);
      deletions = addOptional(deletions, child.file.deletions);
    }
  }

  return {
    kind: "directory",
    id: current.path,
    label,
    fileCount,
    additions,
    deletions,
    children,
  };
}

export function buildTurnDiffTree(files: readonly DiffFileStat[]): readonly DiffTreeNode[] {
  const deduped = new Map<string, DiffFileStat>();
  for (const file of files) {
    const clean = normalizePath(file.path);
    if (!clean) continue;
    deduped.set(clean, { ...file, path: clean });
  }

  const root: MutableDir = { name: "", path: "", dirs: new Map(), files: [] };

  for (const file of deduped.values()) {
    const parts = file.path.split("/");
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i]!;
      let next = cursor.dirs.get(seg);
      if (!next) {
        next = {
          name: seg,
          path: cursor.path ? `${cursor.path}/${seg}` : seg,
          dirs: new Map(),
          files: [],
        };
        cursor.dirs.set(seg, next);
      }
      cursor = next;
    }
    cursor.files.push(file);
  }

  const topDirs = [...root.dirs.values()]
    .map(finalizeDir)
    .sort((a, b) => a.label.localeCompare(b.label));
  const topFiles: Extract<DiffTreeNode, { kind: "file" }>[] = [...root.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(file => ({
      kind: "file",
      id: file.path,
      label: file.path.split("/").at(-1) ?? file.path,
      file,
    }));

  return [...topDirs, ...topFiles];
}

export function formatCompactCount(value: number): string {
  if (value >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(value);
}

export interface UnifiedDiffLine {
  readonly kind: "hunk" | "context" | "add" | "del";
  readonly oldLine?: number | undefined;
  readonly newLine?: number | undefined;
  readonly text: string;
}

export interface SplitDiffRow {
  readonly kind: "hunk" | "pair";
  readonly hunkText?: string | undefined;
  readonly left?: { readonly line?: number | undefined; readonly kind: "context" | "del"; readonly text: string } | undefined;
  readonly right?: { readonly line?: number | undefined; readonly kind: "context" | "add"; readonly text: string } | undefined;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/;

export function parseUnifiedDiff(patch: string): readonly UnifiedDiffLine[] {
  const result: UnifiedDiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const rawLine of patch.split("\n")) {
    const match = HUNK_HEADER_RE.exec(rawLine);
    if (match) {
      oldLine = Number(match[1]);
      newLine = Number(match[2]);
      inHunk = true;
      result.push({ kind: "hunk", text: rawLine });
      continue;
    }
    if (!inHunk) continue;
    if (rawLine.startsWith("\\ No newline")) continue;
    if (rawLine.startsWith("+")) {
      result.push({ kind: "add", newLine: newLine++, text: rawLine.slice(1) });
    } else if (rawLine.startsWith("-")) {
      result.push({ kind: "del", oldLine: oldLine++, text: rawLine.slice(1) });
    } else if (rawLine.startsWith(" ")) {
      result.push({ kind: "context", oldLine: oldLine++, newLine: newLine++, text: rawLine.slice(1) });
    }
  }
  return result;
}

export function toSplitDiffRows(lines: readonly UnifiedDiffLine[]): readonly SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === "hunk") {
      rows.push({ kind: "hunk", hunkText: line.text });
      i += 1;
      continue;
    }
    if (line.kind === "context") {
      rows.push({
        kind: "pair",
        left: { line: line.oldLine, kind: "context", text: line.text },
        right: { line: line.newLine, kind: "context", text: line.text },
      });
      i += 1;
      continue;
    }
    const dels: UnifiedDiffLine[] = [];
    const adds: UnifiedDiffLine[] = [];
    while (i < lines.length && lines[i]!.kind === "del") {
      dels.push(lines[i]!);
      i += 1;
    }
    while (i < lines.length && lines[i]!.kind === "add") {
      adds.push(lines[i]!);
      i += 1;
    }
    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k++) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        kind: "pair",
        left: d ? { line: d.oldLine, kind: "del", text: d.text } : undefined,
        right: a ? { line: a.newLine, kind: "add", text: a.text } : undefined,
      });
    }
  }
  return rows;
}
