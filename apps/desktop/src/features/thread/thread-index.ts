import { isSendRejected } from "./thread-failure";
import { invalidateUsage } from "@/api/usage-query";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { clearReading } from "./viewport-scroll-store";
import { clearView, currentThread, getView, seedThreadView, subscribeThreadTargets } from "./thread-store";
import { decodeSseFrame } from "@/api/decode-sse-frame";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { RUNTIME_ERROR_CODES, THREAD_INDEX_STREAM_PATH, threadIndexStreamEventSchema, type ThreadIndexStreamEvent, type ThreadSummary } from "@workloom/contracts";
import { useProjectLabels, useUnknownProjectLabel } from "./project-read-label";
import { FEEDBACK_DELAY_MS } from "@/components/ui/use-delayed-feedback";
import { useTranslation } from "react-i18next";
import { discardThreadInput } from "./draft-store";
import { usableSlot } from "./composer-options";
import { api, ApiClientError, apiQuery } from "@/api/orpc-client";
import { onHistoryDenied, projectsQuery, slotsQuery, threads } from "./api";

type Lifecycle = "settle" | "unsettle" | "archive" | "restore" | "delete";
interface LifecycleGuard {
  threadId: string;
  action: Lifecycle;
  commandId: string;
  createdAt: string;
  expectedThroughSeq: number;
  deleteBusy?: true;
}

function reached(row: ThreadSummary, action: Lifecycle) {
  switch (action) {
    case "archive": return !!row.archivedAt;
    case "restore": return row.archivedAt === null;
    case "settle": return !!row.settledAt;
    case "unsettle": return row.settledAt === null;
    case "delete": return false;
  }
}

function rejected(error: unknown, action: Lifecycle) {
  if (!(error instanceof ApiClientError)) return false;
  const { code } = error.errorInfo;
  const codes = RUNTIME_ERROR_CODES;
  return code === codes.ThreadLifecycleConflict || code === codes.ThreadReadOnly || code === codes.PolicyNotAllowed || code === codes.ProjectArchived ||
    code === codes.ThreadNotFound || code === codes.ThreadArchived ||
    (action === "archive" && code === codes.ThreadBusyCannotArchive) ||
    (action === "settle" && code === codes.ThreadBusyCannotSettle) ||
    (action !== "delete" && code === codes.WorkspaceBusy);
}

function lifecycleKey(id: string) {
  return "workloom:thread-lifecycle:" + id;
}

function renameKey(row: ThreadSummary) {
  return "workloom:rename:v2:" + JSON.stringify([row.id, row.createdAt]);
}
function renameTarget(row: ThreadSummary) {
  try {
    return sessionStorage.getItem(renameKey(row)) ??
      (sessionStorage.getItem("workloom:rename:" + JSON.stringify([row.id, row.createdAt])) === null ? null : "legacy");
  }
  catch { return null; }
}
function pendingLifecycleFor(row: ThreadSummary): LifecycleGuard | undefined {
  try {
    const raw = localStorage.getItem(lifecycleKey(row.id));
    const guard = raw && JSON.parse(raw);
    if (guard?.threadId === row.id && guard.createdAt === row.createdAt && guard.commandId) return guard;
  } catch { /* The dispatch gate fails closed. */ }
}

function readLifecycle(threadId: string) {
  return api.threads.snapshot({ params: { threadId }, query: { includeHistory: "false", includeInputs: "false" } });
}

async function reconcileLifecycle(id: string, raw: string) {
  const guard: LifecycleGuard = JSON.parse(raw);
  if (guard.threadId !== id || !guard.commandId) return;
  const { thread, throughSeq, lifecycleFence } = await readLifecycle(id);
  if (thread.id !== id || thread.createdAt !== guard.createdAt || !lifecycleFence) return;
  // A higher clock fences the old write, not proof that this command ran.
  // Never infer settlement of older unversioned requests from the target state.
  const fenced = Number.isSafeInteger(guard.expectedThroughSeq) && guard.expectedThroughSeq >= 0 &&
    throughSeq > guard.expectedThroughSeq;
  if (!fenced && !(guard.action === "delete" && guard.deleteBusy && thread.archivedAt)) return;
  const key = lifecycleKey(id);
  if (localStorage.getItem(key) !== raw) return;
  localStorage.removeItem(key);
  return thread;
}

export interface ThreadLifecycleError {
  readonly threadId: string;
  readonly action: Lifecycle;
  readonly error: unknown;
  readonly beforeWrite?: boolean;
  readonly throughSeq?: number;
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
  const listed = useRef(new Map<string, ThreadSummary>());
  const forget = useCallback((id: string) => {
    clearView(id, client);
    clearReading(id);
    useRightPanelStore.getState().removeThread(id);
    listed.current.delete(id);
    void invalidateUsage(client);
  }, [client]);
  const pendingLifecycle = useRef(new Set<string>());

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
      for (const id of listed.current.keys()) if (!byId.has(id)) {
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
      listed.current = byId;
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
      listed.current.set(event.thread.id, event.thread);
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
    const current = listed.current.get(thread.id);
    if (current && current.createdAt !== thread.createdAt) return;
    if (kind === "lifecycle" && current && current.updatedAt <= thread.updatedAt) listed.current.set(thread.id, thread);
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

  const [renameAttempt, setRenameAttempt] = useState<string>();
  const [renaming, setRenaming] = useState<string>();
  async function checkTitle(row: ThreadSummary, token: string) {
    const { thread, throughSeq, renameFence } = await readLifecycle(row.id);
    if (thread.id !== row.id || thread.createdAt !== row.createdAt || renameTarget(row) !== token) return;
    // Legacy title-only reservations have no fence. Matching text is not a receipt.
    if (renameFence && token !== "legacy") {
      const expected = Number(token.split(":")[0]);
      if (Number.isSafeInteger(expected) && expected >= 0 && throughSeq > expected)
        sessionStorage.removeItem(renameKey(row));
    }
    refreshList();
  }
  async function renameThread(row: ThreadSummary, title: string) {
    const key = renameKey(row);
    if (row.title === title || renameTarget(row)) return;
    setRenaming(row.id);
    try {
      const { thread, throughSeq, renameFence } = await readLifecycle(row.id);
      if (thread.id !== row.id || thread.createdAt !== row.createdAt ||
          thread.title !== row.title || listed.current.get(row.id)?.createdAt !== row.createdAt) {
        refreshList();
        throw new ApiClientError({ code: RUNTIME_ERROR_CODES.ThreadLifecycleConflict, message: "Rename target changed" }, 409);
      }
      if (!renameFence) throw new Error("Rename fence unavailable");
      if (sessionStorage.getItem(key) !== null) return;
      const token = throughSeq + ":" + crypto.randomUUID();
      sessionStorage.setItem(key, token);
      if (sessionStorage.getItem(key) !== token) throw new Error("Rename guard unavailable");
      try {
        const updated = await threads.rename(row.id, title, throughSeq);
        if (updated.id !== row.id || updated.createdAt !== row.createdAt || updated.title !== title)
          throw new Error("Rename receipt mismatch");
      } catch (error) {
        if (renameTarget(row) !== token) return;
        if (!isSendRejected(error)) {
          setRenameAttempt(row.id);
          return;
        }
        sessionStorage.removeItem(key);
        refreshList();
        throw error;
      }
      // A delayed receipt may predate a newer index event. Only the index supplies the title.
      if (renameTarget(row) === token) sessionStorage.removeItem(key);
      refreshList();
    } finally {
      setRenaming(undefined);
    }
  }

  async function checkLifecycle(id: string, commandId: string) {
    const key = lifecycleKey(id);
    await navigator.locks.request(key, async () => {
      const raw = localStorage.getItem(key);
      if (!raw || JSON.parse(raw).commandId !== commandId) return;
      const verified = await reconcileLifecycle(id, raw);
      if (verified) {
        clearLifecycleError(id);
        mergeCommandThread(verified, "lifecycle");
      }
      refreshList();
    });
  }

  async function runLifecycle(id: string, action: Lifecycle, confirmedSeq?: number) {
    const pending = pendingLifecycle.current;
    const row = listedThreads?.find(item => item.id === id);
    if (!row || pending.has(id)) return;
    pending.add(id);
    setSettlingIds(new Set(pending));
    clearLifecycleError(id);
    const key = lifecycleKey(id);
    const dispatch = { sent: false };
    try {
      return await navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock) return;
        const prior = localStorage.getItem(key);
        if (prior !== null) {
          const verified = await reconcileLifecycle(id, prior);
          if (verified) mergeCommandThread(verified, "lifecycle");
          else refreshList();
          return;
        }
        const current = listed.current.get(id);
        if (current?.createdAt !== row.createdAt || reached(row, action) || reached(current, action) ||
          (action === "delete" && (!row.archivedAt || !current.archivedAt))) return;
        const { thread, throughSeq, lifecycleFence } = await readLifecycle(id);
        if (!lifecycleFence) throw new Error("Lifecycle fence unavailable");
        if (thread.id !== id || thread.createdAt !== row.createdAt ||
          listed.current.get(id)?.createdAt !== row.createdAt) return;
        if (thread.archivedAt !== row.archivedAt || thread.settledAt !== row.settledAt) {
          mergeCommandThread(thread, "lifecycle");
          return;
        }
        if (confirmedSeq !== undefined && throughSeq !== confirmedSeq) {
          throw new ApiClientError({ code: RUNTIME_ERROR_CODES.ThreadLifecycleConflict, message: "Conversation changed" }, 409);
        }
        const guard: LifecycleGuard = { threadId: id, action, commandId: crypto.randomUUID(),
          createdAt: row.createdAt, expectedThroughSeq: throughSeq };
        const raw = JSON.stringify(guard);
        localStorage.setItem(key, raw);
        if (localStorage.getItem(key) !== raw) throw new Error("Guard unavailable");
        dispatch.sent = true;
        try {
          if (action === "delete") {
            const receipt = await threads.deleteThread(id, throughSeq);
            if (receipt.threadId !== id) throw new Error("Unexpected deletion receipt");
            if (localStorage.getItem(key) !== raw) return;
            localStorage.removeItem(key);
            const remaining = listed.current.get(id);
            if (remaining && remaining.createdAt !== guard.createdAt) return;
            forget(id);
            discardThreadInput(id);
            setThreads(rows => rows?.filter(item => item.id !== id));
            return true;
          }
          const updated = await threads[action](id, throughSeq);
          if (updated.id !== id || updated.createdAt !== guard.createdAt || !reached(updated, action)) {
            throw new Error("Unexpected lifecycle receipt");
          }
          if (localStorage.getItem(key) !== raw) return;
          localStorage.removeItem(key);
          const latest = listed.current.get(id);
          if (latest?.createdAt !== guard.createdAt || latest.updatedAt > updated.updatedAt) return;
          mergeCommandThread(updated, "lifecycle");
          return updated;
        } catch (error) {
          if (localStorage.getItem(key) !== raw) return;
          if (rejected(error, action)) {
            localStorage.removeItem(key);
            if (error instanceof ApiClientError && error.errorInfo.code === RUNTIME_ERROR_CODES.ThreadLifecycleConflict) refreshList();
          } else {
            let unresolved = raw;
            if (action === "delete" && error instanceof ApiClientError && error.errorInfo.code === RUNTIME_ERROR_CODES.WorkspaceBusy) {
              unresolved = JSON.stringify({ ...guard, deleteBusy: true });
              localStorage.setItem(key, unresolved);
            }
            const verified = await reconcileLifecycle(id, unresolved).catch(() => undefined);
            if (verified) {
              mergeCommandThread(verified, "lifecycle");
              return;
            }
            refreshList();
          }
          if (listed.current.get(id)?.createdAt === guard.createdAt) setLifecycleErrors(prev => ({ ...prev, [id]: { threadId: id, action, error, throughSeq } }));
        }
      });
    } catch (error) {
      if (listed.current.get(id)?.createdAt === row.createdAt) setLifecycleErrors(prev => ({ ...prev,
        [id]: { threadId: id, action, error, beforeWrite: !dispatch.sent } }));
      // Unavailable protection or a failed read must never fall through to a write.
      refreshList();
    } finally {
      pending.delete(id);
      setSettlingIds(new Set(pending));
    }
  }

  async function changeLifecycle(id: string, action: Exclude<Lifecycle, "delete">, confirmedSeq?: number) {
    const result = await runLifecycle(id, action, confirmedSeq);
    return typeof result === "object" ? result : undefined;
  }

  async function deleteThread(id: string) {
    return await runLifecycle(id, "delete") === true;
  }

  const allRows = useMemo(() => listedThreads ?? [], [listedThreads]);
  const rows = useMemo(() => allRows.filter(row => !row.archivedAt), [allRows]);
  const lifecycleGuards = useMemo(() => allRows.flatMap(thread => {
    const guard = !thread.readOnly && !settlingIds.has(thread.id) && pendingLifecycleFor(thread);
    return guard ? [{ thread, guard }] : [];
  }), [allRows, settlingIds]);
  const pendingTitles = useMemo(() => allRows.flatMap(thread => {
    const target = !thread.readOnly && thread.id !== renaming && renameTarget(thread);
    return target ? [{ thread, target }] : [];
  }), [allRows, renaming]);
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
      warning: row.worktreeId && slots && (!slot || project && !usableSlot(slot, project)) ? t("slotStale") : undefined,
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
    archive: (id: string, confirmedSeq?: number) => changeLifecycle(id, "archive", confirmedSeq),
    restore: (id: string) => changeLifecycle(id, "restore"),
    deleteThread,
    settle: (id: string, confirmedSeq?: number) => changeLifecycle(id, "settle", confirmedSeq),
    unsettle: (id: string) => changeLifecycle(id, "unsettle"),
    settlingIds,
    lifecycleErrors, clearLifecycleError, refreshList, lifecycleGuards, checkLifecycle,
    renameThread, renameTarget, checkTitle, renameAttempt, pendingTitles,
    loading: !listedThreads && !error,
    error,
  };
}
