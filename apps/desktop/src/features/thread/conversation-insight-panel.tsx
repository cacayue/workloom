import type { PendingRequest, ServerProvider, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { ArrowLeft, ChartNoAxesColumn, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ConversationInsightOverview } from "./conversation-insight-overview";
import { ConversationInsightRun } from "./conversation-insight-run";
import { InsightDetailScope } from "./insight-detail-popover";
import { projectRunReview, reviewHeading, runReviewModel, type ReviewExecution } from "./run-review-model";
import { useConversationInsights, type InsightsReader } from "./use-conversation-insights";
import type { ReviewPageReader } from "./use-run-review-page";

export type InsightView = { scope: "thread" } | { scope: "run"; runId: string };

type Props = {
  snapshot: ThreadSnapshotWithHistory; providers: readonly ServerProvider[];
  read: InsightsReader; readRun: ReviewPageReader; initial: InsightView;
  onReturn: () => void; onRequest: (item: PendingRequest) => void;
  onMember: (member: ReviewExecution["members"][number], source: HTMLButtonElement) => void;
};

export function ConversationInsightPanel(props: Props) {
  const { id, projectId } = props.snapshot.thread;
  return <OwnedInsightPanel key={JSON.stringify([projectId, id])} {...props} />;
}

function OwnedInsightPanel({ snapshot, providers, read, readRun, initial, onReturn, onRequest, onMember }: Props) {
  const { t } = useTranslation("workbench");
  const projection = useMemo(() => projectRunReview(snapshot), [snapshot]);
  const owner = { threadId: snapshot.thread.id, projectId: snapshot.thread.projectId };
  const reader = useConversationInsights(owner, read, String(snapshot.throughSeq), false);
  const [view, setView] = useState(initial);
  const [fromOverview, setFromOverview] = useState(false);
  const overviewReturn = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const scopeControl = useRef<HTMLDivElement>(null);
  const focusOnScopeChange = useRef(true);
  const latest = snapshot.runs.findLast(run => run.status !== "queued");
  const selected = view.scope === "run" ? view.runId : latest?.id;
  const round = projection.rounds.find(item => item.executions.some(execution => execution.run.id === selected));
  const execution = round?.executions.find(item => item.run.id === selected);

  useLayoutEffect(() => {
    if (!focusOnScopeChange.current) return;
    const source = overviewReturn.current;
    const destination = view.scope === "thread" && source?.isConnected ? source : back.current;
    destination?.focus({ preventScroll: true });
    focusOnScopeChange.current = false;
  }, [view.scope]);
  useLayoutEffect(() => {
    if (view.scope === "run" && reader.status === "unavailable") back.current?.focus({ preventScroll: true });
  }, [reader.status, view.scope]);

  const select = (runId: string) => setView({ scope: "run", runId });
  const openFromOverview = (runId: string, source: HTMLElement | null, moveFocus = true) => {
    overviewReturn.current = source;
    setFromOverview(true);
    focusOnScopeChange.current = moveFocus;
    select(runId);
  };
  const showOverview = (moveFocus: boolean) => {
    focusOnScopeChange.current = moveFocus;
    setView({ scope: "thread" });
  };
  return <aside aria-label={t("reviewTitle")} className="flex w-full min-w-0 flex-col border-l border-hairline bg-surface lg:w-[440px]">
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-hairline px-4 py-2">
      <h2 className="flex flex-1 items-center gap-2 text-page-title"><ChartNoAxesColumn aria-hidden="true" className="size-4" />{t("reviewTitle")}</h2>
      <Button ref={back} size="sm" data-insight-back="" onClick={view.scope === "run" && fromOverview ? () => showOverview(true) : onReturn}>
        <ArrowLeft aria-hidden="true" />{t(view.scope === "run" && fromOverview ? "reviewBackOverview"
          : view.scope === "run" ? "reviewBackMessage" : "reviewBackThread")}
      </Button>
      <Button size="iconSm" data-insight-close="" onClick={onReturn} aria-label={t("reviewClosePanel")}><X aria-hidden="true" /></Button>
    </header>
    <div ref={scopeControl} className="shrink-0 px-4 py-3">
      <SegmentedControl fullWidth value={view.scope} aria-label={t("reviewScope")}
        options={[{ value: "thread", label: t("reviewThread") }, { value: "run", label: t("reviewRun"), disabled: !execution }]}
        onValueChange={scope => {
          if (scope === view.scope) return;
          if (scope === "thread") showOverview(false);
          else if (execution) openFromOverview(execution.run.id, scopeControl.current?.querySelector('[role="radio"][aria-checked="true"]') ?? null, false);
        }} />
    </div>
    <div hidden={view.scope !== "thread"} className="min-h-0 flex-1 overflow-auto px-4 pb-4" data-overview-scroll="">
      <InsightDetailScope visible={view.scope === "thread"} authorized={reader.status !== "unavailable"}>
        <ConversationInsightOverview reader={reader} projection={projection} disconnected={false} choose={openFromOverview} startedAt={latest?.startedAt} />
      </InsightDetailScope>
    </div>
    {view.scope === "run" && <div className="min-h-0 flex-1 overflow-auto px-4 pb-4" data-run-scroll="">
      {execution && round && reader.status !== "unavailable" ? <>
        {round.executions.length > 1 && <fieldset aria-label={t("reviewExecutions")} className="mb-3 flex flex-wrap gap-1.5">
          {round.executions.map((item, index) => <Button key={item.run.id} size="xs" variant="outline" aria-pressed={item === execution}
            className="aria-pressed:bg-active" onClick={() => select(item.run.id)}>{t("reviewExecution", { order: index + 1 })}</Button>)}
        </fieldset>}
        <ConversationInsightRun key={execution.run.id} execution={execution} title={reviewHeading(round, t)}
          model={runReviewModel(execution.run, providers)} reader={reader} owner={owner} disconnected={false}
          read={read} readRun={readRun} revision={snapshot.throughSeq} onRequest={onRequest} onMember={onMember} />
      </>
        : <output className="text-secondary">{t("inspectUnavailable")}</output>}
    </div>}
  </aside>;
}
