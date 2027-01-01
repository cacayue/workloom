import type { ExecutionToolRef, PendingRequest, ServerProvider, ThreadExecutionOutcomes } from "@workloom/contracts";
import { ArrowLeft, ChartNoAxesColumn, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ConversationInsightOverview } from "./conversation-insight-overview";
import { ConversationInsightRun } from "./conversation-insight-run";
import { getRunExecutionOutcome } from "./execution-outcomes";
import { InsightDetailScope } from "./insight-detail-popover";
import { reviewHeading, runReviewModel, type projectRunReview, type ReviewExecution } from "./run-review-model";
import type { useConversationInsights, InsightsReader } from "./use-conversation-insights";
import type { ReviewPageReader } from "./use-run-review-page";

export type InsightView = { scope: "thread" } | { scope: "run"; runId: string };

type Projection = ReturnType<typeof projectRunReview>;
type Props = {
  owner: { threadId: string; projectId: string | null | undefined }; providers: readonly ServerProvider[];
  reader: ReturnType<typeof useConversationInsights>; read: InsightsReader; readRun: ReviewPageReader;
  view: InsightView; onViewChange: (view: InsightView) => void;
  progress: Projection | undefined;
  overview: Projection | undefined; round: Projection["rounds"][number] | undefined; execution: ReviewExecution | undefined;
  executionOutcomes?: ThreadExecutionOutcomes | undefined;
  highlightEvidenceId?: string | undefined;
  latestRunId?: string | undefined; latestStartedAt?: string | undefined; revision?: string | number | undefined;
  overviewFallback?: ReactNode; overviewPaging?: ReactNode; runFallback?: ReactNode;
  toolRead?: { loading: boolean; failed: boolean; retry: () => void } | undefined;
  disconnected?: boolean; visible?: boolean;
  onReturn: () => void; onRequest: (item: PendingRequest) => boolean;
  onLocateCall?: ((ref: ExecutionToolRef, evidenceId?: string) => boolean) | undefined;
  onMember?: ((member: ReviewExecution["members"][number], source: HTMLButtonElement, runId: string) => void) | undefined;
};

export function ConversationInsightPanel({ owner, providers, reader, read, readRun, view, onViewChange, progress, overview, round,
  execution, executionOutcomes, highlightEvidenceId, latestRunId, latestStartedAt, revision, overviewFallback, overviewPaging, runFallback, toolRead,
  disconnected = false, visible = true, onReturn, onRequest, onLocateCall, onMember }: Props) {
  const { t } = useTranslation("workbench");
  const [fromOverview, setFromOverview] = useState(false);
  const overviewReturn = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const scopeControl = useRef<HTMLDivElement>(null);
  const focusOnScopeChange = useRef(true);
  const authorized = reader.status !== "unavailable";

  useLayoutEffect(() => {
    if (!focusOnScopeChange.current) return;
    const source = overviewReturn.current;
    const destination = view.scope === "thread" && source?.isConnected ? source : back.current;
    destination?.focus({ preventScroll: true });
    focusOnScopeChange.current = false;
  }, [view.scope]);
  useLayoutEffect(() => {
    if (visible && !authorized) back.current?.focus({ preventScroll: true });
  }, [authorized, visible]);

  const select = (runId: string) => onViewChange({ scope: "run", runId });
  const openFromOverview = (runId: string, source: HTMLElement | null, moveFocus = true) => {
    overviewReturn.current = source;
    setFromOverview(true);
    focusOnScopeChange.current = moveFocus;
    select(runId);
  };
  const showOverview = (moveFocus: boolean) => {
    focusOnScopeChange.current = moveFocus;
    onViewChange({ scope: "thread" });
  };
  return <aside aria-label={t("reviewTitle")} className="flex min-h-0 w-full min-w-0 flex-1 flex-col bg-surface">
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-hairline px-4 py-2">
      <h2 className="flex flex-1 items-center gap-2 text-page-title"><ChartNoAxesColumn aria-hidden="true" className="size-4" />{t("reviewTitle")}</h2>
      <Button ref={back} size="sm" data-insight-back="" data-overlay-initial-focus=""
        onClick={view.scope === "run" && fromOverview ? () => showOverview(true) : onReturn}>
        <ArrowLeft aria-hidden="true" />{t(view.scope === "run" && fromOverview ? "reviewBackOverview"
          : view.scope === "run" ? "reviewBackMessage" : "reviewBackThread")}
      </Button>
      <Button size="iconSm" data-insight-close="" onClick={onReturn} aria-label={t("reviewClosePanel")}><X aria-hidden="true" /></Button>
    </header>
    <div ref={scopeControl} className="shrink-0 px-4 py-3">
      <SegmentedControl fullWidth value={view.scope} aria-label={t("reviewScope")}
        options={[{ value: "thread", label: t("reviewThread") }, { value: "run", label: t("reviewRun"), disabled: !authorized || !latestRunId }]}
        onValueChange={scope => {
          if (scope === view.scope) return;
          if (scope === "thread") showOverview(false);
          else if (latestRunId) openFromOverview(latestRunId, scopeControl.current?.querySelector('[role="radio"][aria-checked="true"]') ?? null, false);
        }} />
    </div>
    {disconnected && <output className="px-4 pb-2 text-meta text-secondary">{t("reviewDisconnected")}</output>}
    <div hidden={view.scope !== "thread"} className="min-h-0 flex-1 overflow-auto px-4 pb-4" data-overview-scroll="">
      {authorized ? <InsightDetailScope visible={visible && view.scope === "thread"}>
        <ConversationInsightOverview reader={reader} projection={overview} progress={progress} executionOutcomes={executionOutcomes} disconnected={disconnected} choose={openFromOverview}
          startedAt={latestStartedAt} recordsFallback={overviewFallback} paging={overviewPaging} />
      </InsightDetailScope> : <output className="text-secondary">{t("inspectUnavailable")}</output>}
    </div>
    {view.scope === "run" && <div className="min-h-0 flex-1 overflow-auto px-4 pb-4" data-run-scroll="">
      {execution && round && authorized ? <>
        {runFallback}
        {round.executions.length > 1 && <fieldset aria-label={t("reviewExecutions")} className="mb-3 flex flex-wrap gap-1.5">
          {round.executions.map((item, index) => <Button key={item.run.id} size="xs" variant="outline" aria-pressed={item === execution}
            className="aria-pressed:bg-active" onClick={() => select(item.run.id)}>{t("reviewExecution", { order: index + 1 })}</Button>)}
        </fieldset>}
        <ConversationInsightRun key={execution.run.id} execution={execution} title={reviewHeading(round, t)}
          model={runReviewModel(execution.run, providers)} reader={reader} owner={owner} disconnected={disconnected}
          read={read} readRun={readRun} revision={revision} visible={visible} toolRead={toolRead}
          runOutcome={getRunExecutionOutcome(executionOutcomes, execution.run.id)}
          initialHighlightEvidenceId={highlightEvidenceId}
          onLocateCall={onLocateCall} onRequest={onRequest} onMember={onMember} />
      </>
        : (authorized && runFallback) || <output className="text-secondary">{t("inspectUnavailable")}</output>}
    </div>}
  </aside>;
}
