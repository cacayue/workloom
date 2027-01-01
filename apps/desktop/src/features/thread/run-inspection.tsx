import { formatKnownErrorCode } from "./thread-failure";
import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { Activity, ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import { type Dispatch, type SetStateAction, useCallback, useContext, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { clock, facts, mergeInspectionPage, originalMessage, stageName, summary, type InspectionOrigin, type Locate } from "./run-evidence";
import { ContextHistory, MemberHistory, type MemberReading } from "./run-relationships";
import { RunTimeline } from "./run-timeline";
import { OpenInspection } from "./run-inspection-context";

type Trigger = { caption?: string; target: RunDetailsQuery; triggerRef?: Ref<HTMLButtonElement> };
type Props = {
  presentation?: "fixed" | { outlet: HTMLDivElement | null; dismissRef: RefObject<(() => void) | null> };
  onReviewed?: ((target: RunDetailsQuery, page: RunDetailsPage) => void) | undefined;
  onTrigger?: (button: HTMLButtonElement) => void;
  destinationRef?: RefObject<HTMLElement | null>;
  read: (query: RunDetailsQuery, signal: AbortSignal) => Promise<RunDetailsPage | "unavailable">;
  onLocate?: Locate;
} & (Trigger | {
  children: ReactNode;
  revision: string;
  locationRef: RefObject<HTMLButtonElement | null>;
  onBegin: (origin: InspectionOrigin) => void;
});
type View = "timeline" | "context" | "members";
type State = RunDetailsPage | "unavailable" | "error" | "loading";

const reasons = {
  measurement_disabled: "inspectDisabled", collaboration_incomplete: "inspectIncomplete",
  expired_or_missing: "inspectExpired", sync_gap: "inspectSyncGap", cursor_reset: "inspectCursorReset",
  transport_unresolved: "inspectTransport", unknown_before_upgrade: "inspectLegacy", legacy_continuity: "inspectLegacy",
  input_anchor_incomplete: "inspectAnchor", attempt_anchor_incomplete: "inspectAnchor", handoff_incomplete: "inspectAnchor",
} as const;

export function InspectionBody({ stable, page, target, locate, reading, setReading, diagnostics }: {
  stable: boolean; page: RunDetailsPage; target: RunDetailsQuery; locate: Locate | undefined; reading: MemberReading;
  setReading: Dispatch<SetStateAction<MemberReading>>;
  diagnostics?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const { t: errorText } = useTranslation("errors");
  const offsets = useRef<Partial<Record<View, number>>>({});
  const [view, setView] = useState<View>("timeline");
  const { status, tone, run, approval, last, observations, refusal, admission, attempts } = summary(page, target, t);
  const measurementOff = page.gaps.includes("measurement_disabled") && !observations.length
    && !page.timings.length && !page.clickToVisible.length;
  const reportedGaps = measurementOff
    ? page.gaps.filter(gap => gap !== "measurement_disabled" && gap !== "expired_or_missing")
    : page.gaps;
  const gaps = new Set(reportedGaps.map(gap => Object.hasOwn(reasons, gap) ? t(reasons[gap as keyof typeof reasons]) : t("inspectGap")));
  const runId = run?.id;
  const showViews = target.by !== "thread" && (!!run || observations.length > 0);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
      <div className="min-w-0 space-y-1">
        <h2 className="flex items-center gap-2 text-heading"><StatusDot tone={tone} />{status}</h2>
        {target.by !== "thread" && page.entries.length > 0 && <>
          <p className="text-meta text-secondary">{t("inspectAdmission")} · {t(admission === "accepted" ? "inspectAccepted"
            : admission === "rejected" ? "inspectRejected" : "usageUnknown")}</p>
          {run && !attempts.length && !page.hasMore && <p className="text-meta text-secondary">
            {t("inspectDispatch")} · {t(run.not_sent === 1 ? "attemptNotSent" : "usageUnknown")}
          </p>}
          {attempts.map((attempt, index) => {
            const dispatch = attempt.dispatch_kind === "notSent" ? "attemptNotSent"
              : attempt.dispatch_kind === "rejected" ? "attemptRejected"
              : attempt.observed === 1 ? "attemptIdentified"
              : attempt.loss_reason === "ackLost" ? "lossAckLost" : "usageUnknown";
            const terminal = attempt.native_outcome === "completed" ? "completed"
              : attempt.native_outcome === "failed" ? "runFailed"
              : attempt.native_outcome === "interrupted" ? "interrupted"
              : attempt.native_outcome === "cancelled" ? "cancelled" : "usageUnknown";
            return <p key={String(attempt.id)} className="text-meta text-secondary">
              {attempts.length > 1 && t("taskPlanAttemptTab", { index: index + 1 }) + " · "}
              {t("inspectDispatch")} · {t(dispatch)} / {t("providerTerminal")} · {t(terminal)}
            </p>;
          })}
        </>}
        {last && <p className="text-meta text-secondary">{t(page.hasMore ? "inspectLoadedLatest" : "inspectLatest", { stage: stageName(last.point.stage, t) })}
          {" · "}<code>{clock(last.point.receivedAtMs)}</code></p>}
        {!run && refusal && <p className="break-words text-meta text-secondary">
          {typeof refusal.reason === "string" && formatKnownErrorCode({ code: refusal.reason }, errorText)}
          {typeof refusal.observed_at_ms === "number" && <> · {t("inspectObserved")} <code>{clock(refusal.observed_at_ms)}</code></>}
        </p>}
      </div>
      {approval && locate && typeof runId === "string" &&
        <Button variant="outline" onClick={event => locate({ kind: "approval", id: runId,
          attemptId: typeof run?.wait_attempt_id === "string" ? run.wait_attempt_id : null }, event.currentTarget)}>
          {t("inspectApproval")} <ArrowUpRight aria-hidden="true" />
        </Button>}
    </div>
    {showViews && <div className="mt-4 px-4 sm:px-6">
      <SegmentedControl<View> aria-label={t("inspectViews")} value={view} onValueChange={setView} fullWidth
        options={[{ value: "timeline", label: t("inspectTimeline") }, { value: "context", label: t("inspectContext") },
          { value: "members", label: t("inspectMembers") }]} />
    </div>}
    <div key={view} ref={node => {
      if (stable && node) node.scrollTop = offsets.current[view] ?? 0;
    }} onScroll={event => { offsets.current[view] = event.currentTarget.scrollTop; }} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
      {gaps.size > 0 && <p className="break-words text-meta text-amber">{t("inspectGaps")} · {[...gaps].join(" · ")}</p>}
      {target.by === "thread" && facts(page, "run").map(item => {
        const id = item.id;
        return typeof id === "string" && <div className="flex flex-wrap items-center justify-between gap-1" key={id}>
          <code className="break-all text-meta">{id}</code>
          {locate && <Button size="xs" onClick={event => locate({ kind: "run", id }, event.currentTarget)}>{t("runDetails")} <ArrowUpRight aria-hidden="true" /></Button>}
        </div>;
      })}
      {showViews && (view === "timeline" ? (measurementOff
        ? <p className="text-body text-secondary">{t("reviewMeasurementOff")}</p>
        : <RunTimeline page={page} observations={observations} />)
        : view === "context" ? <ContextHistory page={page} locate={locate} />
        : <MemberHistory page={page} locate={locate} reading={reading} setReading={setReading} />)}
      {(run || !refusal) && <details className="text-meta text-secondary"><summary className="cursor-pointer">{t("reviewDiagnostics")}</summary>
        <div className="mt-1 space-y-1 break-all">{diagnostics ?? <p>
        {run || target.by === "run" ? t("runIdLabel") : t(target.by === "input" ? "inspectInput" : target.by === "thread" ? "inspectThread" : "inspectCommand")} <code>{run?.id ?? target.id}</code>
        </p>}</div>
      </details>}
    </div>
  </>;
}

export function InspectionAction({ target, triggerRef, caption, returnFocusRef, onInspect, returnToReview = false }: Trigger & {
  returnToReview?: boolean;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
  onInspect?: () => void;
}) {
  const open = useContext(OpenInspection);
  const { t } = useTranslation("workbench");
  const { by, id } = target;
  // The queue can disappear just after focus returns, if the thread stream trails the detail query.
  const followDispatch = useCallback((button: HTMLButtonElement | null) => {
    if (!button || by !== "input") return;
    return () => {
      if (document.activeElement !== button) return;
      queueMicrotask(() => {
        if (document.activeElement === document.body) originalMessage({ target: { by, id }, button })?.focus();
      });
    };
  }, [by, id]);
  const compact = !caption && target.by !== "run";
  const label = caption ?? t(compact ? "inspectInspect" : "inspectTimeline");
  return open && <Button ref={triggerRef ?? followDispatch} size={compact ? "iconSm" : "sm"} variant={compact ? "ghost" : "outline"}
    className="font-sans" aria-label={label} title={label} onClick={event => {
      onInspect?.();
      open({ target, button: returnFocusRef?.current ?? event.currentTarget }, returnToReview);
    }}>
    <Activity className="size-3.5" aria-hidden="true" />{!compact && label}
  </Button>;
}

function InspectionEntry(props: Props) {
  const { t } = useTranslation("workbench");
  const [reading, setReading] = useState<MemberReading>({ expanded: new Set() });
  const [target, setTarget] = useState<RunDetailsQuery>();
  const [state, setState] = useState<State>("loading");
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const origin = useRef<InspectionOrigin | null>(null);
  const previous = useRef<RunDetailsPage | undefined>(undefined);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const page = typeof state === "object" ? state : undefined;
  const revision = "revision" in props ? props.revision : undefined;
  const live = revision !== undefined && state !== "unavailable" && !!target;

  function close() {
    if (!refreshFailed && target && page && !page.hasMore && !loading) props.onReviewed?.(target, page);
    request.current?.abort();
    request.current = null;
    previous.current = undefined;
    setTarget(undefined);
    setState("loading");
    setLoading(false);
  }

  function finalFocus() {
    const link = props.destinationRef?.current ?? ("locationRef" in props ? props.locationRef.current : null);
    const element = link ?? (origin.current && originalMessage(origin.current));
    element?.scrollIntoView({ block: "nearest" });
    return element;
  }

  async function load(query: RunDetailsQuery) {
    if (request.current) return;
    const current = new AbortController();
    request.current = current;
    setLoading(true);
    const last = previous.current;
    if (!last) setState("loading");
    try {
      const next = await props.read(last ? { ...query, cursor: last.cursor } : query, current.signal);
      if (current.signal.aborted) return;
      previous.current = next === "unavailable" ? undefined : mergeInspectionPage(last, next);
      setRefreshFailed(false);
      setState(previous.current ?? "unavailable");
    } catch {
      if (current.signal.aborted) return;
      if (last?.entries.length) setRefreshFailed(true);
      else setState("error");
    } finally {
      if (!current.signal.aborted) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => () => request.current?.abort(), []);
  const refresh = useEffectEvent(() => {
    if (target && state !== "unavailable" && !document.hidden) void load(target);
  });
  useEffect(() => {
    if (revision === undefined) return;
    let current = true;
    queueMicrotask(() => { if (current) refresh(); });
    return () => { current = false; };
  }, [revision]);
  // A member read, a new measurement or a permission change need not advance the thread sequence.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(refresh, 3000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [live]);

  const side = typeof props.presentation === "object";
  function dismiss() {
    close();
    requestAnimationFrame(() => finalFocus()?.focus({ preventScroll: true }));
  }
  useImperativeHandle(typeof props.presentation === "object" && target ? props.presentation.dismissRef : null,
    () => dismiss);
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    dismiss();
  });
  useEffect(() => {
    if (!side || !target) return;
    const listener = (event: KeyboardEvent) => escape(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [side, target]);
  const focusPanel = useCallback((panel: HTMLElement | null) => panel?.focus({ preventScroll: true }), []);
  const contents = <>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-4 py-2.5 sm:px-6">
        {props.presentation === "fixed" ? <DialogTitle className="text-page-title">{t("runDetails")}</DialogTitle>
          : <h1 className="text-page-title">{t("runDetails")}</h1>}
        <div className="flex items-center gap-1">
          {target && page && !page.hasMore && <Button size="icon" aria-label={t("inspectRetry")} title={t("inspectRetry")}
            disabled={loading} onClick={() => void load(target)}><RefreshCw aria-hidden="true" /></Button>}
          {side ? <Button size="sm" onClick={dismiss}><ArrowLeft aria-hidden="true" />{t("inspectBack")}</Button>
            : <DialogClose render={<Button size="sm" />}><ArrowLeft aria-hidden="true" />{t("inspectBack")}</DialogClose>}
        </div>
      </header>
      {page && refreshFailed && <output className="px-4 py-2 text-xs text-amber">{t("inspectError")}</output>}
      {target && page && (page.entries.length > 0 || page.gaps.length > 0) ?
        <InspectionBody key={JSON.stringify([target.by, target.id])} stable={!!props.presentation} reading={reading} setReading={setReading} target={target} page={page} locate={props.onLocate && ((source, button) => { close(); props.onLocate?.(source, button); })} /> :
        <div className="flex flex-col items-center gap-4 px-4 py-12 text-body text-secondary">
          <output>{state === "loading" ? t("inspectReading") : state === "error" ? t("inspectError") :
            state === "unavailable" ? t("inspectUnavailable") : t("inspectEmpty")}</output>
          {target && state === "error" && <Button variant="outline" onClick={() => void load(target)}>{t("inspectRetry")}</Button>}
        </div>}
      {target && page?.hasMore && <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-hairline px-4 py-2 text-meta text-secondary sm:px-6">
        <output>{t(loading ? "inspectReading" : "inspectPartial")}</output>
        <Button variant="outline" disabled={loading} onClick={() => void load(target)}>{t("inspectNext")}</Button>
      </footer>}
  </>;

  return <OpenInspection.Provider value={from => {
    if (origin.current?.target.by !== from.target.by || origin.current.target.id !== from.target.id) {
      request.current?.abort();
      request.current = null;
      previous.current = undefined;
      setRefreshFailed(false);
      setReading({ expanded: new Set() });
    }
    origin.current = from;
    props.onTrigger?.(from.button);
    if ("onBegin" in props) props.onBegin(from);
    setTarget(from.target);
    void load(from.target);
  }}>
    {"children" in props ? props.children : <InspectionAction {...props} />}
    {typeof props.presentation === "object" ? target && props.presentation.outlet && createPortal(
      <aside ref={focusPanel} tabIndex={-1} aria-label={t("runDetails")}
        className="flex h-full min-w-0 flex-col overflow-hidden border-l border-hairline bg-surface text-primary">
        {contents}
      </aside>, props.presentation.outlet,
    ) : <Dialog open={!!target} onOpenChange={next => { if (!next) close(); }} finalFocus={finalFocus}
      title={t("runDetails")} size="lg" chrome={props.presentation === "fixed" ? "inspection" : "centered"}>
      {contents}
    </Dialog>}
  </OpenInspection.Provider>;
}

export function RunInspection(props: Props) {
  return <InspectionEntry key={"target" in props ? JSON.stringify([props.target.by, props.target.id]) : "conversation"} {...props} />;
}
