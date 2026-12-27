interface Location {
  id: string;
  name: string;
  parents: readonly string[];
}

// Use only the short, distinguishing part of a location. Repeating a shared
// suffix (e.g. src/components) would bury the useful parent in a narrow row.
export function locationHints(locations: readonly Location[], showOmission = false) {
  const groups = new Map<string, Location[]>();
  for (const item of locations) {
    const group = groups.get(item.name) ?? [];
    group.push(item);
    groups.set(item.name, group);
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    let common = 0;
    while (group.every(({ parents }) => parents.length > common && parents.at(-common - 1) === group[0]!.parents.at(-common - 1))) common++;
    const dirs = group.map(({ parents }) => [".", ...parents].slice(0, parents.length + 1 - common));
    for (const [index, item] of group.entries()) {
      const dir = dirs[index]!;
      let depth = 1;
      while (depth < dir.length && dirs.some(other =>
        other !== dir && other.slice(-depth).join("/") === dir.slice(-depth).join("/"))) depth++;
      const label = dir.slice(-depth).join("/");
      labels.set(item.id, common && showOmission ? `${label}/…` : label === "." ? "./" : label);
    }
  }
  return labels;
}
