import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { threadIndexStreamEventSchema, type Run, type ThreadSnapshotWithHistory, type ThreadSummary, type WorktreeSlotView } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { reconcilePromotedDrafts, useDraftStore } from "./draft-store";
import { projectsQuery, slotsQuery, threads } from "./api";

export interface ThreadContext {
  projectName: string;
  branch: string | null;
}

function resolveBranch(
  row: Pick<ThreadSummary, "projectId" | "worktreeId">,
  slotsByProject: ReadonlyMap<string, readonly WorktreeSlotView[] | undefined>,
  runs?: readonly Run[],
) {
  const firstContext = runs?.findLast(({ firstContext }) =>
    firstContext?.projectId === row.projectId && firstContext?.worktreeId === row.worktreeId)?.firstContext;
  const slot = row.projectId ? slotsByProject.get(row.projectId)?.find(slot => slot.id === row.worktreeId) : undefined;
  return slot?.git ? slot.git.branch : (firstContext?.checkout?.branch ?? null);
}

export function threadStatus(thread?: ThreadSummary) {
  if (!thread) return { tone: "muted", key: "unknown" } as const;
  if (thread.activeRun) {
    return thread.activeRun.status === "running"
      ? { tone: "sage", key: "running" } as const
      : { tone: "sage", key: "queued" } as const;
  }
  return { tone: "muted", key: thread.settledAt !== null ? "settled" : "idle" } as const;
}

function mergeThreads(rows: readonly ThreadSummary[]) {
  const sorted = [...rows].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id));
  const unique = new Map<string, ThreadSummary>();
  for (const row of sorted) if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()];
}

export function useThreadIndex(onPromoted: (draftId: string, thread: ThreadSummary) => void) {
  const { t } = useTranslation("workbench");
  const [listedThreads, setThreads] = useState<readonly ThreadSummary[]>();
  const [error, setError] = useState<Error | null>(null);
  const [snapshots, setSnapshots] = useState<Record<string, Pick<ThreadSnapshotWithHistory, "runs">>>({});
  const pendingLifecycle = useRef(new Set<string>());
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lifecycleError, setLifecycleError] = useState<{ action: "settle" | "unsettle"; error: unknown } | null>(null);
  const projectList = useQuery(projectsQuery());
  const projects = projectList.data ?? [];
  const recordThread = useCallback((thread: ThreadSummary) => {
    setThreads(rows => mergeThreads([thread, ...(rows ?? []).filter(row => row.id !== thread.id)]));
  }, []);

  useEffect(() => {
    const source = new EventSource("/api/threads/stream");
    let active = true;
    source.onerror = () => { if (active) setError(new Error("Thread index disconnected")); };
    const receive = (frame: MessageEvent<string>) => {
      if (!active) return;
      const event = threadIndexStreamEventSchema.parse(JSON.parse(frame.data));
      if (event.type === "threads.snapshot") { setThreads(mergeThreads(event.threads)); setError(null); }
      if (event.type === "thread.upserted") recordThread(event.thread);
    };
    source.addEventListener("threads.snapshot", receive);
    source.addEventListener("thread.upserted", receive);
    return () => { active = false; source.close(); };
  }, [recordThread]);

  const recordPromotion = useCallback((draftId: string, thread: ThreadSummary) => {
    recordThread(thread);
    onPromoted(draftId, thread);
  }, [onPromoted, recordThread]);

  const drafts = useDraftStore(state => state.drafts);
  const reclaimKeys = listedThreads
    ? Object.values(drafts)
      .filter(draft => draft.pending && draft.phase === "editing" && listedThreads.some(row => row.id === draft.reservedThreadId))
      .map(draft => `${draft.id}:${draft.pending!.commandId}`)
      .sort()
      .join(",")
    : "";
  const lastImmediateReclaim = useRef("");
  useEffect(() => {
    if (!listedThreads || !reclaimKeys) return;
    if (lastImmediateReclaim.current !== reclaimKeys) {
      lastImmediateReclaim.current = reclaimKeys;
      reconcilePromotedDrafts(listedThreads, recordPromotion);
      return;
    }
    const timer = setTimeout(() => reconcilePromotedDrafts(listedThreads, recordPromotion), 3000);
    return () => clearTimeout(timer);
  }, [listedThreads, reclaimKeys, recordPromotion]);

  async function changeLifecycle(id: string, action: "settle" | "unsettle") {
    const pending = pendingLifecycle.current;
    if (pending.has(id)) return;
    pending.add(id);
    setSettlingIds(new Set(pending));
    setLifecycleError(null);
    try {
      const updated = await threads[action](id);
      recordThread(updated);
      return updated;
    } catch (error) {
      setLifecycleError({ action, error });
    } finally {
      pending.delete(id);
      setSettlingIds(new Set(pending));
    }
  }

  const recordSnapshot = useCallback((snapshot: ThreadSnapshotWithHistory) => {
    const { thread, runs } = snapshot;
    setSnapshots(current => ({ ...current, [thread.id]: { runs } }));
  }, []);

  const rows = listedThreads ?? [];
  const projectsById = new Map(projects.map(project => [project.id, project]));
  const projectIds = [...new Set(rows.flatMap(row => row.projectId && row.worktreeId ? [row.projectId] : []))];
  const slotReads = useQueries({ queries: projectIds.map(slotsQuery) });
  const byProject = new Map(projectIds.map((id, i) => [id, slotReads[i]?.data]));
  const contexts: Record<string, ThreadContext> = {};
  for (const row of rows) {
    const branch = resolveBranch(row, byProject, snapshots[row.id]?.runs);
    contexts[row.id] = { branch, projectName: row.projectId ? projectsById.get(row.projectId)?.name ?? t("projectMissing") : t("noProject") };
  }
  return {
    rows,
    byId: new Map(rows.map(row => [row.id, row])),
    contexts,
    projectList, projectsById,
    recordPromotion,
    recordSnapshot,
    recordThread,
    settle: (id: string) => changeLifecycle(id, "settle"),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleError,
    loading: !listedThreads && !error,
    error,
  };
}
