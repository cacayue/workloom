import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { Activity, ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import { useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { clock, facts, stageName, summary, type Locate } from "./run-evidence";
import { ContextHistory, MemberHistory } from "./run-relationships";
import { RunTimeline } from "./run-timeline";

type Props = {
  target: RunDetailsQuery;
  read: (query: RunDetailsQuery) => Promise<RunDetailsPage | "unavailable">;
  onLocate?: Locate;
  triggerRef?: Ref<HTMLButtonElement>;
};
type View = "timeline" | "context" | "members";
type State = RunDetailsPage | "unavailable" | "error" | "loading";

const reasons = {
  measurement_disabled: "inspectDisabled", collaboration_incomplete: "inspectIncomplete",
  expired_or_missing: "inspectExpired", sync_gap: "inspectSyncGap", cursor_reset: "inspectCursorReset",
  transport_unresolved: "inspectTransport", unknown_before_upgrade: "inspectLegacy", legacy_continuity: "inspectLegacy",
  input_anchor_incomplete: "inspectAnchor", attempt_anchor_incomplete: "inspectAnchor", handoff_incomplete: "inspectAnchor",
} as const;

function InspectionBody({ page, target, locate }: {
  page: RunDetailsPage; target: RunDetailsQuery; locate: Locate | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [view, setView] = useState<View>("timeline");
  const { status, tone, run, approval, last, observations, refusal } = summary(page, target, t);
  const gaps = new Set(page.gaps.map(gap => Object.hasOwn(reasons, gap) ? t(reasons[gap as keyof typeof reasons]) : t("inspectGap")));
  const runId = run?.id;
  const showViews = target.by !== "thread" && (!!run || observations.length > 0);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
      <div className="min-w-0 space-y-1">
        <h2 className="flex items-center gap-2 text-heading"><StatusDot tone={tone} />{status}</h2>
        {last && <p className="text-meta text-secondary">{t(page.hasMore ? "inspectLoadedLatest" : "inspectLatest", { stage: stageName(last.point.stage, t) })}
          {" · "}<code>{clock(last.point.receivedAtMs)}</code></p>}
        {!run && refusal && <p className="break-words text-meta text-secondary">
          {refusal.reason === "Runtime:ModelUnavailable" ? t("modelUnavailable") : <code>{refusal.reason}</code>}
          {typeof refusal.observed_at_ms === "number" && <> · {t("inspectObserved")} <code>{clock(refusal.observed_at_ms)}</code></>}
        </p>}
      </div>
      {approval && locate && typeof runId === "string" &&
        <Button variant="outline" onClick={() => locate({ kind: "approval", id: runId })}>
          {t("inspectApproval")} <ArrowUpRight aria-hidden="true" />
        </Button>}
    </div>
    {showViews && <div className="mt-4 px-4 sm:px-6">
      <SegmentedControl<View> aria-label={t("inspectViews")} value={view} onValueChange={setView} fullWidth
        options={[{ value: "timeline", label: t("inspectTimeline") }, { value: "context", label: t("inspectContext") },
          { value: "members", label: t("inspectMembers") }]} />
    </div>}
    <div key={view} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
      {gaps.size > 0 && <p className="break-words text-meta text-amber">{t("inspectGaps")} · {[...gaps].join(" · ")}</p>}
      {target.by === "thread" && facts(page, "run").map(item => {
        const id = item.id;
        return typeof id === "string" && <div className="flex flex-wrap items-center justify-between gap-1" key={id}>
          <code className="break-all text-meta">{id}</code>
          {locate && <Button size="xs" onClick={() => locate({ kind: "run", id })}>{t("runDetails")} <ArrowUpRight aria-hidden="true" /></Button>}
        </div>;
      })}
      {showViews && (view === "timeline" ? <RunTimeline page={page} observations={observations} />
        : view === "context" ? <ContextHistory page={page} locate={locate} />
        : <MemberHistory page={page} locate={locate} />)}
      {(run || !refusal) && <p className="break-all text-meta text-secondary">
        {run || target.by === "run" ? t("runIdLabel") : t(target.by === "input" ? "inspectInput" : target.by === "thread" ? "inspectThread" : "inspectCommand")} <code>{run?.id ?? target.id}</code>
      </p>}
    </div>
  </>;
}

function InspectionEntry({ target, read, onLocate, triggerRef }: Props) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>("loading");
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const page = typeof state === "object" ? state : undefined;
  const compact = target.by !== "run";
  const label = t(compact ? "inspectInspect" : "inspectTimeline");

  function close() {
    request.current++;
    setOpen(false);
    setState("loading");
    setLoading(false);
  }

  async function load() {
    const current = ++request.current;
    setLoading(true);
    if (!page) setState("loading");
    try {
      const next = await read(page ? { ...target, cursor: page.cursor } : target);
      if (current !== request.current) return;
      if (next === "unavailable" || next.mode === "replace" || !page) setState(next);
      else {
        const entries = new Map(page.entries.map(e => [e.key, e]));
        for (const entry of next.entries) entries.set(entry.key, entry);
        setState({ ...next, entries: [...entries.values()] });
      }
    } catch {
      if (current === request.current) setState("error");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  return <>
    <Button ref={triggerRef} size={compact ? "iconSm" : "sm"} variant={compact ? "ghost" : "outline"}
      className="font-sans" aria-label={label} title={label} onClick={() => { setOpen(true); void load(); }}>
      <Activity className="size-3.5" aria-hidden="true" />{!compact && label}
    </Button>
    <Dialog open={open} onOpenChange={next => { if (!next) close(); }} title={t("runDetails")} size="lg" chrome="centered">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-4 py-2.5 sm:px-6">
        <h1 className="text-page-title">{t("runDetails")}</h1>
        <div className="flex items-center gap-1">
          {page && !page.hasMore && <Button size="icon" aria-label={t("inspectRetry")} title={t("inspectRetry")}
            disabled={loading} onClick={() => void load()}><RefreshCw aria-hidden="true" /></Button>}
          <DialogClose render={<Button size="sm" />}><ArrowLeft aria-hidden="true" />{t("inspectBack")}</DialogClose>
        </div>
      </header>
      {page && (page.entries.length > 0 || page.gaps.length > 0) ?
        <InspectionBody target={target} page={page} locate={onLocate && (source => { close(); onLocate(source); })} /> :
        <div className="flex flex-col items-center gap-4 px-4 py-12 text-body text-secondary">
          <output>{state === "loading" ? t("inspectReading") : state === "error" ? t("inspectError") :
            state === "unavailable" ? t("inspectUnavailable") : t("inspectEmpty")}</output>
          {state === "error" && <Button variant="outline" onClick={() => void load()}>{t("inspectRetry")}</Button>}
        </div>}
      {page?.hasMore && <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-hairline px-4 py-2 text-meta text-secondary sm:px-6">
        <output>{t(loading ? "inspectReading" : "inspectPartial")}</output>
        <Button variant="outline" disabled={loading} onClick={() => void load()}>{t("inspectNext")}</Button>
      </footer>}
    </Dialog>
  </>;
}

export function RunInspection(props: Props) {
  return <InspectionEntry key={JSON.stringify([props.target.by, props.target.id])} {...props} />;
}
