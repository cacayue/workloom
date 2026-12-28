import type {
  DelegationMemberSummary, DelegationResultView, DelegationSummary, FollowUpBody,
  InterruptDelegationResult, RespondRuntimeRequestBody, ResumeTarget, ThreadSnapshotWithHistory, ThreadLiveSnapshot,
} from "@workloom/contracts";
import { CircleStop, GitBranch, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { cn } from "@/lib/cn";
import { formatDelegationTarget, isDelegationActive } from "@/lib/delegation-format";
import { ServerConversation } from "./conversation-stream";
import { LiveRunInspection } from "./live-run-inspection";
import { MemberDisposition } from "./member-disposition";
import { InspectionAction } from "./run-inspection";
import { api } from "@/api/orpc-client";
import type { SendClick } from "@/api/send-measurement";
import { useQuery } from "@tanstack/react-query";
import { QueueTray } from "./queue-tray";
import { resumeTarget } from "./queue-actions";
import { useResumeCommand } from "./resume-command";
import { ThreadFailureMessage } from "./thread-failure-message";
import { groupRuns } from "./stream-merge";

export type MemberView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; snapshot: ThreadSnapshotWithHistory; live: ThreadLiveSnapshot | null;
      sendFailure?: { commandId: string; message: string } | undefined };

export interface MemberActions {
  onRespond: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => Promise<void>;
  onFollowUp: (command: FollowUpBody, click?: SendClick) => Promise<false | { inputId: string }>;
  onResumeQueue?: (target: ResumeTarget) => Promise<void>;
  onInterrupt?: (delegationId: string, expectedRunId: string) => Promise<InterruptDelegationResult | undefined>;
  onRetry: (id: string) => void;
}

function MemberPatch({ threadId, runId, path }: { threadId: string; runId: string; path: string }) {
  const { t } = useTranslation("workbench");
  const patch = useQuery({
    queryKey: ["member-patch", threadId, runId, path],
    queryFn: ({ signal }) => api.threads.gitDiffPatch({ params: { threadId }, query: { scope: "turn", runId, path } }, { signal }),
  });
  return <div className="space-y-1">
    <p data-i18n-preserve className="break-all font-mono-code text-xs">{path}</p>
    {patch.isPending ? (
      <DelayedFeedback>
        <output className="text-xs leading-5 text-secondary">{t("loading")}</output>
      </DelayedFeedback>
    ) : (
      <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">
        {patch.data?.patch ?? t("diffUnavailable")}
      </pre>
    )}
    {patch.data?.truncated && <p className="text-xs text-secondary">{t("streamIncomplete")}</p>}
  </div>;
}

function MemberDiff({ snapshot, runId, path, onClose }: {
  snapshot: ThreadSnapshotWithHistory;
  runId: string;
  path?: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("workbench");
  const threadId = snapshot.thread.id;
  const summary = useQuery({
    queryKey: ["turn-diff", threadId, runId], staleTime: Infinity,
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal }),
  });
  const files = summary.data?.kind === "ready" ? summary.data.summary.files.filter(file => !path || path === file.path) : [];
  const calls = [...groupRuns(snapshot).toolsByRun.get(runId)?.values() ?? []]
    .filter(call => call.actionKind === "edit" && (!path || call.detail?.files?.some(file => file.path === path)));
  return <section className="rounded-md border border-hairline bg-canvas px-3 py-2">
    <header className="flex items-center justify-between gap-2 text-xs">
      <h2 className="truncate">{t("delegationDiff")}</h2>
      <Button size="iconSm" onClick={onClose} aria-label={t("delegationCloseDiff")}><X aria-hidden="true" /></Button>
    </header>
    {summary.isPending ? <DelayedFeedback><output>{t("loading")}</output></DelayedFeedback> : files.length ? files.map(file =>
      <MemberPatch key={file.path} threadId={threadId} runId={runId} path={file.path} />)
      : !calls.length ? <p>{t("diffUnavailable")}</p> : calls.map(call => {
      return <div key={call.toolCallId} className="space-y-1">
        <p data-i18n-preserve className="break-all font-mono-code text-xs">{call.target}</p>
        <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">{call.detail?.diff ?? t("streamIncomplete")}</pre>
      </div>;
    })}
  </section>;
}

export function DelegationMember({ historical, task, member, view, result, onResumeQueue, onInterrupt, onRetry }: {
  historical?: boolean;
  task: DelegationSummary;
  member?: DelegationMemberSummary | undefined;
  view: MemberView;
  result: DelegationResultView | undefined;
  onResumeQueue?: MemberActions["onResumeQueue"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry: MemberActions["onRetry"];
}) {
  const { t } = useTranslation("workbench");
  const [diff, setDiff] = useState<{ runId: string; path?: string | undefined }>();
  const [submitting, setBusy] = useState(false);
  const resume = useResumeCommand(!historical && view.status === "ready" ? view.snapshot.thread.id : undefined);
  const busy = submitting || resume?.status === "pending";
  const [interruptNote, setInterruptNote] = useState<string>();
  if (view.status === "loading") return (
    <DelayedFeedback>
      <output className="m-auto text-sm text-secondary">{t("loading")}</output>
    </DelayedFeedback>
  );
  if (view.status === "error") return <div role="alert" className="m-auto space-y-2 p-4 text-center text-sm">
    <p data-i18n-preserve>{view.message}</p>
    <Button variant="outline" onClick={() => onRetry(task.id)}>{t("delegationResultRetry")}</Button>
  </div>;

  const { snapshot } = view;
  const boundRunId = task.boundRunId ?? [...(member?.tasks ?? [])].reverse().find(item => item.boundRunId !== null)?.boundRunId ?? null;
  const run = boundRunId ? snapshot.runs.find(item => item.id === boundRunId) : undefined;
  const checkout = run?.firstContext?.checkout;
  const adoption = result?.adoption ?? task.adoption;
  const disposition = result?.resultDisposition ?? task.resultDisposition;
  const canInterruptActiveRun = Boolean(!historical && onInterrupt && isDelegationActive(task.status) && task.boundRunId);
  const held = !historical && task.status === "queued" && task.boundRunId === run?.id && run?.status === "queued" &&
    snapshot.thread.id === task.childThreadId && snapshot.thread.queueState === "paused" &&
    snapshot.thread.queuePauseReason === "user_stop";
  async function resumeQueue() {
    if (!held || !onResumeQueue || busy) return;
    const target = resumeTarget(snapshot, snapshot.thread, [], run.id);
    if (!target) return;
    setBusy(true);
    try {
      await onResumeQueue(target);
    } finally {
      setBusy(false);
    }
  }
  async function handleInterrupt() {
    if (!onInterrupt || !task.boundRunId || busy) return;
    setBusy(true);
    setInterruptNote(undefined);
    try {
      const outcome = await onInterrupt(task.id, task.boundRunId);
      if (!outcome) return;
      if (outcome.outcome === "accepted") {
        setInterruptNote(t(outcome.writerExitConfirmed ? "delegationInterruptExitConfirmed" : "delegationInterruptAccepted"));
      } else if (outcome.outcome === "unknown") {
        setInterruptNote(t("delegationInterruptUnknown"));
      } else if (outcome.outcome === "already_ended") {
        setInterruptNote(t(outcome.writerExitConfirmed ? "delegationInterruptEnded" : "delegationInterruptUnknown"));
      } else if (outcome.outcome === "run_mismatch") {
        setInterruptNote(t("delegationInterruptMismatch"));
      } else {
        setInterruptNote(outcome.message ?? t("delegationInterruptUnknown"));
      }
    } finally {
      setBusy(false);
    }
  }
  const queue = snapshot.inputs?.filter(input => input.status === "queued" ||
    input.lastPreflightError?.code === "Runtime:OutcomeUnknown") ?? [];
  return <LiveRunInspection key={snapshot.thread.id} requests={view.live?.pendingRequests ?? snapshot.pendingRequests} threadId={snapshot.thread.id}
    revision={JSON.stringify([snapshot.throughSeq, view.live?.phase, view.live?.pendingRequests.length])}>
    {resume?.status === "blocked" && <Banner role="alert" tone="amber">{t(resume.reason)}</Banner>}
    {resume?.status === "failed" && <Banner role="alert" tone="amber"><ThreadFailureMessage failure={resume.failure} /></Banner>}
    {held && <QueueTray items={[]} heldRun queueState="paused" queuePauseReason="user_stop" canSteer={false}
      busy={busy || !!(view.live?.pendingRequests ?? snapshot.pendingRequests)?.length}
      onResumeQueue={onResumeQueue ? () => void resumeQueue() : undefined} />}
    {canInterruptActiveRun && (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
        {interruptNote ? <output>{interruptNote}</output> : <span />}
        <Button size="xs" variant="outline" disabled={busy} onClick={() => void handleInterrupt()}>
          <CircleStop className="size-3.5" aria-hidden="true" />
          {t("delegationInterruptRun")}
        </Button>
      </div>
    )}
    {!canInterruptActiveRun && interruptNote && (
      <output className="block text-xs text-secondary">{interruptNote}</output>
    )}
    {disposition && <MemberDisposition disposition={disposition} />}
    {checkout && <details className="text-xs text-secondary">
      <summary className="flex min-h-6 cursor-pointer flex-wrap items-center gap-2">
        <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
        <span data-i18n-preserve className="min-w-0 truncate font-mono-code">{checkout.branch ?? checkout.root}</span>
        <span data-i18n-preserve className="ml-auto min-w-0 font-mono-code [overflow-wrap:anywhere]">{checkout.head?.slice(0, 8)}</span>
      </summary>
      <p data-i18n-preserve className="mt-2 break-all font-mono-code">{checkout.root}</p>
    </details>}
    {adoption && <details className="text-xs text-secondary">
      <summary className="flex min-h-6 cursor-pointer flex-wrap items-center gap-2">
        <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{t("delegationAdoptionHeading")}</span>
        <span data-i18n-preserve className="ml-auto min-w-0 font-mono-code [overflow-wrap:anywhere]">
          {adoption.presetSource ? `${adoption.presetSource.presetName} · ` : ""}
          {adoption.actualTarget ? formatDelegationTarget(adoption.actualTarget) : formatDelegationTarget(adoption.requestedTarget)}
        </span>
      </summary>
      <div className="mt-2 space-y-1 font-mono-code">
        {adoption.presetSource && (
          <p data-i18n-preserve className="break-all">
            {t("delegationPresetLabel")}: {adoption.presetSource.presetName} ({adoption.presetSource.presetId} @ {adoption.presetSource.presetUpdatedAt})
          </p>
        )}
        <p data-i18n-preserve className="break-all">
          {t("delegationRequestedTarget")}: {formatDelegationTarget(adoption.requestedTarget)} · {adoption.requestedRuntimeMode}
        </p>
        <p data-i18n-preserve className="break-all">
          {t("delegationActualTarget")}: {adoption.actualTarget ? formatDelegationTarget(adoption.actualTarget) : t("delegationActualUnknown")}
          {adoption.actualRuntimeMode ? ` · ${adoption.actualRuntimeMode}` : ""}
        </p>
        {adoption.skills.length > 0 && (
          <div className="space-y-0.5">
            <p>{t("delegationSkillsHeading")}:</p>
            {adoption.skills.map(skill => (
              <p key={`${skill.source ?? "unknown"}:${skill.name}`} data-i18n-preserve className="pl-2 break-all">
                ${skill.name} · {skill.status === "adopted" ? t("skillAdopted") : t("skillUnknown")}
                {skill.source ? ` (${skill.source})` : ""}
              </p>
            ))}
          </div>
        )}
      </div>
    </details>}
    {historical ? task.boundRunId && <InspectionAction target={{ by: "run", id: task.boundRunId }} caption={t("runDetails")} /> : snapshot.runs.length ?
      <ServerConversation snapshot={snapshot} providers={[]} notices={[]} live={view.live} error={null}
        isStopping={() => false} pendingMessage={undefined}
        onOpenDiff={(runId, path) => setDiff({ runId, path })} />
    : <p className="text-center text-sm text-secondary">{task.errorMessage ?? t("delegationNoHistory")}</p>}
    {diff && <MemberDiff snapshot={snapshot} {...diff} onClose={() => setDiff(undefined)} />}
    {result && result.refs.length > 0 && <details className="space-y-1 text-xs text-secondary">
      <summary className="cursor-pointer">{t("delegationRefsHeading")} · {result.refs.length}</summary>
      {result.refs.map(ref => {
        const label = typeof ref === "string" ? ref : JSON.stringify(ref);
        return <p data-i18n-preserve className="break-all font-mono-code" key={label}>{label}</p>;
      })}
    </details>}
    {!historical && queue.map(input => {
      const unknown = input.lastPreflightError?.code === "Runtime:OutcomeUnknown";
      const steering = input.deliveryMode === "steer" && input.targetRunId != null;
      const key = unknown ? (input.status === "cancelled" ? "delegationSteerDiscarded" : "delegationSteerUnknown")
        : steering ? "delegationSteerPending" : "delegationQueuedMessage";
      // Keep this follow-up's receipt in reach without scrolling past the member's live output.
      const current = task.followUpInputId === input.id && (steering || unknown);
      return <div key={input.id} className={cn("flex items-center gap-2 text-xs",
        current && "sticky bottom-0 z-10 border-t border-hairline bg-canvas py-1.5")}>
        <p role={current ? "status" : undefined} className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]",
          current && "max-h-16 overflow-y-auto", unknown ? "text-amber" : "text-secondary")}>
          {t(key, { text: input.prompt })}
        </p>
        <InspectionAction target={{ by: "input", id: input.id }} />
      </div>;
    })}
    {!historical && view.sendFailure && <Banner tone="danger" role="alert"><div className="flex items-center justify-between gap-2">
      <div className="min-w-0 [overflow-wrap:anywhere]">{view.sendFailure.message}</div>
      <InspectionAction target={{ by: "command", id: view.sendFailure.commandId }} />
    </div></Banner>}
  </LiveRunInspection>;
}
