import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { ThreadSnapshotWithHistory, ThreadSummary } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { projectsQuery, slotsQuery, threads } from "./api";

export interface ThreadContext {
  projectName: string;
  branch: string | null;
  hasRuns?: boolean;
}

export function threadTitle(thread?: ThreadSummary) {
  return thread?.title ?? "新对话";
}

export function threadStatus(thread?: ThreadSummary) {
  if (!thread) return { tone: "muted", label: "状态未知" } as const;
  if (thread.block?.kind === "needsReconciliation") return { tone: "amber", label: "待核对" } as const;
  if (thread.block?.kind === "threadBusy") {
    return thread.block.status === "running"
      ? { tone: "sage", label: "运行中" } as const
      : { tone: "sage", label: "排队中" } as const;
  }
  return { tone: "muted", label: thread.settledAt !== null ? "已收尾" : "空闲" } as const;
}

const listKey = ["threads", "index"] as const;
function mergeThreads(rows: readonly ThreadSummary[]) {
  const sorted = [...rows].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id));
  const unique = new Map<string, ThreadSummary>();
  for (const row of sorted) if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()];
}

export function useThreadIndex(onCreated: (id: string) => void) {
  const client = useQueryClient();
  const [snapshots, setSnapshots] = useState<Record<string, Pick<ThreadSnapshotWithHistory, "runs">>>({});
  const pendingLifecycle = useRef(new Set<string>());
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const { data: projects = [] } = useQuery(projectsQuery());
  const list = useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => threads.list(signal),
    refetchInterval: 4000,
  });
  const { mutate, mutateAsync, isPending: creating, error: createError } = useMutation({
    mutationFn: threads.create,
    onSuccess: thread => {
      client.setQueryData<readonly ThreadSummary[]>(listKey, rows => mergeThreads([thread, ...(rows ?? [])]));
      void client.invalidateQueries({ queryKey: listKey });
    },
  });

  const create = useCallback(() => {
    mutate(undefined, { onSuccess: thread => onCreated(thread.id) });
  }, [mutate, onCreated]);

  const createAndHandle = useCallback(async (onSuccess: (id: string) => void) => {
    const thread = await mutateAsync();
    onSuccess(thread.id);
  }, [mutateAsync]);

  const recordThread = useCallback((thread: ThreadSummary) => {
    client.setQueryData<readonly ThreadSummary[]>(listKey, rows => mergeThreads([thread, ...(rows ?? [])]));
  }, [client]);

  const refreshList = useCallback(() => {
    void client.invalidateQueries({ queryKey: listKey });
  }, [client]);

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
      setLifecycleError(getApiErrorMessage(error, action === "settle" ? "收尾会话失败" : "取消收尾失败"));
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
    const snapshot = snapshots[row.id];
    const firstContext = snapshot?.runs.findLast(({ firstContext }) =>
      firstContext?.projectId === row.projectId && firstContext?.worktreeId === row.worktreeId)?.firstContext;
    const slot = row.projectId ? byProject.get(row.projectId)?.find(slot => slot.id === row.worktreeId) : undefined;
    contexts[row.id] = {
      projectName: row.projectId ? projectsById.get(row.projectId)?.name ?? "项目不可用" : "通用对话",
      branch: slot?.git?.branch ?? firstContext?.checkout?.branch ?? null,
      ...(snapshot && { hasRuns: snapshot.runs.length > 0 }),
    };
  }
  return {
    rows,
    byId: new Map(rows.map(row => [row.id, row])),
    contexts,
    recordSnapshot,
    recordThread,
    refreshList,
    settle: (id: string) => changeLifecycle(id, "settle"),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleError,
    loading: list.isPending,
    error: list.error ? getApiErrorMessage(list.error, "读取对话失败") : null,
    create,
    createAndHandle,
    creating,
    createError: createError ? getApiErrorMessage(createError, "新建对话失败") : null,
  };
}
