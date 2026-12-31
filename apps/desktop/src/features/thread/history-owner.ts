import type { Attempt, ThreadProviderBinding, ThreadSnapshot } from "@workloom/contracts";

// The source link can be withheld without changing the child's execution defaults.
export function branchDefaults(snapshot: ThreadSnapshot) {
  if (snapshot.branchDefaults) return snapshot.branchDefaults;
  const origin = snapshot.systemMarkers?.find(({ marker }) => marker.markerKind === "branchOrigin")?.marker;
  return origin?.markerKind === "branchOrigin" ? origin : undefined;
}

// Native turn IDs can repeat after a session rebuild. Only legacy rows need inference.
export function historyOwner(attempts: readonly Attempt[]) {
  const byId = new Map(attempts.map(a => [a.id, a]));
  const byTurn = new Map<string, Attempt | null>();
  const key = (binding: ThreadProviderBinding, turn: string) =>
    JSON.stringify([binding.instanceId, binding.providerThreadId, turn]);
  for (const a of attempts) {
    if (a.native.kind === "unobserved") continue;
    const id = key(a, a.native.turnId);
    byTurn.set(id, byTurn.has(id) ? null : a);
  }
  return (binding: ThreadProviderBinding, item: { attemptId?: string; providerTurnId: string; source?: string }) => {
    if (item.source === "external") return undefined;
    if (!item.attemptId) return byTurn.get(key(binding, item.providerTurnId));
    const owner = byId.get(item.attemptId);
    return owner && owner.instanceId === binding.instanceId && owner.providerThreadId === binding.providerThreadId &&
      owner.native.kind !== "unobserved" && owner.native.turnId === item.providerTurnId ? owner : undefined;
  };
}
