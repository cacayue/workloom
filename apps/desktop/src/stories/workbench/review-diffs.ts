import type { DiffFileStat } from "@workloom/contracts";

const turns: Record<string, DiffFileStat[]> = {
  "run-1": [{ path: "rules/refund.md", status: "added", additions: 1, deletions: 0 }],
  "run-2": [
    { path: "rules/refund.md", status: "modified", additions: 1, deletions: 1 },
    { path: "src/balance.ts", oldPath: "src/refund.ts", status: "renamed", additions: 1, deletions: 1 },
    { path: "src/legacy.ts", status: "deleted", additions: 0, deletions: 1 },
    { path: "docs/receipt.png", status: "added", isBinary: true },
    { path: "docs/history.md", status: "added", additions: 900, deletions: 0 },
  ],
};

export function reviewDiff(search: string, patch: boolean, run2?: "empty" | "partial") {
  const query = new URLSearchParams(search);
  const runId = query.get("runId") ?? "";
  const files = runId === "run-2" && run2
    ? run2 === "empty" ? [] : turns["run-2"]?.filter(file => file.path === "src/balance.ts")
    : turns[runId];
  if (!files || query.get("scope") !== "turn") return patch ? { path: query.get("path"), skipReason: "not_found" } : { kind: "unavailable" };
  if (!patch) return { kind: "ready", summary: { source: "checkpoint", runId, files,
    total: { fileCount: files.length, truncated: false,
      additions: files.reduce((n, f) => n + (f.additions ?? 0), 0),
      deletions: files.reduce((n, f) => n + (f.deletions ?? 0), 0) } } };
  const path = query.get("path");
  const file = files.find(item => item.path === path);
  if (!file || file.isBinary) return { path, skipReason: file ? "binary" : "not_found" };
  const truncated = path === "docs/history.md";
  const lines = truncated ? "@@ -0,0 +1,900 @@\n+退款记录 1" : runId === "run-1" ? "@@ -0,0 +1 @@\n+按实付金额计算" :
    file.status === "deleted" ? "@@ -1 +0,0 @@\n-export const legacy = true;" :
    file.status === "renamed" ? "@@ -1 +1 @@\n-return paid;\n+return paid - refunded;" :
    "@@ -1 +1 @@\n-按实付金额计算\n+按剩余可退金额计算";
  return { path, status: file.status, truncated, patch: `--- a/${file.oldPath ?? path}\n+++ b/${path}\n${lines}\n` };
}
