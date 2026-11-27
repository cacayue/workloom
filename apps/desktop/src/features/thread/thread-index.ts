import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { ThreadSnapshotWithHistory, ThreadSummary } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { threads } from "./api";

export interface ThreadContext {
  thread: ThreadSummary;
  branch: string | null;
  providers: string[];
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
  return { tone: "muted", label: thread.status === "archived" ? "已归档" : "空闲" } as const;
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
  const [contexts, setContexts] = useState<Record<string, ThreadContext>>({});
  const list = useQuery({
    queryKey: listKey,
    queryFn: async ({ signal }) => {
      const [active, archived] = await Promise.all([threads.list("active", signal), threads.list("archived", signal)]);
      return mergeThreads([...archived, ...active]);
    },
    refetchInterval: 4000,
  });
  const { mutate, isPending: creating, error: createError } = useMutation({
    mutationFn: threads.create,
    onSuccess: thread => {
      client.setQueryData<ThreadSummary[]>(listKey, rows => mergeThreads([thread, ...(rows ?? [])]));
      onCreated(thread.id);
      void client.invalidateQueries({ queryKey: listKey });
    },
  });

  const recordSnapshot = useCallback((snapshot: ThreadSnapshotWithHistory) => {
    const { thread, bindings, runs } = snapshot;
    const context = runs.findLast(run => run.firstContext)?.firstContext;
    const providers = bindings.map(binding => binding.instanceId);
    if (context && !providers.includes(context.selection.instanceId)) providers.push(context.selection.instanceId);
    setContexts(current => ({ ...current, [thread.id]: { thread, branch: context?.checkout?.branch ?? null, providers } }));
    if (thread.block || client.getQueryData<ThreadSummary[]>(listKey)?.find(row => row.id === thread.id)?.block) {
      void client.invalidateQueries({ queryKey: listKey });
    }
  }, [client]);

  const rows = list.data ?? [];
  return {
    rows,
    byId: new Map([
      ...Object.values(contexts).map(({ thread }) => [thread.id, thread] as const),
      ...rows.map(row => [row.id, row] as const),
    ]),
    contexts,
    recordSnapshot,
    loading: list.isPending,
    error: list.error ? getApiErrorMessage(list.error, "读取对话失败") : null,
    create: useCallback(() => mutate(), [mutate]),
    creating,
    createError: createError ? getApiErrorMessage(createError, "新建对话失败") : null,
  };
}
