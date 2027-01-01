import { invalidateUsage } from "@/api/usage-query";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { clearReading } from "./viewport-scroll-store";
import { clearView, currentThread, getView, seedThreadView, subscribeThreadTargets } from "./thread-store";
import { decodeSseFrame } from "@/api/decode-sse-frame";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { THREAD_INDEX_STREAM_PATH, threadIndexStreamEventSchema, type ThreadIndexStreamEvent, type ThreadSummary } from "@workloom/contracts";
import { useProjectLabels, useUnknownProjectLabel } from "./project-read-label";
import { FEEDBACK_DELAY_MS } from "@/components/ui/use-delayed-feedback";
import { useTranslation } from "react-i18next";
import { discardThreadInput, reconcilePromotedDrafts, useDraftStore } from "./draft-store";
import { usableSlot } from "./composer-options";
import { apiQuery } from "@/api/orpc-client";
import { onHistoryDenied, projectsQuery, slotsQuery, threads } from "./api";

type Lifecycle = "settle" | "unsettle" | "archive" | "restore" | "delete";
export interface ThreadLifecycleError {
  readonly threadId: string;
  readonly action: Lifecycle;
  readonly error: unknown;
}
// Keep membership, permissions and lifecycle from the index. A location hint
// from a previous checkout is not a fallback for the new one.
function withTarget(row: ThreadSummary, target: ThreadSummary): ThreadSummary {
  if (row.projectId === target.projectId && row.worktreeId === target.worktreeId) return row;
  return {
    ...row, ...(target.projectId === null ? { projectId: null, worktreeId: null }
      : { projectId: target.projectId, worktreeId: target.worktreeId }),
    ...(row.sidebarMeta && { sidebarMeta: { ...row.sidebarMeta, branch: null, path: null } }),
  };
}

function resolveTarget(row: ThreadSummary) {
  if (row.archivedAt) return row;
  const view = getView(row.id);
  if (!view || view.seeded || view.snapshot.thread.id !== row.id) return row;
  const current = currentThread(view.snapshot, row);
  return current && !current.archivedAt ? withTarget(row, current) : row;
}

function mergeThreads(rows: readonly ThreadSummary[]) {
  const sorted = [...rows].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id));
  const unique = new Map<string, ThreadSummary>();
  for (const row of sorted) if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()];
}

function receiveSummary(row: ThreadSummary, previous: ThreadSummary | undefined) {
  return resolveTarget(previous && previous.updatedAt > row.updatedAt ? previous : row);
}

export function useThreadIndex(onPromoted: (draftId: string, thread: ThreadSummary) => void) {
  const { t } = useTranslation("workbench");
  const [listedThreads, setThreads] = useState<readonly ThreadSummary[]>();
  const [error, setError] = useState<Error | null>(null);
  const client = useQueryClient();
  const listed = useRef(new Set<string>());
  const forget = useCallback((id: string) => {
    clearView(id, client);
    clearReading(id);
    useRightPanelStore.getState().removeThread(id);
    listed.current.delete(id);
    void invalidateUsage(client);
  }, [client]);
  const pendingLifecycle = useRef(new Set<string>());
  const lifecycleSeq = useRef(new Map<string, number>());
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lifecycleErrors, setLifecycleErrors] = useState<Readonly<Record<string, ThreadLifecycleError>>>({});
  const clearLifecycleError = useCallback((id: string) => {
    setLifecycleErrors(prev => {
      if (!(id in prev)) return prev;
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  }, []);
  const [slowProjectRequest, setSlowProjectRequest] = useState<number | null>(null);
  const projectListStarted = useCallback(() => {
    // Query pending can precede fetch and span the idle time between retry attempts.
    const timer = window.setTimeout(() => setSlowProjectRequest(timer), FEEDBACK_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      setSlowProjectRequest(current => current === timer ? null : current);
    };
  }, []);
  const projectList = useQuery(projectsQuery(projectListStarted));
  const projectsWaiting = projectList.isPending && slowProjectRequest !== null;
  const projects = useMemo(() => projectList.data ?? [], [projectList.data]);
  useEffect(() => subscribeThreadTargets(id => {
    setThreads(rows => {
      const row = rows?.find(item => item.id === id);
      if (!rows || !row) return rows;
      const next = resolveTarget(row);
      return next === row ? rows : rows.map(item => item.id === id ? next : item);
    });
  }), []);
  const applyIndexEvent = useCallback((event: ThreadIndexStreamEvent, revoked: Set<string>) => {
    if (event.type === "threads.snapshot") {
      setThreads(rows => {
        const previous = new Map(rows?.map(row => [row.id, row]));
        return mergeThreads(event.threads.map(row => receiveSummary(row, previous.get(row.id))));
      });
      setError(null);
      const byId = new Map(event.threads.map(row => [row.id, row]));
      for (const id of listed.current) if (!byId.has(id)) {
        revoked.add(id);
        forget(id);
      }
      // The full index includes archived threads. A previous window may have closed during cleanup.
      const panels = useRightPanelStore.getState();
      const invalidated = new Set(event.invalidated);
      for (const id of invalidated) {
        // The index reports the readable parent, never the denied child. Drop stale data before rechecking access.
        for (const kind of ["delegation-members", "member-roster", "member-access", "member-reuse", "delegation-result", "original-member"]) {
          void client.resetQueries({ queryKey: [kind, id] });
        }
        client.removeQueries({ queryKey: ["workspace-file", id] });
        client.removeQueries({ queryKey: ["inspector-member-binding", id] });
      }
      for (const [key, panel] of Object.entries(panels.byThreadId)) {
        for (const tab of panel?.tabs ?? []) {
          if (tab.kind !== "file" || !invalidated.has(key)) continue;
          if (tab.sourceThreadId) client.removeQueries({ queryKey: ["workspace-file", tab.sourceThreadId] });
          panels.closeTab(key, tab.id);
        }
        if (key !== "__draft__" && !byId.has(key)) panels.removeThread(key);
      }
      listed.current = new Set(byId.keys());
      setLifecycleErrors(prev => {
        let changed = false;
        const next: Record<string, ThreadLifecycleError> = {};
        for (const [id, entry] of Object.entries(prev)) {
          const row = byId.get(id);
          if (!row || (entry.action === "delete" && !row.archivedAt)) {
            changed = true;
            continue;
          }
          next[id] = entry;
        }
        return changed ? next : prev;
      });
    } else if (event.type === "thread.upserted") {
      listed.current.add(event.thread.id);
      setThreads(rows => mergeThreads([receiveSummary(event.thread, rows?.find(row => row.id === event.thread.id)), ...(rows ?? []).filter(row => row.id !== event.thread.id)]));
      if (!event.thread.archivedAt) {
        setLifecycleErrors(prev => {
          if (prev[event.thread.id]?.action !== "delete") return prev;
          const { [event.thread.id]: _, ...rest } = prev;
          return rest;
        });
      }
    }
  }, [client, forget]);
  const mergeCommandThread = useCallback((thread: ThreadSummary, kind: "binding" | "lifecycle") => {
    setThreads(rows => rows && mergeThreads(rows.map(row => {
      if (row.id !== thread.id) return row;
      if (row.updatedAt > thread.updatedAt) return row;
      if (kind === "binding") return { ...withTarget(row, thread), updatedAt: thread.updatedAt };
      return { ...row, title: thread.title, settledAt: thread.settledAt, ...(thread.archivedAt !== undefined && { archivedAt: thread.archivedAt }), updatedAt: thread.updatedAt };
    })));
  }, []);
  const seedThreadIfAbsent = useCallback((thread: ThreadSummary) => {
    setThreads(rows => rows?.some(row => row.id === thread.id) ? rows : mergeThreads([thread, ...(rows ?? [])]));
  }, []);

  const [refreshVersion, refreshList] = useReducer((version: number) => version + 1, 0);
  useEffect(() => {
    const denied = new Set<string>();
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function connect() {
      const stream = source = new EventSource(THREAD_INDEX_STREAM_PATH);
      const reconnect = (error: Error) => {
        if (stream !== source) return;
        stream.onerror = null;
        stream.close();
        source = undefined;
        setError(error);
        clearTimeout(timer);
        timer = setTimeout(connect, 1000);
      };
      stream.onerror = () => reconnect(new Error("Thread index disconnected"));
      const receive = (frame: MessageEvent<string>) => {
        if (stream !== source) return;
        try {
          const event = decodeSseFrame(threadIndexStreamEventSchema, frame.data);
          applyIndexEvent(event, denied);
        } catch (cause) { reconnect(cause instanceof Error ? cause : new Error(String(cause))); }
      };
      for (const schema of threadIndexStreamEventSchema.options) stream.addEventListener(schema.shape.type.value, receive);
    }
    connect();
    const restored = subscribeThreadTargets(id => {
      if (!denied.has(id) || getView(id)?.seeded) return;
      denied.delete(id);
      clearTimeout(timer);
      source?.close();
      connect();
    });
    const unsubscribe = onHistoryDenied(id => {
      denied.add(id);
      forget(id);
      setThreads(rows => rows?.filter(row => row.id !== id));
      // Drop buffered upserts from the former grant and get a fresh authorized index.
      clearTimeout(timer);
      source?.close();
      connect();
    });
    return () => {
      unsubscribe();
      restored();
      const current = source;
      source = undefined;
      if (current) { current.onerror = null; current.close(); }
      clearTimeout(timer);
    };
  }, [applyIndexEvent, forget, refreshVersion]);

  const recordPromotion = useCallback((draftId: string, thread: ThreadSummary) => {
    if (thread.projectId && thread.worktreeId) {
      const { queryKey } = slotsQuery(thread.projectId);
      // Launch can create a worktree after the draft's last successful read.
      // Invalidation alone would still expose the old list during refetch.
      if (!client.getQueryData(queryKey)?.some(slot => slot.id === thread.worktreeId)) {
        void client.resetQueries({ queryKey, exact: true });
      }
    }
    seedThreadView(thread);
    seedThreadIfAbsent(thread);
    onPromoted(draftId, thread);
  }, [client, onPromoted, seedThreadIfAbsent]);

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
      reconcilePromotedDrafts(listedThreads, recordPromotion, threadId => getView(threadId)?.snapshot);
      return;
    }
    const timer = setTimeout(() => reconcilePromotedDrafts(listedThreads, recordPromotion, threadId => getView(threadId)?.snapshot), 3000);
    return () => clearTimeout(timer);
  }, [listedThreads, reclaimKeys, recordPromotion]);

  async function changeLifecycle(id: string, action: Exclude<Lifecycle, "delete">) {
    const pending = pendingLifecycle.current;
    if (pending.has(id)) return;
    pending.add(id);
    setSettlingIds(new Set(pending));
    const seq = (lifecycleSeq.current.get(id) ?? 0) + 1;
    lifecycleSeq.current.set(id, seq);
    clearLifecycleError(id);
    try {
      const updated = await threads[action](id);
      mergeCommandThread(updated, "lifecycle");
      return updated;
    } catch (error) {
      if (lifecycleSeq.current.get(id) === seq) {
        setLifecycleErrors(prev => ({ ...prev, [id]: { threadId: id, action, error } }));
      }
    } finally {
      pending.delete(id);
      setSettlingIds(new Set(pending));
    }
  }

  async function deleteThread(id: string) {
    const pending = pendingLifecycle.current;
    if (pending.has(id)) return false;
    pending.add(id);
    setSettlingIds(new Set(pending));
    const seq = (lifecycleSeq.current.get(id) ?? 0) + 1;
    lifecycleSeq.current.set(id, seq);
    clearLifecycleError(id);
    try {
      await threads.deleteThread(id);
      forget(id);
      discardThreadInput(id);
      setThreads(rows => rows?.filter(row => row.id !== id));
      lifecycleSeq.current.delete(id);
      clearLifecycleError(id);
      return true;
    } catch (error) {
      if (lifecycleSeq.current.get(id) === seq) {
        setLifecycleErrors(prev => ({ ...prev, [id]: { threadId: id, action: "delete", error } }));
      }
      return false;
    } finally {
      pending.delete(id);
      setSettlingIds(new Set(pending));
    }
  }

  const allRows = useMemo(() => listedThreads ?? [], [listedThreads]);
  const rows = useMemo(() => allRows.filter(row => !row.archivedAt), [allRows]);
  const projectsById = useMemo(() => new Map(projects.map(project => [project.id, project])), [projects]);
  const unknownProjectLabel = useUnknownProjectLabel(projectList.isSuccess, projectList.isError, projectsWaiting);
  const { labels, hints: projectHints } = useProjectLabels(projects);
  const noProject = t("noProject");
  const projectLabel = (id: string | null | undefined) =>
    id ? labels.get(id) ?? unknownProjectLabel : noProject;
  const projectIds = [...new Set(rows.flatMap(row => row.projectId && row.worktreeId ? [row.projectId] : []))];
  const byProject = useQueries({ queries: projectIds.map(slotsQuery),
    combine: reads => Object.fromEntries(projectIds.map((id, i) => [id, reads[i]?.data])),
  });
  const mainIds = [...new Set(rows.flatMap(row => row.projectId && !row.worktreeId ? [row.projectId] : []))];
  const mainByProject = useQueries({ queries: mainIds.map(projectId => apiQuery.projects.gitOverview.queryOptions({ input: { params: { projectId } } })),
    combine: reads => Object.fromEntries(mainIds.map((id, i) => [id, reads[i]?.data])),
  });
  const contexts = useMemo(() => Object.fromEntries(rows.map(row => {
    const meta = row.sidebarMeta;
    const project = row.projectId ? projectsById.get(row.projectId) : undefined;
    const slots = row.projectId ? byProject[row.projectId] : undefined;
    const slot = slots?.find(slot => slot.id === row.worktreeId);
    return [row.id, {
      ...meta, attention: (row.pendingRequestCount ?? 0) > 0, branch: row.worktreeId ? (slot?.git ? slot.git.branch : meta?.branch ?? null)
        : (project && mainByProject[project.id] ? mainByProject[project.id]!.branch : meta?.branch ?? null),
      path: row.worktreeId ? slot?.checkoutPath ?? meta?.path ?? null : project?.workspaceRoot ?? meta?.path ?? null,
      warning: meta?.failure?.message || (row.worktreeId && slots && (!slot || project && !usableSlot(slot, project)) ? t("slotStale") : undefined),
      projectName: project?.name,
      projectHint: project && projectHints.get(project.id),
    }] as const;
  })), [rows, projectsById, projectHints, byProject, mainByProject, t]);
  return {
    allRows,
    rows,
    archivedRows: allRows.filter(row => row.archivedAt),
    byId: new Map(allRows.map(row => [row.id, row])),
    contexts,
    projectList, projectsById, projectLabel, projectHints, projectsWaiting,
    recordPromotion,
    seedThreadIfAbsent, mergeCommandThread,
    archive: (id: string) => changeLifecycle(id, "archive"),
    restore: (id: string) => changeLifecycle(id, "restore"),
    deleteThread,
    settle: (id: string) => changeLifecycle(id, "settle"),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleErrors, clearLifecycleError, refreshList,
    loading: !listedThreads && !error,
    error,
  };
}
