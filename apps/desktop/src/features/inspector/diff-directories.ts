import type { DiffFileStat } from "@/lib/diff-tree";

// Only repeated names need a directory. Keep enough ancestors to tell them apart,
// including the project root when one path is a suffix of another.
export function diffDirectories(files: readonly DiffFileStat[]) {
  const groups = new Map<string, string[][]>();
  for (const { path } of files) {
    const parts = path.split("/");
    const name = parts.pop()!;
    const group = groups.get(name) ?? [];
    group.push(parts);
    groups.set(name, group);
  }

  const labels = new Map<string, string>();
  for (const [name, group] of groups) {
    if (group.length === 1) continue;
    // Repeating e.g. "src/components" would bury the distinguishing parent.
    let common = 0;
    while (group.every(parts => parts.length > common && parts.at(-common - 1) === group[0]!.at(-common - 1))) common++;
    const dirs = group.map(parts => [".", ...parts].slice(0, parts.length + 1 - common));
    for (const [index, parts] of group.entries()) {
      const dir = dirs[index]!;
      let depth = 1;
      while (depth < dir.length && dirs.some(other =>
        other !== dir && other.slice(-depth).join("/") === dir.slice(-depth).join("/"))) depth++;
      const label = dir.slice(-depth).join("/");
      labels.set([...parts, name].join("/"), common ? `${label}/…` : label === "." ? "./" : label);
    }
  }
  return labels;
}
