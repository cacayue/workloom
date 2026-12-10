import { decodeSseFrame } from "@/api/decode-sse-frame";
import { useQueries, useQueryClient, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { THREAD_INDEX_STREAM_PATH, threadIndexStreamEventSchema, type ThreadSnapshotWithHistory, type ThreadSummary } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { reconcilePromotedDrafts, useDraftStore } from "./draft-store";
import { usableSlot } from "./composer-options";
import { apiQuery } from "@/api/orpc-client";
import { projectsQuery, slotsQuery, threads } from "./api";

type Lifecycle = "settle" | "unsettle" | "archive" | "restore";
const factsKey = (row: ThreadSummary) => ["sidebar-thread", row.id, row.updatedAt, row.activeRun?.runId ?? null, row.activeRun?.status ?? null] as const;

function sidebarFacts({ thread, runs, pendingRequests }: ThreadSnapshotWithHistory) {
  const latest = runs.at(-1);
  const context = runs.findLast(({ firstContext: c }) => c && c.projectId === thread.projectId && c.worktreeId === thread.worktreeId)?.firstContext;
  return {
    attention: pendingRequests.length > 0,
    completedAt: latest?.status === "succeeded" || latest?.status === "failed" ? latest.finishedAt : null,
    failure: latest?.status === "failed" ? latest.error : null,
    model: runs.findLast(run => run.firstContext)?.firstContext?.selection.model ?? null,
    branch: context?.checkout?.branch ?? null, path: context?.checkout?.root ?? context?.policy.cwd ?? null,
  };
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
  const client = useQueryClient();
  const pendingLifecycle = useRef(new Set<string>());
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lifecycleError, setLifecycleError] = useState<{ action: Lifecycle; error: unknown } | null>(null);
  const projectList = useQuery(projectsQuery());
  const projects = projectList.data ?? [];
  const recordThread = useCallback((thread: ThreadSummary) => {
    setThreads(rows => mergeThreads([thread, ...(rows ?? []).filter(row => row.id !== thread.id)]));
  }, []);

  useEffect(() => {
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function connect() {
      const stream = source = new EventSource(THREAD_INDEX_STREAM_PATH);
      const reconnect = (error: Error) => {
        if (stream !== source) return;
        stream.onerror = null;
        stream.close();
        setError(error);
        clearTimeout(timer);
        timer = setTimeout(connect, 1000);
      };
      stream.onerror = () => reconnect(new Error("Thread index disconnected"));
      const receive = (frame: MessageEvent<string>) => {
        if (stream !== source) return;
        try {
          const event = decodeSseFrame(threadIndexStreamEventSchema, frame.data);
          if (event.type === "threads.snapshot") { setThreads(mergeThreads(event.threads)); setError(null); }
          else if (event.type === "thread.upserted") recordThread(event.thread);
        } catch (cause) { reconnect(cause instanceof Error ? cause : new Error(String(cause))); }
      };
      for (const schema of threadIndexStreamEventSchema.options) stream.addEventListener(schema.shape.type.value, receive);
    }
    connect();
    return () => {
      const current = source;
      source = undefined;
      if (current) { current.onerror = null; current.close(); }
      clearTimeout(timer);
    };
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

  async function changeLifecycle(id: string, action: Lifecycle) {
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
    client.setQueryData(factsKey(snapshot.thread), sidebarFacts(snapshot));
  }, [client]);

  const rows = (listedThreads ?? []).filter(row => !row.archivedAt);
  const facts = useQueries({ queries: rows.map(row => ({
    queryKey: factsKey(row),
    queryFn: async ({ signal }: { signal: AbortSignal }) => sidebarFacts(await threads.sidebarSnapshot(row.id, signal)),
    staleTime: Infinity,
    // Pending requests change independently of the index watermark.
    refetchInterval: row.activeRun ? 3000 : false as const,
  })) });
  const projectsById = new Map(projects.map(project => [project.id, project]));
  const projectIds = [...new Set(rows.flatMap(row => row.projectId && row.worktreeId ? [row.projectId] : []))];
  const slotReads = useQueries({ queries: projectIds.map(slotsQuery) });
  const byProject = new Map(projectIds.map((id, i) => [id, slotReads[i]?.data]));
  const mainIds = [...new Set(rows.flatMap(row => row.projectId && !row.worktreeId ? [row.projectId] : []))];
  const mainReads = useQueries({ queries: mainIds.map(projectId => apiQuery.projects.gitOverview.queryOptions({ input: { params: { projectId } } })) });
  const mainByProject = new Map(mainIds.map((id, i) => [id, mainReads[i]?.data]));
  const contexts = Object.fromEntries(rows.map((row, i) => {
    const meta = facts[i]?.data;
    const project = row.projectId ? projectsById.get(row.projectId) : undefined;
    const slots = row.projectId ? byProject.get(row.projectId) : undefined;
    const slot = slots?.find(slot => slot.id === row.worktreeId);
    return [row.id, {
      ...meta, branch: row.worktreeId ? (slot?.git ? slot.git.branch : meta?.branch ?? null)
        : (project && mainByProject.get(project.id) ? mainByProject.get(project.id)!.branch : meta?.branch ?? null),
      path: row.worktreeId ? slot?.checkoutPath ?? meta?.path ?? null : project?.workspaceRoot ?? meta?.path ?? null,
      warning: meta?.failure?.message || (row.worktreeId && slots && (!slot || project && !usableSlot(slot, project)) ? t("slotStale") : facts[i]?.error?.message),
      projectName: project?.name ?? t(row.projectId ? "projectMissing" : "noProject"),
    }] as const;
  }));
  return {
    rows,
    byId: new Map(rows.map(row => [row.id, row])),
    contexts,
    projectList, projectsById,
    recordPromotion,
    recordSnapshot,
    recordThread,
    archive: (id: string) => changeLifecycle(id, "archive"),
    restore: (id: string) => changeLifecycle(id, "restore"),
    settle: (id: string) => changeLifecycle(id, "settle"),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleError,
    loading: !listedThreads && !error,
    error,
  };
}
