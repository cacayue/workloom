import { formatElapsedClock } from "./reply-batch1-scenarios";
import type { Batch3Member } from "./reply-batch3-fixtures";

export type Batch3Tab =
  | {
      readonly id: `member:${string}`;
      readonly kind: "member";
      readonly title: string;
      readonly subtitle: string;
      readonly childThreadId: string;
      readonly runId: string;
    }
  | {
      readonly id: `file:${string}`;
      readonly kind: "file";
      readonly title: string;
      readonly path: string;
      readonly sourceThreadId: string;
      readonly sourceLabel: string;
      readonly originRunId?: string | undefined;
    }
  | {
      readonly id: `diff:turn:${string}`;
      readonly kind: "diff";
      readonly title: string;
      readonly runId: string;
      readonly label: string;
    };

export function memberTabId(childThreadId: string): `member:${string}` {
  return `member:${childThreadId}`;
}

/** Matches apps/desktop/src/stores/right-panel-store.ts:79 tab identity rule. */
export function scopedFileTabId(
  sourceThreadId: string,
  path: string,
  isParentRoot: boolean,
  originRunId?: string,
): `file:${string}` {
  if (!isParentRoot) {
    return `file:member:${JSON.stringify([sourceThreadId, path])}`;
  }
  if (originRunId) {
    return `file:turn:${JSON.stringify([originRunId, path])}`;
  }
  return `file:${path}`;
}

/** Matches apps/desktop/src/stores/right-panel-store.ts:62 diff tab identity rule. */
export function turnDiffTabId(runId: string): `diff:turn:${string}` {
  return `diff:turn:${runId}`;
}

export function upsertTab(
  tabs: readonly Batch3Tab[],
  next: Batch3Tab,
): readonly Batch3Tab[] {
  const existing = tabs.findIndex((t) => t.id === next.id);
  if (existing >= 0) {
    return tabs.map((t, i) => (i === existing ? next : t));
  }
  return [...tabs, next];
}

export function makeMemberTab(member: Batch3Member): Batch3Tab {
  return {
    id: memberTabId(member.childThreadId),
    kind: "member",
    title: `${member.title} · ${member.roleBadge}`,
    subtitle: member.roleBadge,
    childThreadId: member.childThreadId,
    runId: member.runId,
  };
}

export function formatElapsedCompact(totalSeconds: number): string {
  return formatElapsedClock(totalSeconds);
}
