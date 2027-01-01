import type { PendingRequest, RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { isDetailUnavailable } from "./thread-failure";
import { Button } from "@/components/ui/button";
import { RunReviewOutlet } from "@/lib/review-slots";
import { useRightPanelStore } from "@/stores/right-panel-store";
import { threads } from "./api";
import { DelegationContext } from "./delegation-context";
import { OriginalRun } from "./original-member";
import { originalMessage, type InspectionOrigin, type InspectionSource, type Locate } from "./run-evidence";
import { InspectionBody } from "./run-inspection";
import { LocateOriginal, OpenInspection } from "./run-inspection-context";
import type { MemberReading } from "./run-relationships";
import { ApprovalPreview } from "./runtime-request-card";
import { getRunExecutionOutcome } from "./execution-outcomes";
import { useThreadView } from "./thread-store";
import { RunTechnicalDetails } from "./turn-run-details";
import { useRunReviewPage } from "./use-run-review-page";

type Review = (target: RunDetailsQuery, page: RunDetailsPage | undefined) =>
  { message: string; hideDetails?: boolean; onReturn?: () => void } | undefined;

type Located = { source: InspectionSource; button: HTMLButtonElement };
type Session = { id: number; origin: InspectionOrigin; returnToReview: boolean; memberPane: HTMLElement | null; originals: readonly PendingRequest[] } &
  ({ kind: "reading" } | { kind: "original"; source: InspectionSource });

function focusOrigin({ origin, memberPane }: Session, inReview: boolean) {
  requestAnimationFrame(() => {
    const row = originalMessage(origin);
    const element = inReview && origin.button.checkVisibility() ? origin.button
      : memberPane && !memberPane.contains(row) ? memberPane.querySelector<HTMLElement>("[data-member-return]") : row;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest", behavior: "instant" });
  });
}

function InspectionReading({ target, revision, locate, reviewed, review, diagnostics }: {
  review?: Review | undefined;
  target: RunDetailsQuery; revision: string; locate?: Locate | undefined;
  reviewed?: ((page: RunDetailsPage | undefined) => void) | undefined;
  diagnostics?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const { page, status, reload } = useRunReviewPage(target, threads.runDetails, revision);
  const [reading, setReading] = useState<MemberReading>({ expanded: new Set() });
  const complete = status === "ready" && !page?.hasMore ? page : undefined;
  const result = review?.(target, complete);
  useLayoutEffect(() => {
    reviewed?.(complete);
  }, [complete, reviewed]);
  const sync = useEffectEvent(() => {
    if (!document.hidden && status !== "loading" && status !== "unavailable") reload();
  });
  useEffect(() => {
    const timer = window.setInterval(sync, 3000);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <>
    {status !== "loading" && result && <output className="block shrink-0 px-4 pt-3 text-ui sm:px-6">{result.message}</output>}
    {result?.hideDetails && page && status !== "loading" ? null : page && !result?.hideDetails && (page.entries.length > 0 || page.gaps.length > 0)
      ? <InspectionBody stable page={page} target={target} locate={locate} reading={reading} setReading={setReading} diagnostics={diagnostics} />
      : <output className="block px-4 py-4 sm:px-6">{t(status === "loading" ? "inspectReading" :
        status === "unavailable" ? "inspectUnavailable" : status === "error" ? "inspectError" :
        target.by === "command" || target.by === "input" ? "inspectNoRun" : "inspectEmpty")}</output>}
    {status === "error" || page?.hasMore || status === "ready" ? (
      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-hairline px-4 py-2 sm:px-6">
        {status === "error" && page && <output className="mr-auto text-secondary">{t("inspectError")}</output>}
        {page?.hasMore && <output className="mr-auto text-secondary">{t(status === "loading" ? "inspectReading" : "inspectPartial")}</output>}
        <Button size="sm" variant="outline" disabled={status === "loading"} onClick={reload}>
          {t(page?.hasMore && status !== "error" ? "inspectNext" : "inspectRetry")}
        </Button>
      </footer>
    ) : null}
  </>;
}

async function readLocatedRun(threadId: string, source: Exclude<InspectionSource, { kind: "member" }>, signal: AbortSignal) {
  try {
    if (source.kind === "approval" && await threads.runDetails({ by: "run", id: source.id, limit: 1 }, signal) === "unavailable") return null;
    // Verify that the referenced Run and attempt still belong to the open conversation.
    const snapshot = await threads.snapshot(threadId, signal, false);
    const run = snapshot.runs.find(item => item.id === source.id && item.threadId === threadId);
    if (snapshot.thread.id !== threadId || !run) return null;
    const attempts = snapshot.attempts.filter(item => item.runId === run.id);
    const executionOutcome = getRunExecutionOutcome(snapshot.executionOutcomes, run.id);
    if (source.kind === "run") return { run, attempts, requests: [], executionOutcome };
    if (!source.attemptId || !attempts.some(item => item.id === source.attemptId)) return null;
    return { run, attempts, executionOutcome, requests: snapshot.pendingRequests.filter(request =>
      request.kind === "approval" && request.attemptId === source.attemptId) };
  } catch (error) {
    if (isDetailUnavailable(error)) return null;
    throw error;
  }
}

function LocatedRun({ threadId, source, originals }: {
  threadId: string; source: Exclude<InspectionSource, { kind: "member" }>; originals: readonly PendingRequest[];
}) {
  const { t } = useTranslation("workbench");
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["inspection-source", threadId, source], queryFn: ({ signal }) => readLocatedRun(threadId, source, signal),
    gcTime: 0, retry: false, refetchOnWindowFocus: true,
    enabled: query => query.state.data !== null, refetchInterval: 3000,
  });
  if (!isError && data && source.kind === "run") {
    return <InspectionReading target={{ by: "run", id: data.run.id }} revision={data.run.status}
      diagnostics={<RunTechnicalDetails run={data.run} attempts={data.attempts} executionOutcome={data.executionOutcome} />} />;
  }
  const requests = source.kind === "approval" && originals.filter(request =>
    request.kind === "approval" && !!source.attemptId && request.attemptId === source.attemptId);
  return <div className="space-y-2 overflow-y-auto p-4">
    {isPending ? <output>{t("inspectReading")}</output> : isError ? <>
      <output>{t("inspectError")}</output>
      <Button variant="outline" onClick={() => void refetch()}>{t("inspectRetry")}</Button>
    </> : !data ? <output>{t("inspectUnavailable")}</output> : requests && requests.length ? requests.map(request =>
      <ApprovalPreview key={request.id} pending={data.requests} request={request} />)
      : <output>{t("inspectRequestUnavailable")}</output>}
  </div>;
}

function InspectionVisit({ threadId, revision, session, onBack, reviewed, review }: {
  review: Review | undefined;
  threadId: string | undefined; revision: string; session: Session; onBack: () => void;
  reviewed: (page: RunDetailsPage | undefined) => void;
}) {
  const { t } = useTranslation("workbench");
  const access = useContext(DelegationContext)?.originalMemberAccess;
  const threadView = useThreadView(threadId);
  const readingOutcome = session.kind === "reading" && session.origin.target.by === "run"
    ? getRunExecutionOutcome(threadView?.snapshot.executionOutcomes, session.origin.target.id)
    : undefined;
  const readingRun = session.kind === "reading" && session.origin.target.by === "run"
    ? threadView?.snapshot.runs.find(run => run.id === session.origin.target.id)
    : undefined;
  const readingAttempts = readingRun
    ? threadView?.snapshot.attempts.filter(attempt => attempt.runId === readingRun.id) ?? []
    : [];
  const [located, setLocated] = useState<Located>();
  const view = useRef<HTMLElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const source = session.kind === "original" ? session.source : located?.source;
  const returnHere = !!located || session.returnToReview;
  useLayoutEffect(() => {
    backButton.current?.focus({ preventScroll: true });
  }, [source]);
  function back() {
    if (!located) return onBack();
    setLocated(undefined);
    requestAnimationFrame(() => located.button.focus({ preventScroll: true }));
  }
  const title = source?.kind === "member" ? "inspectMember" : source?.kind === "approval" ? "inspectApproval" :
    source?.kind === "run" ? "inspectPrevious" : session.origin.target.by === "command" ? "inputCheck" :
    session.origin.target.by === "input" ? "inspectDelivery" : "inspectTimeline";
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    back();
  });
  useEffect(() => {
    const outlet = view.current?.parentElement;
    if (!outlet) return;
    outlet.addEventListener("keydown", escape);
    return () => outlet.removeEventListener("keydown", escape);
  }, []);
  return <section ref={view} data-inspection-view="" aria-label={t(title)} className="flex min-h-0 flex-1 flex-col">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 sm:px-6">
      <h2 className="font-medium">{t(title)}</h2>
      <Button ref={backButton} size="sm" variant="ghost" data-overlay-initial-focus onClick={back}>
        <ArrowLeft aria-hidden="true" />{t(returnHere ? "inspectBackToView" : "inspectBack")}
      </Button>
    </header>
    {session.kind === "reading" && <div hidden={!!source} className={source ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
      <InspectionReading target={session.origin.target} revision={revision} reviewed={reviewed} review={review}
        diagnostics={readingRun && readingOutcome ? <RunTechnicalDetails run={readingRun} attempts={readingAttempts} executionOutcome={readingOutcome} /> : undefined}
        locate={(source, button) => setLocated({ source, button })} />
    </div>}
    {source && (source.kind === "member" ? threadId === source.parentId && !access?.restricted.has(source.id)
      ? <OriginalRun source={source} onDenied={access?.revoke}>
        {run => <InspectionReading key={run.runId} target={{ by: "run", id: run.runId }} revision={run.status}
          diagnostics={<RunTechnicalDetails run={run} attempts={run.attempts} />} />}
      </OriginalRun> : <output className="p-4">{t("inspectUnavailable")}</output>
      : threadId && <LocatedRun threadId={threadId} source={source} originals={session.originals} />)}
  </section>;
}

function inspectionOpen(state: ReturnType<typeof useRightPanelStore.getState>, key: string) {
  const panel = state.byThreadId[key];
  const memberTabId = state.inspection?.memberTabId;
  return panel?.open && (memberTabId ? panel.activeTabId === memberTabId : panel.tabs.some(tab => tab.kind === "run-review"));
}

// Each conversation owns its read session and returns to its own message.
export function LiveRunInspection({ threadId, revision, children, requests, review }: {
  review?: Review;
  requests: readonly PendingRequest[];
  threadId: string | undefined; revision: string; children: ReactNode;
}) {
  const outlet = useContext(RunReviewOutlet);
  const key = outlet?.threadKey;
  const owner = useId();
  const inspection = useRightPanelStore(state => key !== undefined && state.inspection?.key === key &&
    state.inspection.owner === owner && inspectionOpen(state, key) ? state.inspection : null);
  const [session, setSession] = useState<Session>();
  const sequence = useRef(0);
  const last = useRef<RunDetailsPage | undefined>(undefined);
  const begin = (origin: InspectionOrigin, returnToReview: boolean, source?: InspectionSource) => {
    if (key === undefined) return;
    last.current = undefined;
    const shared = { id: ++sequence.current, origin, returnToReview, originals: requests,
      memberPane: origin.button.closest<HTMLElement>("[data-member-conversation]") };
    setSession(source ? { ...shared, kind: "original", source } : { ...shared, kind: "reading" });
    const store = useRightPanelStore.getState();
    const panel = store.byThreadId[key];
    const tab = shared.memberPane && panel?.tabs.find(item => item.id === panel.activeTabId);
    store.openInspection(key, owner, returnToReview, tab?.kind === "member" ? tab.id : undefined);
  };
  function report() {
    // Re-evaluate at return: a newer snapshot or another draft may now own the editor.
    if (session && last.current) review?.(session.origin.target, last.current)?.onReturn?.();
    last.current = undefined;
  }
  function finish() {
    if (!session || key === undefined) return;
    report();
    setSession(undefined);
    const panel = useRightPanelStore.getState();
    panel.endInspection(key, owner);
    if (!session.returnToReview && !inspection?.memberTabId) panel.setPanelOpen(key, false);
    focusOrigin(session, session.returnToReview);
  }
  const finishClosed = useEffectEvent(() => {
    if (!session || key === undefined) return;
    report();
    useRightPanelStore.getState().endInspection(key, owner);
    if (!session.memberPane) focusOrigin(session, false);
  });
  useEffect(() => useRightPanelStore.subscribe((state, before) => {
    if (key === undefined || before.inspection?.owner !== owner || state.inspection?.owner !== owner) return;
    if (!inspectionOpen(state, key)) finishClosed();
  }), [key, owner]);
  useLayoutEffect(() => () => {
    if (key !== undefined) useRightPanelStore.getState().endInspection(key, owner);
  }, [key, owner, threadId]);
  const node = outlet?.node;
  return <OpenInspection.Provider value={outlet ? begin : null}>
    <LocateOriginal.Provider value={outlet ? (source, origin) => begin(origin, true, source) : null}>
      {children}
      {inspection && session && node && node.dataset.reviewOwner === (inspection.memberTabId ? threadId : key) && createPortal(
        <InspectionVisit key={session.id} threadId={threadId} session={session} revision={revision} onBack={finish}
          review={review} reviewed={page => { last.current = page; }} />,
        node,
      )}
    </LocateOriginal.Provider>
  </OpenInspection.Provider>;
}
