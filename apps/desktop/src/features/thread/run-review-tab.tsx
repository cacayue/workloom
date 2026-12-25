import type { TFunction } from "i18next";
import type { ReactNode, Ref } from "react";
import { useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { CopyText } from "./code-block";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { Ellipsis, Activity, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { UsageAggregate, ThreadToolCall, Run, RunDetailsPage, RunDetailsQuery, PendingRequest } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/badge";
import { ContextChange, ContextEvolution, type Composition } from "./run-context-composition";
import { clock, elapsed, facts, stageName, summary, type InspectionSource, type Observation } from "./run-evidence";
import { InspectionAction } from "./run-inspection";
import { RunReviewActivity } from "./run-review-activity";
import { actionLabel } from "./review-actions";
import type { ReviewActivity, ReviewExecution } from "./run-review-model";
import { useRunReviewPage, type ReviewPageReader } from "./use-run-review-page";
import { WindowReading } from "./run-insight-readings";
import type { ReviewWindow } from "./run-insight-model";

export type ReviewTurn = {
  tasks?: ReviewExecution["members"];
  topic?: string; busy?: string[]; reply?: string;
  calls?: readonly ThreadToolCall[];
  run: Run; model: string; question: string;
  target: RunDetailsQuery;
  read: ReviewPageReader;
  activity?: readonly ReviewActivity[] | undefined;
  revision?: string | number | undefined;
  pending?: readonly PendingRequest[] | undefined;
  approval?: string | undefined;
  capacity?: number | undefined;
  composition?: Composition | undefined;
  usage?: UsageAggregate | undefined;
  context?: string | undefined;
  members?: number | undefined;
  tools?: number | undefined;
};

const labels: Record<string, string> = {
  compose: "组装上下文", generate: "生成回答", review: "读取记录",
  compaction: "压缩上下文", dispatch: "发送请求", tool: "调用工具", approval: "等待审批",
  activity: "开始响应", first_text: "首段正文", settlement: "保存结果", dispatch_failed: "发送失败",
};

function Trace({ events, runWaiting }: { events: Observation[]; runWaiting: boolean }) {
  const { t } = useTranslation("workbench");
  const ordered = events.map(event => ({ event, at: event.point.monotonicMs }))
    .sort((a, b) => a.at - b.at);
  const origin = ordered[0]!.at;
  const limit = ordered.at(-1)!.at;
  const scale = Math.max(1, limit - origin);
  const spans = new Map<string, Observation>();
  const identity = (e: Observation) => [e.point.generation, e.point.source, e.point.attemptId, e.point.stage, e.point.spanId].join(":");
  for (const { event } of ordered) {
    if (event.point.edge === "end") spans.set(identity(event), event);
  }
  const starts = new Set(ordered.filter(({ event }) => event.point.edge === "start").map(({ event }) => identity(event)));
  const intervals = ordered.flatMap(({event, at}) => {
    const duration = event.point.edge === "start" ? spans.get(identity(event))?.durationMs : undefined;
    return duration ? [{ at, end: at + duration }] : [];
  });
  const overlaps = intervals.some((interval, i) => i > 0 && intervals[i - 1]!.end > interval.at);
  return <section aria-label="执行轨迹" className="py-4">
    <div className="mb-3 flex items-center justify-between">
      <h3 className="font-medium">执行轨迹</h3>
      <span className="text-meta tabular-nums text-secondary">{clock(ordered[0]!.event.point.receivedAtMs)} – {clock(ordered.at(-1)!.event.point.receivedAtMs)}</span>
    </div>
    <div className="grid grid-cols-[6rem_1fr_4rem] gap-2 text-meta text-secondary">
      <span>阶段</span><span className="flex justify-between"><span>0 s</span><span>{elapsed(limit - origin)}</span></span>
      <span className="text-right">耗时</span>
    </div>
    <ol className="mt-1">
      {ordered.map(({ event, at }) => {
        const { point, key } = event;
        if (point.edge === "end" && starts.has(identity(event))) return null;
        const finish = point.edge === "start" ? spans.get(identity(event)) : undefined;
        const duration = finish?.evidence === "measured" ? finish.durationMs : undefined;
        const waiting = point.stage === "approval" || point.stage === "user_input" || point.stage === "member_wait";
        const color = waiting ? "bg-amber" : point.stage === "tool" || point.stage === "generate" ? "bg-sage" : point.stage === "dispatch_failed" ? "bg-danger" : "bg-secondary";
        const label = labels[point.stage] ?? stageName(point.stage, t);
        return <li key={key}>
          <details className="group">
            <summary className="grid cursor-pointer grid-cols-[6rem_1fr_4rem] items-center gap-2 rounded-sm py-2 text-body hover:bg-hover">
              <span className="flex items-center gap-1"><ChevronRight className="size-3 shrink-0 text-secondary group-open:rotate-90" />{label}</span>
              <span aria-hidden="true" className="relative h-2 rounded-sm bg-subtle">
                <span className={"absolute h-2 min-w-0.5 rounded-sm " + color}
                  style={{ left: "min(" + (at - origin) / scale * 100 + "%, calc(100% - 2px))", width: duration === undefined ? 2 : Math.min(duration, limit - at) / scale * 100 + "%" }} />
              </span>
              <span className="text-right text-meta tabular-nums">{duration !== undefined ? elapsed(duration) : point.edge === "point" ? "瞬时" : point.stage === "approval" && runWaiting ? "等待中" : "记录不全"}</span>
            </summary>
            <p className="mb-2 ml-4 text-meta tabular-nums text-secondary">
              {point.edge === "end" ? "结束于 " : ""}{clock(point.sourceAtMs ?? point.receivedAtMs)}{finish && " — " + clock(finish.point.sourceAtMs ?? finish.point.receivedAtMs)}
              {" · "}{point.source === "provider" ? "执行器" : "运行服务"}
            </p>
          </details>
        </li>;
      })}
    </ol>
    {overlaps && <p className="mt-2 text-meta text-secondary">同一时间段内的操作可能重叠，耗时不累加。</p>}
  </section>;
}

function Evidence({ page, target, context, record }: { page: RunDetailsPage; target: RunDetailsQuery; context: ReactNode; record: Run }) {
  const { t } = useTranslation("workbench");
  const { observations, run } = summary(page, target, t);
  const input = facts(page, "input").find(row => row.id === run?.input_id);

  const groups = new Map<string, Observation[]>();
  for (const item of observations) {
    const { generation, source, runId } = item.point;
    if (source !== "runtime" && source !== "provider") continue;
    if (runId && runId !== record.id) continue;
    const group = groups.get(generation) ?? [];
    group.push(item);
    groups.set(generation, group);
  }
  return <div className="divide-y divide-hairline border-t border-hairline">
    {groups.size ? Array.from(groups, ([generation, events]) =>
      <Trace key={generation} events={events} runWaiting={run?.status === "running" && run.wait_kind === "approval"} />) : <section className="space-y-2 py-4">
      <h3 className="font-medium">{t("reviewRecords")}</h3>
      {"startedAt" in record && record.startedAt && <p>开始运行　{clock(record.startedAt)}</p>}
      {input && <p>{input.delivery === "delivered" ? "消息已送达执行器" : input.delivery === "rejected" ? "消息未送达" : "等待确认送达"}</p>}
      {"finishedAt" in record && <p>运行结束　{clock(record.finishedAt)}</p>}
    </section>}
    {page.hasMore && <p className="py-2 text-secondary">仅显示已加载的记录。</p>}
    <Continuity page={page} record={record} context={context} />
  </div>;
}

type MemberSource = Extract<InspectionSource, { kind: "member" }>;

function Continuity({ page, record, context, onMember, tasks }: {
  tasks?: ReviewExecution["members"] | undefined;
  page: RunDetailsPage; record: Run; context: ReactNode;
  onMember?: ((source: MemberSource, button: HTMLButtonElement) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const members = facts(page, "delegation");
  const handoff = facts(page, "continuity").find(row => row.run_id === record.id && row.marker_kind === "context_handoff");
  const compacted = facts(page, "continuity").some(row => row.run_id === record.id && row.marker_kind === "context_compaction" && row.phase === "completed");
  return <>
    {context ?? ((compacted || handoff) && <p className="py-3 text-secondary">
      {compacted ? t("reviewContinuityCompacted") : handoff?.session_reused === 1 ? t("reviewContinuityReused") : t("reviewContinuityUpdated")}
    </p>)}
    {!!members.length && <details className="py-3">
      <summary className="cursor-pointer marker:text-secondary">{t("reviewMembers", { count: members.length })}</summary>
      {members.map((member, index) => {
        const result = facts(page, "collaborationRun").find(row => row.id === member.bound_run_id);
        const source = typeof member.id === "string" && typeof member.parent_thread_id === "string" &&
          typeof member.child_thread_id === "string" ? {
            kind: "member" as const, delegationId: member.id, parentId: member.parent_thread_id, id: member.child_thread_id,
            runId: typeof member.bound_run_id === "string" ? member.bound_run_id : null,
            attemptId: typeof member.bound_attempt_id === "string" ? member.bound_attempt_id : null,
          } : undefined;
        const task = tasks?.find(item => item.id === member.id && item.parentThreadId === record.threadId
          && item.childThreadId === member.child_thread_id && item.boundRunId === member.bound_run_id);
        return <div key={String(member.id)} className="mt-3">
          <p className="flex justify-between"><span>{task?.title ?? (typeof member.title === "string" ? member.title : t("reviewMember", { order: index + 1 }))}</span>
            {member.status === "running" ? <span className="text-secondary">{t("running")}</span> : member.status === "completed" && <span className="text-sage">{t("completed")}</span>}</p>
          <p className="text-meta text-secondary">{[
            typeof result?.elapsed_ms === "number" && elapsed(result.elapsed_ms),
            typeof result?.total_tokens === "number" && result.total_tokens + " Token",
            member.consume_count ? t("reviewResultUsed") : member.read_count ? t("reviewResultRead") : t("reviewResultNotRead"),
          ].filter(Boolean).join(" · ")}</p>
          {source?.parentId === record.threadId && onMember && <Button size="xs" onClick={event => onMember(source, event.currentTarget)}>{t("reviewOpenMember")}</Button>}
        </div>;
      })}
    </details>}
  </>;
}

type ReviewHeader = Pick<ReviewTurn, "run" | "model" | "approval" | "pending" | "usage" | "tools" | "calls">;

function presentation({ run, approval, pending }: ReviewHeader, t: TFunction<"workbench">) {
  const waiting = approval || pending?.some(request => request.kind === "approval");
  const failed = run.status === "failed";
  const status = t(waiting ? "phaseWaitingApproval" : pending?.length ? "phaseWaitingAnswer" : failed ? "runFailed" : run.status === "succeeded" ? "reviewRunDone" : run.status === "cancelled" ? "cancelled" : run.status === "queued" ? "queued" : "running");
  const began = "startedAt" in run && run.startedAt;
  const duration = "finishedAt" in run && began ? elapsed(Date.parse(run.finishedAt) - Date.parse(began)) : undefined;
  const time = clock(began || run.createdAt).slice(0, 8);
  const dot = <StatusDot tone={failed ? "danger" : waiting ? "amber" : run.status === "succeeded" ? "sage" : "muted"} />;
  return { dot, status, duration, time };
}

export function RunReviewSummary({ turn, onOpen, buttonRef }: {
  turn: ReviewHeader; onOpen: (button: HTMLButtonElement) => void; buttonRef?: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation("workbench");
  const { model, usage, tools, approval, run, pending } = turn;
  if (!("finishedAt" in run)) return null;
  const summary = [...new Set(turn.calls?.map(call => actionLabel(call, t)))].slice(0, 2).join(" · ");
  const { dot, status, duration } = presentation(turn, t);
  return <Button ref={buttonRef} data-review="" variant="outline" className="h-auto w-60 max-w-full flex-col items-stretch gap-0 rounded-lg bg-surface p-0 text-left" onClick={event => {
    onOpen(event.currentTarget);
  }}>
    <span className="flex items-center gap-2 border-b border-hairline px-3 py-2 text-primary">
      <Activity className="size-4" />{t("runDetails")}<ChevronRight className="ml-auto size-4 text-secondary" />
    </span>
    <span className="flex items-center gap-2 px-3 pt-3 text-body text-primary">
      {dot}{status}<span className="ml-auto font-medium tabular-nums">{duration}</span>
    </span>
    <span className="flex items-center justify-between gap-2 px-3 pb-3 pt-1 text-meta text-secondary">
      <span className="truncate">{approval ?? pending?.find(request => request.kind === "approval")?.prompt ?? (run.status === "failed" ? run.error.message : summary || model)}</span>
    </span>
    {(usage || !!tools) && <span className="flex justify-between gap-2 border-t border-hairline px-3 py-2 text-meta text-secondary">
      <span className="truncate">{usage?.totalTokens != null ? usage.totalTokens.toLocaleString() + " Token" : summary && model}</span>{tools ? <span className="shrink-0">{t("reviewToolCount", { count: tools })}</span> : null}
    </span>}
  </Button>;
}

export function RunReviewDetail({ turn, previous, onLocate, onMember, toolReadFailed, retryTools, usageDetails }: {
  turn: ReviewTurn; previous?: Composition | undefined; onLocate?: ((request: PendingRequest) => void) | undefined;
  onMember?: ((source: MemberSource, button: HTMLButtonElement) => void) | undefined;
  toolReadFailed?: boolean;
  retryTools?: (() => void) | undefined;
  usageDetails?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const { run, question, model, target, read, approval, usage, activity, pending } = turn;
  const waiting = approval ?? pending?.find(request => request.kind === "approval")?.prompt;
  const { dot, status, duration } = presentation(turn, t);
  const { page: evidence, status: readStatus, reload } = useRunReviewPage(target, read, turn.revision);
  const heading = useRef<HTMLHeadingElement>(null);
  const moreActions = useRef<HTMLButtonElement>(null);
  const openingInspection = useRef(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const readAgain = () => {
    heading.current?.focus({ preventScroll: true });
    reload();
  };
  const context = turn.composition ? <ContextChange data={turn.composition} previous={previous} /> : null;
  const interrupted = evidence?.gaps.some(gap => gap === "sync_gap" || gap === "cursor_reset");
  const diagnostics = [
    [t("reviewRunId"), run.id], [t("reviewInputId"), run.inputId], [t("reviewModel"), model],
    [t("reviewCreated"), clock(run.createdAt)], [t("reviewDirectory"), run.firstContext?.checkout?.root],
    [t("reviewBranch"), run.firstContext?.checkout?.branch],
    ...(evidence ? facts(evidence, "attempt").map(item => [t("reviewAttemptId"), item.id]) : []),
  ].filter(([, value]) => value != null);
  const diagnosticText = diagnostics.map(([label, value]) => label + ": " + value).join("\n");
  return <div>
    <section className="pb-4">
      <div className="flex items-center gap-2">
        {dot}<h3 ref={heading} tabIndex={-1} className="flex-1 text-page-title">{waiting ? t("reviewAwaitApproval") : status}</h3>
        <span className="text-page-title tabular-nums">{duration}</span>
      <Popover.Root open={actionsOpen} onOpenChange={open => {
        if (open) openingInspection.current = false;
        setActionsOpen(open);
      }}>
        <Popover.Trigger ref={moreActions} render={<Button size="iconSm" aria-label={t("reviewMoreActions")} />}><Ellipsis /></Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner align="end" sideOffset={6} className="z-50">
            <Popover.Popup finalFocus={() => !openingInspection.current}
              className={popoverSurfaceClass("w-72 max-w-[90vw] space-y-1 p-2 text-body")}>
                <div><CopyText text={[question, status, duration, model].filter(Boolean).join(" · ")} label={t("reviewCopySummary")} showLabel /></div>
                <div><CopyText text={diagnosticText} label={t("reviewCopyDiagnostics")} showLabel /></div>
                <details className="max-h-64 overflow-auto border-t border-hairline p-2">
                  <summary className="cursor-pointer">{t("reviewDiagnostics")}</summary>
                  {activity && <div className="mt-2"><InspectionAction target={target} returnToReview returnFocusRef={moreActions} onInspect={() => {
                    openingInspection.current = true;
                    setActionsOpen(false);
                  }} /></div>}
                  {diagnostics.map(([label, value], i) => <p className="mt-2 break-all text-meta" key={i}>
                    <span className="block text-secondary">{label}</span><code>{value}</code></p>)}
                  {evidence?.gaps.includes("measurement_disabled") && <p>{t("reviewMeasurementOff")}</p>}
                </details>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
      <p className="mt-1 truncate text-secondary">{model}{usage?.totalTokens != null && " · " + usage.totalTokens.toLocaleString() + " Token"}</p>
      <p className="mt-2 line-clamp-2 break-words">{question}</p>
      {turn.reply && <p className="mt-2 line-clamp-3 break-words text-secondary" data-i18n-preserve>{turn.reply}</p>}
      <BusyMembers turns={[turn]} />
      {run.status === "failed" && <p className="mt-2 break-words text-danger">{run.error.message}</p>}
      {waiting && <p className="mt-2 text-amber">{waiting}</p>}
    </section>
    {activity && readStatus !== "unavailable" && <div className="border-t border-hairline">
      <RunReviewActivity run={run} items={activity} pending={pending} onLocate={onLocate} />
      {toolReadFailed && <div className="flex flex-wrap items-center gap-2 pb-3 text-secondary">
        <span>{t("reviewToolReadFailed")}</span><Button size="sm" variant="outline" onClick={retryTools}>{t("inspectRetry")}</Button>
      </div>}
    </div>}
    {readStatus === "loading" && <output className="block py-2 text-secondary">{t("reviewRead")}</output>}
    {readStatus === "error" && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline py-3">
      <p role="alert">{t(activity || evidence ? "reviewReadErrorKept" : "reviewReadError")}</p>
      <Button variant="outline" data-retry="" onClick={readAgain}>{t("reviewRetry")}</Button></div>}
    {readStatus === "unavailable" && <p>{t("inspectUnavailable")}</p>}
    {evidence && (activity ? <>
      {interrupted && <p role="note" className="border-t border-hairline py-3 text-secondary">{t("reviewGap")}</p>}
      {evidence.hasMore && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline py-3 text-secondary">
        <span>{t("reviewMorePending")}</span>
        <Button variant="outline" disabled={readStatus === "loading" || readStatus === "error"} data-more="" onClick={readAgain}>{t("reviewLoadMore")}</Button>
      </div>}
      <Continuity tasks={turn.tasks} page={evidence} record={run} context={context} onMember={onMember} />
    </> : evidence.entries.length ? <Evidence page={evidence} target={target} record={run} context={context} />
      : <p>{t("inspectEmpty")}</p>)}
    {usageDetails ?? (usage && <details className="border-t border-hairline py-3">
      <summary className="cursor-pointer font-medium marker:text-secondary">{t("reviewUsage")}</summary>
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-2 tabular-nums">
        {usage.inputTokens != null && <><dt>{t("reviewInput")}</dt><dd className="text-right">{usage.inputTokens.toLocaleString()}</dd></>}
        {usage.cachedReadTokens != null && <><dt className="pl-3 text-secondary">{t("reviewCache")}</dt><dd className="text-right text-secondary">{usage.cachedReadTokens.toLocaleString()}</dd></>}
        {usage.outputTokens != null && <><dt>{t("reviewOutput")}</dt><dd className="text-right">{usage.outputTokens.toLocaleString()}</dd></>}
      </dl>
    </details>)}
  </div>;
}

function BusyMembers({ turns }: { turns: readonly ReviewTurn[] }) {
  const { t } = useTranslation("workbench");
  const busy = turns.flatMap(turn => turn.busy ?? []);
  return busy.length ? <p className="mt-2 line-clamp-2 break-words text-sage">{[t("reviewMemberBusy"), ...busy].filter(Boolean).join(" · ")}</p> : null;
}

export function RunReviewOverview({ turns, selected, choose, window, contextRecords, partial, recordsFallback }: {
  turns: readonly ReviewTurn[]; selected: number | undefined; choose: (index: number) => void;
  window?: ReviewWindow | null | undefined; contextRecords?: ReactNode; partial?: boolean | undefined; recordsFallback?: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const samples = turns.flatMap(turn => turn.composition ? [turn.composition] : []);
  const known = turns.filter(turn => turn.usage?.totalTokens != null);
  const total = known.reduce((sum, turn) => sum + turn.usage!.totalTokens!, 0);
  const max = Math.max(1, ...known.map(turn => turn.usage!.totalTokens!));
  return <div className="space-y-5">
    {!recordsFallback && turns.at(-1)?.topic && <p className="line-clamp-2 break-words font-medium" data-i18n-preserve>{turns.at(-1)?.topic}</p>}
    {!recordsFallback && <BusyMembers turns={turns} />}
    {samples.length > 0 && samples.length === turns.length && selected !== undefined
      ? <ContextEvolution samples={samples} capacity={turns.at(-1)?.capacity} selected={selected} choose={choose} />
      : window !== undefined && <WindowReading window={window} />}
    {contextRecords}
    {recordsFallback ?? <section>
      <h3 className="border-b border-hairline pb-2 font-medium">{t("reviewRecords")}</h3>
      {partial && <p className="py-2 text-secondary">{t("reviewPartialRounds")}</p>}
      {!turns.length && <p className="py-2 text-secondary">{t("reviewNoRuns")}</p>}
      <ol className="mt-2 space-y-1">
        {turns.map((turn, index) => {
          const { time, duration, status, dot } = presentation(turn, t);
          return <li key={turn.run.id}>
            <Button data-turn={index} aria-current={selected === index} onClick={() => choose(index)}
              className="h-auto w-full justify-start gap-3 rounded-lg px-3 py-2 text-left aria-current:border-hairline aria-current:bg-subtle">
              {dot}<span className="min-w-0 flex-1">
                <span className="block truncate text-body text-primary">{turn.question}</span>
                {turn.reply && <span className="mt-1 block truncate text-secondary" data-i18n-preserve>{turn.reply}</span>}
                <span className="mt-1 block text-meta text-secondary">{[time, turn.run.status === "succeeded" ? null : status, turn.context, turn.members && turn.members + " 位成员"].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="text-meta tabular-nums">{duration}</span><ChevronRight className="size-3" />
            </Button>
          </li>;
        })}
      </ol>
    </section>}
    {known.length > 1 && <details className="border-y border-hairline py-3">
      <summary className="cursor-pointer font-medium">每轮{known.length === turns.length ? "" : "已知"}用量 · {total.toLocaleString()} Token</summary><section className="mt-3">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">每轮用量</h3>
        <span className="flex items-center gap-2 text-meta text-secondary"><span className="size-2 rounded-sm bg-sage" />{t("reviewInput")}<span className="ml-1 size-2 rounded-sm bg-blue" />{t("reviewOutput")}</span>
      </div>
      <div className="mt-3 flex gap-1 overflow-x-auto pb-1">
        {turns.map(({ run, usage }, index) => <Button key={run.id} data-usage={index} aria-current={selected === index}
          title={usage ? "输入 " + usage.inputTokens?.toLocaleString() + " · 输出 " + usage.outputTokens?.toLocaleString() : "用量未知"}
          className="h-auto min-w-12 flex-1 flex-col gap-1 px-1 py-2 text-meta aria-current:bg-subtle aria-current:text-primary"
          onClick={() => choose(index)}>
          <span className="tabular-nums">{usage?.totalTokens?.toLocaleString() ?? "—"}</span>
          <span className="flex h-24 w-6 flex-col justify-end">
            <span className="rounded-t-sm bg-blue" style={{ height: (usage?.outputTokens ?? 0) / max * 100 + "%" }} />
            <span className="bg-sage" style={{ height: (usage?.inputTokens ?? 0) / max * 100 + "%" }} />
          </span>
          第 {index + 1} 轮
          <span className="sr-only">{usage ? "输入 " + usage.inputTokens + "，输出 " + usage.outputTokens + " Token，查看运行" : "未记录用量，查看运行"}</span>
        </Button>)}
      </div>
    </section></details>}
  </div>;
}
