import { MaterialPortal } from "@/components/ui/material-portal";
import type {
  DelegationMemberSummary, DelegationResultView, DelegationSummary, FollowUpBody,
  InterruptDelegationResult, RespondRuntimeRequestBody, ResumeTarget, ThreadSnapshotWithHistory, ThreadLiveSnapshot,
} from "@workloom/contracts";
import { Popover } from "@base-ui/react/popover";
import { createPortal } from "react-dom";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { CircleStop, Ellipsis, GitBranch, SlidersHorizontal, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { cn } from "@/lib/cn";
import { formatDelegationTarget, isDelegationActive } from "@/lib/delegation-format";
import { heldRunId } from "@/lib/thread-status";
import { ServerConversation } from "./conversation-stream";
import { LiveRunInspection } from "./live-run-inspection";
import { MemberDisposition } from "./member-disposition";
import { InspectionAction } from "./run-inspection";
import { api } from "@/api/orpc-client";
import type { SendClick } from "@/api/send-measurement";
import { useQuery } from "@tanstack/react-query";
import { toQueueTrayItems } from "./composer-options";
import { QueueTray, type QueueTrayProps } from "./queue-tray";
import { originalRunTarget, queuedInputs, resumeTarget } from "./queue-actions";
import { useResumeCommand } from "./resume-command";
import { ThreadFailureMessage } from "./thread-failure-message";
import { groupRuns } from "./stream-merge";
import { filterSafeMemberRefs } from "./member-safe-refs";
import { buildDeliverableArtifacts } from "./artifact-projection";
import { TurnArtifactList, type TurnArtifactItem } from "./turn-reading-layout";

export type MemberView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; snapshot: ThreadSnapshotWithHistory; live: ThreadLiveSnapshot | null;
      sendFailure?: { commandId: string; message: string } | undefined };

export interface MemberActions {
  onRespond: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => Promise<void>;
  onFollowUp: (command: FollowUpBody, click?: SendClick) => Promise<false | { inputId: string }>;
  onResume?: (target: ResumeTarget) => Promise<void>;
  onInterrupt?: (delegationId: string, expectedRunId: string) => Promise<InterruptDelegationResult | undefined>;
  onRetry: (id: string) => void;
}

type OpenMemberSource = (runId: string, path: string, line?: number) => void;

function MemberPatch({ threadId, runId, path, onSource }: {
  threadId: string; runId: string; path: string; onSource?: OpenMemberSource | undefined;
}) {
  const { t } = useTranslation("workbench");
  const patch = useQuery({
    queryKey: ["member-patch", threadId, runId, path],
    queryFn: ({ signal }) => api.threads.gitDiffPatch({ params: { threadId }, query: { scope: "turn", runId, path } }, { signal }),
  });
  return <div className="space-y-1">
    {onSource ? <Button size="sm" title={t("diffOpenSource")} className="h-auto break-all font-mono-code"
      onClick={() => {
        const line = patch.data?.patch?.match(/^@@ -[0-9,]+ \+(\d+)/m)?.[1];
        onSource(runId, path, line && Number(line) > 0 ? Number(line) : undefined);
      }}>{path}</Button> : <p data-i18n-preserve className="break-all font-mono-code text-xs">{path}</p>}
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

function MemberDiff({ snapshot, runId, path, onSource, onClose }: {
  onSource?: OpenMemberSource | undefined;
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
      <MemberPatch onSource={onSource} key={file.path} threadId={threadId} runId={runId} path={file.path} />)
      : !calls.length ? <p>{t("diffUnavailable")}</p> : calls.map(call => {
      return <div key={call.toolCallId} className="space-y-1">
        <p data-i18n-preserve className="break-all font-mono-code text-xs">{call.target}</p>
        <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">{call.detail?.diff ?? t("streamIncomplete")}</pre>
      </div>;
    })}
  </section>;
}

export function DelegationMember({ returnFile, onSource, onReturnFile, queueSlot, queueControls, headerSlot, evidence, deliverableArtifacts, onCancelMember, historical, task, member, view, result, onResume, onInterrupt, onRetry }: {
  returnFile?: { runId: string; path: string } | undefined;
  onSource?: OpenMemberSource | undefined;
  onReturnFile?: () => void;
  queueSlot?: HTMLElement | null;
  queueControls?: Partial<QueueTrayProps>;
  headerSlot?: HTMLElement | null;
  evidence?: React.ReactNode;
  deliverableArtifacts?: readonly TurnArtifactItem[] | undefined;
  onCancelMember?: ((id: string) => Promise<void>) | undefined;
  historical?: boolean;
  task: DelegationSummary;
  member?: DelegationMemberSummary | undefined;
  view: MemberView;
  result: DelegationResultView | undefined;
  onResume?: MemberActions["onResume"] | undefined;
  onInterrupt?: MemberActions["onInterrupt"] | undefined;
  onRetry: MemberActions["onRetry"];
}) {
  const { t } = useTranslation("workbench");
  const [menuTarget, setMenuTarget] = useState<string>();
  const [confirmedTarget, setConfirmedTarget] = useState<string>();
  const inspectButton = useRef<HTMLButtonElement>(null);
  const [inspecting, setInspecting] = useState(!!returnFile);
  const [inspectRunId, setInspectRunId] = useState<string | undefined>(returnFile?.runId);
  const inspectionBody = useRef<HTMLElement>(null);
  const [diff, setDiff] = useState<{ runId: string; path?: string | undefined } | undefined>(returnFile);
  useLayoutEffect(() => {
    if (returnFile && view.status === "ready") onReturnFile?.();
  }, [returnFile, view.status, onReturnFile]);
  function closeInspection() {
    setInspecting(false);
    setInspectRunId(undefined);
    setDiff(undefined);
    inspectButton.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const body = inspectionBody.current;
    if (!inspecting || !body) return;
    body.focus({ preventScroll: true });
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      closeInspection();
    }
    body.addEventListener("keydown", dismiss);
    return () => body.removeEventListener("keydown", dismiss);
  }, [inspecting, view.status]);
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
  const activeId = snapshot.thread.activeRun?.runId;
  const boundToActiveRun = Boolean(
    activeId &&
    snapshot.thread.id === task.childThreadId &&
    task.boundRunId === activeId &&
    isDelegationActive(task.status),
  );
  const runningTask = activeId && (member?.tasks.find(item => item.boundRunId === activeId && isDelegationActive(item.status))
    ?? (task.boundRunId === activeId ? task : undefined));
  const runningId = runningTask && ("id" in runningTask ? runningTask.id : runningTask.delegationId);
  const cancelId = runningId || (isDelegationActive(task.status) ? task.id : undefined);
  const confirm = !!cancelId && confirmedTarget === cancelId;
  const canInterruptActiveRun = Boolean(!historical && onInterrupt && runningTask && isDelegationActive(runningTask.status));
  const queue = queuedInputs(snapshot);
  const held = heldRunId(snapshot.thread);
  const canResume = !historical && snapshot.thread.id === task.childThreadId && onResume;
  const queueTarget = canResume && (!activeId || held)
    ? resumeTarget(snapshot, snapshot.thread, queue, held ?? null) : undefined;
  const resumeQueueTarget = queueTarget?.kind === "paused_queue" ? queueTarget : undefined;
  const requests = view.live?.pendingRequests ?? snapshot.pendingRequests;
  const original = canResume && !busy && !queueControls?.busy && !requests?.length
    ? originalRunTarget(snapshot, snapshot.thread, queue) : undefined;
  async function resumeTargetInMember(target: ResumeTarget) {
    if (!onResume || busy) return;
    setBusy(true);
    try {
      await onResume(target);
    } finally {
      setBusy(false);
    }
  }
  async function handleInterrupt() {
    if (!onInterrupt || !runningId || !activeId || busy) return;
    setBusy(true);
    setInterruptNote(undefined);
    try {
      const outcome = await onInterrupt(runningId, activeId);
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
  const receipts = snapshot.inputs?.filter(input => input.lastPreflightError?.code === "Runtime:OutcomeUnknown" ||
    (input.deliveryMode === "steer" && input.status === "queued")) ?? [];
  const projectedForDedup = result?.deliverables?.length
    ? buildDeliverableArtifacts({
        task,
        deliverables: result.deliverables,
        sourceLabel: task.title ?? task.handle,
        isHistorical: Boolean(historical),
      })
    : undefined;
  const seenDeliverablePaths = new Set(projectedForDedup?.artifacts.map(item => item.pathOrRef));
  const seenDeliverableUrls = new Set(
    projectedForDedup?.prLinks.map(item => {
      try {
        const u = new URL(item.url);
        return `url:${u.origin}${u.pathname}`;
      } catch {
        return `url:${item.url}`;
      }
    }),
  );
  const { safeRefs, opaqueRefCount } = filterSafeMemberRefs({
    rawRefs: result?.refs ?? [],
    seenPaths: seenDeliverablePaths,
    seenUrls: seenDeliverableUrls,
  });
  // Keep inspection actions under this member’s provider even when the tray lives above the editor.
  const tray = !historical && (held || queue.length > 0) && <QueueTray heldRun={!!held} {...queueControls}
        busy={busy || queueControls?.busy || !!requests?.length}
        resumeKey={JSON.stringify(resumeQueueTarget)} onResumeQueue={resumeQueueTarget ? () => void resumeTargetInMember(resumeQueueTarget) : undefined}
        items={toQueueTrayItems(queue.filter(input => input.deliveryMode !== "steer" &&
          input.lastPreflightError?.code !== "Runtime:OutcomeUnknown"), run?.firstContext, t, snapshot.delegations?.items)}
        queueState={snapshot.thread.queueState} queuePauseReason={snapshot.thread.queuePauseReason}
        canSteer={!!queueControls?.canSteer} renderDetails={id => <InspectionAction target={{ by: "input", id }} />} />;
  return <LiveRunInspection key={snapshot.thread.id} requests={view.live?.pendingRequests ?? snapshot.pendingRequests} threadId={snapshot.thread.id}
    revision={JSON.stringify([snapshot.throughSeq, view.live?.phase, view.live?.pendingRequests.length])}>
    {queueSlot && createPortal(tray, queueSlot)}
    {resume?.status === "blocked" && <Banner role="alert" tone="amber">{t(resume.reason)}</Banner>}
    {resume?.status === "failed" && <Banner role="alert" tone="amber"><ThreadFailureMessage failure={resume.failure} /></Banner>}
    {headerSlot && createPortal(<>
      <Button ref={inspectButton} size="sm" aria-expanded={inspecting}
        onKeyDown={event => {
          if (inspecting && event.key === "Escape") { event.preventDefault(); closeInspection(); }
        }}
        onClick={() => inspecting ? closeInspection() : setInspecting(true)}>{t("memberInspect")}</Button>
      {!historical && cancelId && (canInterruptActiveRun || onCancelMember) && (
        <Popover.Root open={menuTarget === cancelId} onOpenChange={open => { setMenuTarget(open ? cancelId : undefined); setConfirmedTarget(undefined); }}>
          <Popover.Trigger render={<Button size="iconSm" aria-label={t("memberMore")} />}><Ellipsis /></Popover.Trigger>
          <MaterialPortal as={Popover.Portal}>
            <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-40">
              <Popover.Popup className={popoverSurfaceClass("flex max-w-[min(280px,90vw)] flex-col gap-1 p-2")}>
                {canInterruptActiveRun && !confirm && <Button size="sm" disabled={busy} onClick={() => {
                  setMenuTarget(undefined);
                  void handleInterrupt();
                }}><CircleStop aria-hidden />{t("delegationInterruptRun")}</Button>}
                {confirm && <p className="break-words p-2 text-sm">{t("memberConfirmCancel", { name: task.title ?? task.handle })}</p>}
                {onCancelMember && <Button size="sm" className="text-danger" disabled={busy} onClick={() => {
                  if (!confirm) return setConfirmedTarget(cancelId);
                  setMenuTarget(undefined);
                  void onCancelMember(cancelId);
                }}>{t("delegationCancel")}</Button>}
              </Popover.Popup>
            </Popover.Positioner>
          </MaterialPortal>
        </Popover.Root>
      )}
    </>, headerSlot)}
    {!headerSlot && canInterruptActiveRun && <Button size="xs" disabled={busy} onClick={() => void handleInterrupt()}>
      {t("delegationInterruptRun")}
    </Button>}
    {interruptNote && <output className="block text-xs text-secondary">{interruptNote}</output>}
    {!headerSlot && evidence && (
      <details className="rounded-lg border border-hairline bg-canvas/50 px-3 py-2 text-xs text-secondary">
        <summary className="cursor-pointer py-0.5 font-medium text-primary">{t("memberOutputs")}</summary>
        <div className="mt-2">{evidence}</div>
      </details>
    )}
    {inspecting && <section aria-label={t("memberInspect")} tabIndex={-1} data-member-inspection=""
      className="absolute inset-0 z-10 space-y-3 overflow-y-auto [scrollbar-width:none] bg-canvas p-4 text-sm"
      ref={inspectionBody}>
      <details open>
        <summary className="cursor-pointer py-1 font-medium">{t("memberChanges")}</summary>
        {diff || inspectRunId || boundRunId ? <MemberDiff onSource={onSource} snapshot={snapshot} runId={diff?.runId ?? inspectRunId ?? boundRunId!} path={diff?.path}
          onClose={closeInspection} /> : t("diffUnavailable")}
      </details>
      <details className="space-y-2">
        <summary className="cursor-pointer py-1 font-medium">{t("memberRuns")}</summary>
        {(inspectRunId ?? boundRunId) && <InspectionAction target={{ by: "run", id: (inspectRunId ?? boundRunId)! }} caption={t("runDetails")} />}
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
              {adoption.presetSource?.presetName ?? t("delegationNoPreset")} ·{" "}
              {adoption.actualTarget ? formatDelegationTarget(adoption.actualTarget) : t("delegationActualUnknown")}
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
          </div>
        </details>}
      </details>
      <details>
        <summary className="cursor-pointer py-1 font-medium">{t("memberOutputs")}</summary>
        {evidence}
        {result && result.refs.length > 0 && (
          <details className="mt-2 space-y-1 text-xs text-secondary">
            <summary className="cursor-pointer text-muted">
              {t("delegationRawRefsDiagnostics")} · {result.refs.length}
              {opaqueRefCount > 0 && ` · ${t("delegationOpaqueFiltered", { count: opaqueRefCount })}`}
            </summary>
            <pre data-i18n-preserve className="mt-1.5 max-h-48 overflow-auto rounded-md bg-subtle p-2 font-mono-code text-[11px] leading-5 text-secondary">
              {JSON.stringify(result.refs, null, 2)}
            </pre>
          </details>
        )}
      </details>
    </section>}
    <div hidden={inspecting} className="min-w-0 space-y-4">
      {historical && !boundToActiveRun ? task.boundRunId && <InspectionAction target={{ by: "run", id: task.boundRunId }} caption={t("runDetails")} /> : snapshot.runs.length ?
        <ServerConversation snapshot={snapshot} providers={[]} notices={[]} live={view.live} error={null}
          isStopping={() => false} pendingMessage={undefined}
          resumeControl={original && { sourceRunId: original.sourceRunId, invoke: () => void resumeTargetInMember(original) }}
          onOpenReview={targetRunId => { setInspectRunId(targetRunId); setDiff(undefined); setInspecting(true); }}
          onOpenDiff={(runId, path) => { setInspectRunId(runId); setDiff({ runId, path }); setInspecting(true); }} />
      : <p className="text-center text-sm text-secondary">{task.errorMessage ?? t("delegationNoHistory")}</p>}

      {deliverableArtifacts && deliverableArtifacts.length > 0 && (
        <TurnArtifactList
          ariaLabel={t("turnArtifactsHeading")}
          className="-mx-1 mt-2 divide-y-0 border-y-0"
          items={deliverableArtifacts}
        />
      )}

      {safeRefs.length > 0 && (
        <details className="min-w-0 space-y-1 text-xs text-secondary">
          <summary className="cursor-pointer">{t("delegationRefsHeading")} · {safeRefs.length}</summary>
          {safeRefs.map(ref => (
            <p data-i18n-preserve className="break-all font-mono-code" key={ref.key}>{ref.label}</p>
          ))}
        </details>
      )}
      {queueSlot === undefined && tray}
      {!historical && receipts.map(input => {
        const unknown = input.lastPreflightError?.code === "Runtime:OutcomeUnknown";

        const key = unknown ? (input.status === "cancelled" ? "delegationSteerDiscarded" : "delegationSteerUnknown")
          : "delegationSteerPending";
        // Keep this follow-up's receipt in reach without scrolling past the member's live output.
        const current = task.followUpInputId === input.id;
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
    </div>
  </LiveRunInspection>;
}
