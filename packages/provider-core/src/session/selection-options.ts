import type { ModelSelection } from "@workloom/contracts";

export function canonicalizeSelectionOptions(options: ModelSelection["options"]) {
  return (options ?? []).map(({ id, value }) => ({ id, value })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
