import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_THREAD_TITLE, type Project, type Run, type ThreadSnapshotWithHistory, type ThreadSummary, type WorktreeSlotView } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { reconcilePromotedDrafts } from "./draft-store";
import { projectsQuery, slotsQuery, threads } from "./api";

export interface ThreadContext {
  projectName: string;
  branch: string | null;
}

export function threadTitle(thread?: ThreadSummary) {
  return thread?.title ?? DEFAULT_THREAD_TITLE;
}

export function resolveThreadContext(
  row: Pick<ThreadSummary, "projectId" | "worktreeId">,
  projectsById: ReadonlyMap<string, Pick<Project, "name">>,
  slotsByProject: ReadonlyMap<string, readonly WorktreeSlotView[] | undefined>,
  runs?: readonly Run[],
): ThreadContext {
  const firstContext = runs?.findLast(({ firstContext }) =>
    firstContext?.projectId === row.projectId && firstContext?.worktreeId === row.worktreeId)?.firstContext;
  const slot = row.projectId ? slotsByProject.get(row.projectId)?.find(slot => slot.id === row.worktreeId) : undefined;
  return {
    projectName: row.projectId ? projectsById.get(row.projectId)?.name ?? "项目不可用" : "无项目",
    branch: slot?.git ? slot.git.branch : (firstContext?.checkout?.branch ?? null),
  };
}

export function threadStatus(thread?: ThreadSummary) {
  if (!thread) return { tone: "muted", label: "状态未知", key: "unknown" } as const;
  if (thread.block?.kind === "threadBusy") {
    return thread.block.status === "running"
      ? { tone: "sage", label: "运行中", key: "running" } as const
      : { tone: "sage", label: "排队中", key: "queued" } as const;
  }
  return { tone: "muted", key: thread.settledAt !== null ? "settled" : "idle", label: thread.settledAt !== null ? "已收尾" : "空闲" } as const;
}

const listKey = ["threads", "index"] as const;
function mergeThreads(rows: readonly ThreadSummary[]) {
  const sorted = [...rows].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id));
  const unique = new Map<string, ThreadSummary>();
  for (const row of sorted) if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()];
}

export function useThreadIndex(onPromoted: (draftId: string, thread: ThreadSummary) => void) {
  const { t } = useTranslation("workbench");
  const client = useQueryClient();
  const [snapshots, setSnapshots] = useState<Record<string, Pick<ThreadSnapshotWithHistory, "runs">>>({});
  const pendingLifecycle = useRef(new Set<string>());
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lifecycleError, setLifecycleError] = useState<{ action: "settle" | "unsettle"; error: unknown } | null>(null);
  const { data: projects = [] } = useQuery(projectsQuery());
  const list = useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => threads.list(signal),
    refetchInterval: 4000,
  });
  const recordThread = useCallback((thread: ThreadSummary) => {
    client.setQueryData<readonly ThreadSummary[]>(listKey, rows => mergeThreads([thread, ...(rows ?? [])]));
  }, [client]);

  const refreshList = useCallback(() => {
    void client.invalidateQueries({ queryKey: listKey });
  }, [client]);

  const recordPromotion = useCallback((draftId: string, thread: ThreadSummary) => {
    void client.cancelQueries({ queryKey: listKey });
    recordThread(thread);
    onPromoted(draftId, thread);
    refreshList();
  }, [client, onPromoted, recordThread, refreshList]);

  const { data: listedThreads, dataUpdatedAt, isSuccess } = list;
  useEffect(() => {
    if (isSuccess && listedThreads) reconcilePromotedDrafts(listedThreads, recordPromotion);
  }, [dataUpdatedAt, isSuccess, listedThreads, recordPromotion]);

  async function changeLifecycle(id: string, action: "settle" | "unsettle") {
    const pending = pendingLifecycle.current;
    if (pending.has(id)) return;
    pending.add(id);
    setSettlingIds(new Set(pending));
    setLifecycleError(null);
    try {
      const updated = await threads[action](id);
      void client.cancelQueries({ queryKey: listKey });
      recordThread(updated);
      refreshList();
      return updated;
    } catch (error) {
      setLifecycleError({ action, error });
      refreshList();
    } finally {
      pending.delete(id);
      setSettlingIds(new Set(pending));
    }
  }

  const recordSnapshot = useCallback((snapshot: ThreadSnapshotWithHistory) => {
    const { thread, runs } = snapshot;
    setSnapshots(current => ({ ...current, [thread.id]: { runs } }));
    const latestRun = runs.findLast(run => run.firstContext?.selection.instanceId !== undefined);
    recordThread({ ...thread, latestProvider: latestRun?.firstContext?.selection.instanceId ?? thread.latestProvider });
  }, [recordThread]);

  const rows = list.data ?? [];
  const projectsById = new Map(projects.map(project => [project.id, project]));
  const projectIds = [...new Set(rows.flatMap(row => row.projectId && row.worktreeId ? [row.projectId] : []))];
  const slotReads = useQueries({ queries: projectIds.map(slotsQuery) });
  const byProject = new Map(projectIds.map((id, i) => [id, slotReads[i]?.data]));
  const contexts: Record<string, ThreadContext> = {};
  for (const row of rows) {
    const context = resolveThreadContext(row, projectsById, byProject, snapshots[row.id]?.runs);
    contexts[row.id] = { ...context, projectName: row.projectId ? projectsById.get(row.projectId)?.name ?? t("projectMissing") : t("noProject") };
  }
  return {
    rows,
    byId: new Map(rows.map(row => [row.id, row])),
    contexts,
    projectsById,
    recordPromotion,
    recordSnapshot,
    recordThread,
    refreshList,
    settle: (id: string) => changeLifecycle(id, "settle"),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleError,
    loading: list.isPending,
    error: list.error,
  };
}
