import type { ConversationInsightsPage, PendingRequest, ThreadToolCall } from "@workloom/contracts";
import { ArrowUpRight } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/badge";
import { resolveDelegationDisplayState } from "@/lib/delegation-format";
import { RunReviewActions } from "./run-review-actions";
import { InsightDetailRow, InsightDetailScope } from "./insight-detail-popover";
import { activityGroups, actionLabel } from "./review-actions";
import { AttemptUsageValues, InsightReadStatus } from "./run-insight-readings";
import { clock, facts } from "./run-evidence";
import { runCaption, type ReviewActivity, type ReviewExecution } from "./run-review-model";
import { useRunReviewPage, type ReviewPageReader } from "./use-run-review-page";
import { useAttemptInsights, type InsightsReader, type useConversationInsights } from "./use-conversation-insights";

const toolStatus = { running: "running", completed: "completed", failed: "toolFailed", declined: "toolDeclined" } as const;
type ToolActivity = Extract<ReviewActivity, { kind: "tool" }>;
type Member = ReviewExecution["members"][number];

function ToolRow({ entries, finished }: { entries: readonly ToolActivity[]; finished: boolean }) {
  const { t } = useTranslation("workbench");
  const first = entries[0]!;
  const tool = first.tool;
  const title = tool ? actionLabel(tool, t) : t("reviewToolUnknown");
  function fields(call: ThreadToolCall) {
    return [
      [t("reviewToolSource"), call.name], [t("reviewToolTarget"), call.target],
      [t("reviewToolCommand"), call.detail?.command ?? (call.actionKind === "command" || call.name === "commandExecution" ? call.title : undefined)],
      [t("reviewToolArguments"), call.detail?.inputSummary], [t("processErrorSummary"), call.detail?.errorSummary],
      [t(call.detail?.outputTruncated ? "processOutputTail" : "reviewToolResult"), call.detail?.output],
    ].filter((entry): entry is [string, string] => !!entry[1]);
  }
  function status(call: ThreadToolCall) {
    return [t(finished && call.status === "running" ? "reviewToolUnsettled" : toolStatus[call.status]),
      call.detail?.exitCode !== undefined && t("exitCode", { code: call.detail.exitCode })].filter(Boolean).join(" · ");
  }
  const records = entries.map(entry => ({
    ...entry, status: entry.tool ? status(entry.tool) : t("reviewToolUnknown"), fields: entry.tool ? fields(entry.tool) : [],
  }));
  return <InsightDetailRow id={first.key} detail={{
    title,
    ...(tool && { copy: records.map(record => [clock(record.at), record.status,
      ...record.fields.map(([name, value]) => name + ": " + value)].join("\n")).join("\n\n") }),
    content: <ol className="divide-y divide-hairline">
      {records.map(record => <li key={record.key} className="space-y-2 py-2 first:pt-0 last:pb-0">
        <p className="text-meta text-secondary"><time dateTime={record.at}>{clock(record.at)}</time> · {record.status}</p>
        {record.fields.map(([name, value]) => <div key={name}>
          <p className="mb-1 text-meta text-secondary">{name}</p>
          <pre className="whitespace-pre-wrap rounded-sm bg-subtle px-2 py-1.5 text-meta [overflow-wrap:anywhere]">{value}</pre>
        </div>)}
      </li>)}
    </ol>,
  }}>
    <span className="flex items-baseline gap-2">
      <time dateTime={first.at} className="shrink-0 font-mono text-meta text-secondary">{clock(first.at).slice(0, 8)}</time>
      <span className="min-w-0 break-words">{title}{entries.length > 1 && <span className="ml-1.5 text-meta text-secondary">×{entries.length}</span>}</span>
    </span>
    {tool && tool.status !== "completed" && <span className="block truncate pl-17 text-meta text-secondary">
      <span className={tool.status === "failed" ? "text-danger" : undefined}>{status(tool)}</span>
    </span>}
  </InsightDetailRow>;
}

function RunUsage({ head, owner, runId, attempts, read, revoke, disconnected }: {
  head: ConversationInsightsPage; owner: Parameters<typeof useAttemptInsights>[0]; runId: string; attempts: readonly string[];
  read: InsightsReader; revoke: () => void; disconnected: boolean;
}) {
  const { t } = useTranslation("workbench");
  const region = useRef<HTMLElement>(null);
  const usage = useAttemptInsights(owner, runId, attempts, head, read, true, disconnected, revoke);
  const pending = attempts.length > 0 && head.gaps.includes("recording_pending");
  const reportable = [...usage.entries.values()].some(sample => sample.counts !== null);
  const title = t("reviewRunUsage");
  return <section ref={region} tabIndex={-1} aria-label={title}>
    {reportable ? <InsightDetailRow id="usage" detail={{
      title, content: <AttemptUsageValues attempts={attempts} usage={usage} pending={pending} />,
    }}>
      <span className="block text-section">{title}</span>
      <span className="block text-meta text-secondary">{usage.failed ? t("reviewInsightsErrorKept")
        : [t("reviewInput"), t("reviewCache"), t("reviewOutput")].join(" · ")}</span>
    </InsightDetailRow> : <div className="space-y-1 px-2 py-1.5" data-run-usage-status="">
      <h4 className="text-section">{title}</h4>
      {usage.failed ? <div className="flex flex-wrap items-center gap-2 text-meta text-secondary">
        <p role="alert">{t("reviewRunUsageReadFailed")}</p>
        <Button size="xs" variant="outline" onClick={() => {
          region.current?.focus({ preventScroll: true });
          usage.retry();
        }}>{t("reviewRetry")}</Button>
      </div> : usage.loading || pending
        ? <output className="block text-meta text-secondary">{t("reviewRunUsageLoading")}</output>
        : <p className="text-meta text-secondary">{t("reviewUsageUnknown")}</p>}
    </div>}
  </section>;
}

export function ConversationInsightRun({ execution, title, model, reader, owner, disconnected, read, readRun,
  revision, visible, toolRead, onRequest, onMember }: {
  execution: ReviewExecution; title: string; model?: string | undefined;
  reader: ReturnType<typeof useConversationInsights>; owner: Parameters<typeof useConversationInsights>[0]; disconnected: boolean;
  read: InsightsReader; readRun: ReviewPageReader; revision?: string | number | undefined;
  visible: boolean; toolRead?: { loading: boolean; failed: boolean; retry: () => void } | undefined;
  onRequest: (request: PendingRequest) => boolean;
  onMember?: ((member: Member, source: HTMLButtonElement, runId: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const { run, activity, pending } = execution;
  const { start, status, duration } = runCaption(execution, t);
  const target = { by: "run" as const, id: run.id };
  const { page, status: readStatus, reload } = useRunReviewPage(target, readRun, revision);
  const heading = useRef<HTMLHeadingElement>(null);
  const unavailable = useRef<HTMLOutputElement>(null);
  const [requestGone, setRequestGone] = useState(false);
  const trace = useId();
  const tools = activity.filter((item): item is ToolActivity => item.kind === "tool");
  const failures = tools.filter(item => item.tool?.status === "failed");
  const recorded = new Set(activity.flatMap(item => "request" in item ? [item.request.id] : []));
  const members = execution.members.filter(member => member.parentRunId === run.id);
  const attempts = execution.attempts.filter(item => item.dispatch.kind === "possiblyDelivered").map(item => item.id);
  const { head } = reader;
  const handoff = page && facts(page, "continuity").find(item => item.run_id === run.id && item.marker_kind === "context_handoff");
  const compacted = page && facts(page, "continuity").some(item =>
    item.run_id === run.id && item.marker_kind === "context_compaction" && item.phase === "completed");
  const more = () => { heading.current?.focus({ preventScroll: true }); reload(); };
  const locate = (request: PendingRequest) => setRequestGone(!onRequest(request));
  useLayoutEffect(() => {
    if (visible && readStatus === "unavailable") unavailable.current?.focus({ preventScroll: true });
  }, [readStatus, visible]);
  if (readStatus === "unavailable") return <output ref={unavailable} tabIndex={-1}>{t("inspectUnavailable")}</output>;
  return <div className="space-y-4">
    <section className="space-y-2 border-b border-hairline pb-4">
      <h3 ref={heading} tabIndex={-1} className="text-section [overflow-wrap:anywhere]">{title}</h3>
      <div className="flex items-center gap-2">
        <StatusDot tone={run.status === "failed" ? "danger" : run.status === "succeeded" ? "sage" : pending.length ? "amber" : "muted"} />
        <p className="min-w-0 flex-1 text-heading">{status}</p>
        {duration && <span className="shrink-0 font-mono text-page-title">{duration}</span>}
        <RunReviewActions run={run} title={title} status={status} duration={duration} model={model} page={page} visible={visible} />
      </div>
      {execution.reply && <p className="line-clamp-3 [overflow-wrap:anywhere]">
        <span className="text-meta text-secondary">{t("reviewExcerptLabel")} · </span>{execution.reply}
      </p>}
      {(model || handoff || compacted) && <p className="break-words text-meta text-secondary">
        {[model, compacted && t("reviewContinuityCompacted"), handoff && t(handoff.session_reused === 1 ? "reviewContinuityReused" : "reviewContinuityUpdated")].filter(Boolean).join(" · ")}
      </p>}
      {run.status === "failed" && <p className="break-words text-danger">{run.error.message}</p>}
      <p className="text-meta text-secondary">
        {t("reviewRecordedTools", { count: tools.length })}
        {failures.length > 0 && <span className="text-danger"> · {t("reviewKnownFailures", { count: failures.length })}</span>}
      </p>
    </section>
    <InsightDetailScope visible={visible}>
      <section aria-labelledby={trace} className="space-y-1">
        <h3 id={trace} className="text-section">{t("reviewTrace")}</h3>
        <ol>
          {start && <li className="flex items-baseline gap-2 px-2 py-1.5 text-meta text-secondary"><time className="font-mono" dateTime={start}>{clock(start).slice(0, 8)}</time>{t("reviewStarted")}</li>}
          {activityGroups(activity).map(group => {
            const item = group[0]!;
            if (item.kind === "reply" && execution.reply) return null;
            if (item.kind === "tool") return <li key={item.key}><ToolRow entries={group.filter((entry): entry is ToolActivity => entry.kind === "tool")} finished={"finishedAt" in run} /></li>;
            if ("request" in item) return <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
              <div className="flex items-baseline gap-2">
                <time dateTime={item.at} className="font-mono text-meta text-secondary">{clock(item.at).slice(0, 8)}</time>
                <p className="text-amber">{t(item.kind === "approval" ? "phaseWaitingApproval" : "phaseWaitingAnswer")}</p>
              </div>
              <Button size="xs" onClick={() => locate(item.request)}>{t("reviewLocateRequest")}</Button>
            </li>;
            return <li key={item.key} className="flex items-baseline gap-2 px-2 py-1.5 text-meta text-secondary">
              <time dateTime={item.at} className="font-mono">{clock(item.at).slice(0, 8)}</time>{t(item.kind === "request" ? "reviewRequest" : "reviewReply")}
            </li>;
          })}
          {pending.filter(item => !recorded.has(item.id)).map(item => <li key={item.id} className="flex flex-wrap items-center gap-1 px-2 py-1.5">
            <p className="text-amber">{t(item.kind === "approval" ? "phaseWaitingApproval" : "phaseWaitingAnswer")}</p>
            <Button size="xs" onClick={() => locate(item)}>{t("reviewLocateRequest")}</Button>
          </li>)}
          {"finishedAt" in run && <li className="flex items-baseline gap-2 px-2 py-1.5 text-meta text-secondary"><time className="font-mono" dateTime={run.finishedAt}>{clock(run.finishedAt).slice(0, 8)}</time>{t(run.status === "cancelled" ? "reviewStopped" : "reviewEnded")}</li>}
        </ol>
        {requestGone && <output className="block text-meta text-secondary">{t("inspectRequestUnavailable")}</output>}
        {toolRead?.loading && <output className="block text-meta text-secondary">{t("reviewRead")}</output>}
        {toolRead?.failed && <div className="flex flex-wrap items-center gap-2 text-meta text-secondary">
          <p role="alert">{t("reviewToolReadFailed")}</p>
          <Button size="xs" variant="outline" onClick={() => {
            heading.current?.focus({ preventScroll: true });
            toolRead.retry();
          }}>{t("inspectRetry")}</Button>
        </div>}
      </section>
      {members.length > 0 && <section className="border-t border-hairline pt-3">
        <h3 className="text-section">{t("reviewMembers", { count: members.length })}</h3>
        <ul>{members.map((member, index) => {
          const name = member.title ?? t("reviewMember", { order: index + 1 });
          const state = resolveDelegationDisplayState(member, t, "task", [], false);
          const openLabel = t("reviewOpenMember") + "：" + name;
          return <li key={member.id}><InsightDetailRow detail={{
            title: name,
            content: <><p>{state.label}</p>{member.taskSummary && <p>{member.taskSummary}</p>}</>,
          }} action={member.childThreadId && onMember && <Button size="iconSm" aria-label={openLabel}
            onClick={event => onMember(member, event.currentTarget, run.id)}><ArrowUpRight aria-hidden="true" /></Button>}>
            <span className="block truncate">{name}</span>
            <span className={"block text-meta " + state.textClass}>{state.label}</span>
          </InsightDetailRow></li>;
        })}</ul>
      </section>}
      {head && owner.projectId !== undefined && <RunUsage head={head}
        owner={{ threadId: owner.threadId, projectId: owner.projectId }} runId={run.id} attempts={attempts}
        read={read} revoke={reader.revoke} disconnected={disconnected} />}
      <InsightReadStatus reader={reader} disconnected={disconnected} onRetry={() => heading.current?.focus({ preventScroll: true })} />
      {readStatus === "loading" && <output className="text-meta text-secondary">{t("reviewRead")}</output>}
      {readStatus === "error" && <div className="flex flex-wrap items-center gap-2"><p role="alert">{t("reviewReadErrorKept")}</p>
        <Button size="xs" variant="outline" onClick={more}>{t("reviewRetry")}</Button></div>}
      {page?.gaps.some(gap => gap === "sync_gap" || gap === "cursor_reset") && <p className="text-meta text-secondary">{t("reviewGap")}</p>}
      {page?.hasMore && <Button size="xs" variant="outline" disabled={readStatus !== "ready"} onClick={more}>{t("reviewLoadMore")}</Button>}
    </InsightDetailScope>
  </div>;
}
