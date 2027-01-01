import { useCallback, useEffect, useSyncExternalStore } from "react";
import { shouldAutoExpandPlan, type TaskProgressProjection } from "./derive-task-progress";

type PlanPref = {
  open: boolean;
  manual: boolean;
  autoExpanded: boolean;
};

type ThreadDisclosure = {
  overviewHidden: boolean;
  overviewManual: boolean;
  planPrefs: Map<string, PlanPref>;
  /**
   * True once this thread has been actively viewed in the current desktop session.
   * On first sight (mid-run join / app restart), any already-present plan starts collapsed.
   * A plan that transitions from absent -> incomplete while actively watching auto-expands once.
   */
  watchingLive: boolean;
  observedAttempts: Set<string>;
};

const threads = new Map<string, ThreadDisclosure>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return version;
}

function ensureThread(threadId: string): ThreadDisclosure {
  let state = threads.get(threadId);
  if (!state) {
    state = {
      overviewHidden: false,
      overviewManual: false,
      planPrefs: new Map(),
      watchingLive: false,
      observedAttempts: new Set(),
    };
    threads.set(threadId, state);
  }
  return state;
}

function setThreadOverviewHidden(threadId: string, hidden: boolean, manual: boolean) {
  const state = ensureThread(threadId);
  if (state.overviewHidden === hidden && (!manual || state.overviewManual === true)) return;
  state.overviewHidden = hidden;
  if (manual) state.overviewManual = true;
  emit();
}

function setAttemptPlanOpen(threadId: string, attemptId: string, open: boolean, manual: boolean) {
  const state = ensureThread(threadId);
  const previous = state.planPrefs.get(attemptId);
  const next: PlanPref = {
    open,
    manual: manual || previous?.manual === true,
    autoExpanded: previous?.autoExpanded === true || (!manual && open),
  };
  if (
    previous &&
    previous.open === next.open &&
    previous.manual === next.manual &&
    previous.autoExpanded === next.autoExpanded
  ) {
    return;
  }
  state.planPrefs.set(attemptId, next);
  emit();
}

/**
 * Reconciles one-time auto-expand / mid-run join collapse rules strictly per (threadId, attemptId).
 * Called from an effect so render stays pure and never mutates shared state.
 */
function observeAttemptPlan(
  threadId: string,
  projection: TaskProgressProjection | undefined,
  ready: boolean,
) {
  if (!ready) return;
  const state = ensureThread(threadId);
  const attemptId = projection?.attemptId;
  let changed = false;

  if (!attemptId || !projection || projection.placement !== "current" || !projection.hasPlan) {
    if (attemptId && !state.observedAttempts.has(attemptId)) {
      state.observedAttempts.add(attemptId);
    }
    if (!state.watchingLive) {
      state.watchingLive = true;
      changed = true;
    }
    if (changed) emit();
    return;
  }

  const firstSightOfAttempt = !state.observedAttempts.has(attemptId);
  const existing = state.planPrefs.get(attemptId);

  if (!existing) {
    if (!state.watchingLive && firstSightOfAttempt) {
      // Mid-run join / restart: plan was already present when thread opened -> default collapsed.
      state.observedAttempts.add(attemptId);
      state.watchingLive = true;
      state.planPrefs.set(attemptId, { open: false, manual: false, autoExpanded: true });
      emit();
      return;
    }
    // We were already watching this thread when the incomplete plan appeared.
    state.observedAttempts.add(attemptId);
    state.watchingLive = true;
    const autoExpand =
      !state.overviewHidden &&
      shouldAutoExpandPlan({
        viewingLive: true,
        alreadyAutoExpanded: false,
        hasManualPreference: false,
        projection,
      });
    state.planPrefs.set(attemptId, {
      open: autoExpand,
      manual: false,
      autoExpanded: autoExpand,
    });
    emit();
    return;
  }

  if (firstSightOfAttempt) state.observedAttempts.add(attemptId);
  if (!state.watchingLive) {
    state.watchingLive = true;
    changed = true;
  }
  if (
    !state.overviewHidden &&
    shouldAutoExpandPlan({
      viewingLive: true,
      alreadyAutoExpanded: existing.autoExpanded,
      hasManualPreference: existing.manual,
      projection,
    })
  ) {
    state.planPrefs.set(attemptId, {
      open: true,
      manual: false,
      autoExpanded: true,
    });
    changed = true;
  }
  if (changed) emit();
}

export function useTaskProgressDisclosure({
  threadId,
  projection,
  ready = true,
}: {
  threadId: string;
  projection: TaskProgressProjection | undefined;
  ready?: boolean | undefined;
}) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const state = threads.get(threadId);
  const attemptId = projection?.attemptId;
  const planPref = attemptId ? state?.planPrefs.get(attemptId) : undefined;
  const overviewHidden = state?.overviewHidden ?? false;
  const planOpen = Boolean(planPref?.open && (planPref.manual || !projection?.isAllCompleted));

  useEffect(() => {
    observeAttemptPlan(threadId, projection, ready);
  }, [threadId, projection, ready]);

  const setOverviewHidden = useCallback(
    (hidden: boolean, manual = true) => setThreadOverviewHidden(threadId, hidden, manual),
    [threadId],
  );

  const setPlanOpen = useCallback(
    (open: boolean) => {
      if (!attemptId) return;
      setAttemptPlanOpen(threadId, attemptId, open, true);
    },
    [threadId, attemptId],
  );

  return {
    overviewHidden,
    planOpen,
    setOverviewHidden,
    setPlanOpen,
  };
}
