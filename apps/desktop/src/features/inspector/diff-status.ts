import type { DiffFileStatus } from "@/lib/diff-tree";
export const STATUS_BADGE: Record<DiffFileStatus, { readonly letter: string; readonly tone: "sage" | "amber" | "danger" | "blue" | "neutral" }> = {
  added: { letter: "A", tone: "sage" },
  untracked: { letter: "U", tone: "sage" },
  modified: { letter: "M", tone: "amber" },
  deleted: { letter: "D", tone: "danger" },
  renamed: { letter: "R", tone: "blue" },
};

