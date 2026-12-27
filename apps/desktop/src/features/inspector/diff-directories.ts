import type { DiffFileStat } from "@/lib/diff-tree";
import { locationHints } from "@/lib/location-hints";

export function diffDirectories(files: readonly DiffFileStat[]) {
  return locationHints(files.map(({ path }) => {
    const parents = path.split("/");
    return { id: path, name: parents.pop()!, parents };
  }), true);
}
