import type { FloatingTaskProgress } from "@/features/thread/task-progress/derive-task-progress";
import { createPortal } from "react-dom";
import { MemberOutcome } from "@/features/thread/member-outcome";
import { ThreadBackgroundJobs } from "./thread-background-jobs";
import { taskSourceLabel } from "@/features/thread/member-projection";
import { sameDelegationBinding } from "@/lib/delegation-binding";
import { memberTabId, useRightPanelStore } from "@/stores/right-panel-store";
import { ReviewOutlet } from "@/lib/review-slots";
import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArtifactCardGrid, PlainPrLink } from "@/features/thread/artifact-card";
import { buildDeliverableArtifacts, type DeliverableArtifactItem } from "@/features/thread/artifact-projection";
import type { TurnArtifactItem } from "@/features/thread/turn-reading-layout";
import { MemberTaskLink } from "./member-task-reading";
import { requestDockHeight } from "@/features/thread/request-dock-height";
import { isAccessDenied } from "@/api/member-access";
import {
  RUNTIME_ERROR_CODES,
  type DelegationSummary,
  type PendingRequest,
  type RespondRuntimeRequestBody,
  type RuntimeRequestDecisionOutcome,
  type RuntimeRequestDecisionRecord,
  type ThreadSnapshotWithHistory,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { DecisionReceiptHistory } from "@/features/thread/decision-receipt-history";
import {
  type DecisionReceiptItem,
  decisionKey,
  decisionPromptSummary,
  isDurableDecisionOutcome,
  requestIdentityKey,
} from "@/features/thread/decision-receipt-lifecycle";
import {
  type AnswerDrafts,
  DecisionReceiptRow,
  RuntimeRequestView,
} from "@/features/thread/runtime-request-card";
import { isDelegationActive } from "@/lib/delegation-format";
import { WorkingBoardWorkbench } from "./working-board";
import { DelegationWorkbench, type DelegationWorkbenchProps } from "./delegation-workbench";

type Task = DelegationSummary;
type Entry = { thread: string; request: PendingRequest; task?: Task };
const identity = ({ thread, request }: Entry) => requestIdentityKey(thread, request);
const version = (entry: Entry) => JSON.stringify([identity(entry), entry.task?.id, entry.task?.boundRunId, entry.request]);
type Outcome =
  | "checking" | "pending" | "gone" | "replaced" | "unverified"
  | "sending" | "expired" | "missing" | "unknown"
  | RuntimeRequestDecisionOutcome;
const outcomeKey = {
  checking: "decisionReading", pending: "decisionStillPending", gone: "decisionGone", replaced: "decisionReplaced",
  unverified: "decisionInconclusive", sending: "decisionSending", expired: "decisionExpired", missing: "decisionMissing",
  unknown: "decisionUnknown", allowed: "decisionAllowed", declined: "decisionDeclined",
  answered: "decisionAnswered", cancelled: "decisionCancelled",
} as const;
type Receipt = { entry: Entry; outcome: Outcome; decision?: RuntimeRequestDecisionRecord | undefined };

export interface DecisionProps extends Omit<DelegationWorkbenchProps, "renderParent" | "requests" | "onRespond"> {
  state: "ready" | "loading" | "error" | "revoked";
  offline?: boolean | undefined;
  background?: { enabled: boolean; running: boolean };
  taskProgress?: FloatingTaskProgress | undefined;
  workingBoard?: React.ComponentProps<typeof WorkingBoardWorkbench>["board"];
  parentReady?: boolean;
  memberReady?: boolean;
  parentId: string;
  parentRequests: readonly PendingRequest[];
  parentReviews?: ThreadSnapshotWithHistory["requestReviews"];
  parentDecisions?: readonly RuntimeRequestDecisionRecord[] | undefined;
  tasks: readonly Task[];
  retry: () => void;
  onDenied: (thread: string) => void;
  retryAccess?: () => void;
  readCurrent: (thread: string, task?: Task) => Promise<ThreadSnapshotWithHistory>;
  renderParent: (dock: ReactNode, inspect: (id: string) => void, pending: NonNullable<DelegationWorkbenchProps["requests"]>,
    identities: Parameters<DelegationWorkbenchProps["renderParent"]>[2]) => ReactNode;
  respond?: ((thread: string, id: string, body: RespondRuntimeRequestBody) => Promise<{ status: "resolved"; decision?: RuntimeRequestDecisionRecord | undefined }>) | undefined;
}

// A reservation gives the local composer a stable key, not permission to
// inspect the future thread. No request or board callbacks exist in this state.
type WorkspaceProps = DecisionProps | {
  state: "draft";
  parentId: string;
  draft: Pick<DelegationWorkbenchProps, "title" | "providers" | "project" | "selectedCrew" | "renderParent">;
};

export function MemberDecisions(props: WorkspaceProps) {
  const { t } = useTranslation("workbench");
  if (props.state === "revoked" || props.state === "loading") return <output className="block p-6 text-sm">
    {props.state === "loading" ? t("loading") : t("decisionRevoked")}
    {props.state === "revoked" && props.retryAccess && <Button size="sm" onClick={props.retryAccess}>{t("decisionRetry")}</Button>}
  </output>;
  return <Workspace key={props.parentId} {...props} />;
}

function Workspace(props: WorkspaceProps) {
  const { t } = useTranslation("workbench");
  const reviewOutlet = useContext(ReviewOutlet);
  const [opening, setOpening] = useState<string>();
  const [receipts, update] = useState(() => new Map<string, Receipt>());
  const [answers, save] = useState(() => new Map<string, AnswerDrafts>());
  const retryFrom = useRef<HTMLElement | null>(null);
  const locks = useRef(new Set<string>());
  const isOffline = props.state !== "draft" && (!!props.offline || props.state === "error");

  useLayoutEffect(() => {
    const inbox = retryFrom.current;
    if (!inbox || isOffline) return;
    retryFrom.current = null;
    const target = inbox.querySelector<HTMLElement>("[data-recheck]") ?? inbox;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [isOffline]);

  const sourceTasks = props.state === "draft" ? undefined : props.tasks;
  const ordered = useMemo(() => (sourceTasks ?? []).filter(task => task.parentThreadId === props.parentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)), [sourceTasks, props.parentId]);

  if (props.state === "draft") return <WorkingBoardWorkbench {...props.draft} />;
  const { workingBoard, background, taskProgress, parentReady = true, memberReady = true, parentId, parentRequests, parentDecisions, parentReviews,
    tasks, respond, state: _state, offline: _offline, retry, onDenied, readCurrent, renderParent, ...shell } = props;

  const name = (task: Task) => taskSourceLabel(task, ordered);

  // Index authoritative Host durable decision records strictly by (threadId, attemptId, requestId).
  const durableByIdentity = new Map<string, { decision: RuntimeRequestDecisionRecord; task?: Task }>();
  for (const decision of parentDecisions ?? []) {
    durableByIdentity.set(decisionKey(parentId, decision.attemptId, decision.requestId), { decision });
  }
  for (const task of ordered) {
    for (const decision of task.requestDecisions ?? []) {
      durableByIdentity.set(decisionKey(task.childThreadId, decision.attemptId, decision.requestId), { decision, task });
    }
  }

  const reviews = new Map<string, { review: NonNullable<Task["requestReviews"]>[number]; task?: Task }>();
  for (const review of parentReviews ?? []) {
    reviews.set(decisionKey(parentId, review.attemptId, review.requestId), { review });
  }
  for (const task of ordered) for (const review of task.requestReviews ?? []) {
    if (review.runId !== task.boundRunId || (task.boundAttemptId && review.attemptId !== task.boundAttemptId)) continue;
    reviews.set(decisionKey(task.childThreadId, review.attemptId, review.requestId), { review, task });
  }
  const entries = new Map<string, Entry>();
  for (const task of ordered) for (const request of task.pendingRequests ?? []) {
    if (!request.attemptId || request.attemptId !== task.boundAttemptId || !isDelegationActive(task.status)) continue;
    const item = { task, thread: task.childThreadId, request };
    entries.set(identity(item), item);
  }
  for (const request of parentRequests) {
    const item = { thread: parentId, request };
    entries.set(identity(item), item);
  }
  const permitted = (entry: Entry) => entry.task
    ? ordered.some(task => entry.task && sameDelegationBinding(task, entry.task))
    : entry.thread === parentId;
  const live = [...entries.values()].filter(entry => !reviews.has(identity(entry)));
  const versions = new Set(live.map(version));
  const durableFor = (entry: Entry) =>
    entry.request.attemptId ? durableByIdentity.get(decisionKey(entry.thread, entry.request.attemptId, entry.request.id))?.decision : undefined;

  // A read can confirm a decision after its request leaves the pending list.
  const interrupted = [...receipts].filter(([key, item]) =>
    (item.outcome === "checking" && isOffline) || (item.outcome === "pending" && (!versions.has(key) || isOffline)));
  if (interrupted.length) {
    const next = new Map(receipts);
    for (const [key, item] of interrupted) {
      const durable = durableFor(item.entry);
      next.set(key, durable ? { entry: item.entry, outcome: durable.outcome, decision: durable } : { ...item, outcome: "unknown" });
    }
    update(next);
  }
  const keepAnswer = (key: string) => {
    const receipt = receipts.get(key);
    if (receipt && reviews.has(identity(receipt.entry))) return false;
    if (receipt) return permitted(receipt.entry) && !durableFor(receipt.entry) && !["answered", "expired", "missing"].includes(receipt.outcome);
    return versions.has(key);
  };
  if ([...answers.keys()].some(key => !keepAnswer(key))) save(new Map([...answers].filter(([key]) => keepAnswer(key))));
  if ([...receipts.values()].some(item => !permitted(item.entry))) update(new Map([...receipts].filter(([, item]) => permitted(item.entry))));

  const writable = (entry: Entry) => !!respond && !isOffline && (entry.task ? memberReady : parentReady) && !!entry.request.attemptId;
  const pending = live.filter(entry => {
    const key = version(entry);
    if (durableFor(entry) || receipts.has(key)) return false;
    return writable(entry);
  });
  const requests = pending.flatMap(({ task, request }) => task ? [{ task, request }] : []);

  async function submit(entry: Entry, body: RespondRuntimeRequestBody) {
    const key = version(entry);
    if (!respond || !writable(entry) || locks.current.has(key) || receipts.has(key) || durableFor(entry) || body.attemptId !== entry.request.attemptId) return;
    locks.current.add(key);
    update(previous => new Map(previous).set(key, { entry, outcome: "sending" }));
    let outcome: Outcome;
    let decision: RuntimeRequestDecisionRecord | undefined;
    try {
      const result = await respond(entry.thread, entry.request.id, body);
      decision = result.decision?.attemptId === entry.request.attemptId &&
        result.decision?.requestId === entry.request.id && result.decision.kind === entry.request.kind
        ? result.decision : undefined;
      if (result.status !== "resolved") outcome = "unknown";
      else if (decision) outcome = decision.outcome;
      else outcome = "unknown";
    } catch (error) {
      if (isAccessDenied(error)) onDenied(entry.thread);
      const code = error instanceof ApiClientError ? error.errorInfo.code : undefined;
      outcome = code === RUNTIME_ERROR_CODES.RequestExpired ? "expired"
        : code === RUNTIME_ERROR_CODES.RequestNotFound ? "missing" : "unknown";
    } finally {
      locks.current.delete(key);
    }
    if (outcome === "unknown") setOpening(key);
    update(previous => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next.set(key, { entry, outcome, decision });
    });
  }

  async function check(entry: Entry) {
    const key = version(entry);
    const reading: Receipt = { entry, outcome: "checking" };
    update(previous => new Map(previous).set(key, reading));
    let outcome: Outcome = "unverified";
    let decision: RuntimeRequestDecisionRecord | undefined;
    try {
      const snapshot = await readCurrent(entry.thread, entry.task);
      if (snapshot.thread.id === entry.thread) {
        // Authoritative durable Host decision ALWAYS takes precedence over pending disappearance.
        const savedDecision = entry.request.attemptId
          ? snapshot.requestDecisions?.find(item => item.attemptId === entry.request.attemptId && item.requestId === entry.request.id && item.kind === entry.request.kind)
          : undefined;
        if (savedDecision) {
          outcome = savedDecision.outcome;
          decision = savedDecision;
        } else {
          const same = snapshot.pendingRequests.find(request =>
            request.attemptId === entry.request.attemptId && request.id === entry.request.id);
          outcome = same && version({ ...entry, request: same }) === key ? "pending"
            : snapshot.pendingRequests.some(request => request.id === entry.request.id) ? "replaced" : "gone";
        }
      }
    } catch (error) {
      if (isAccessDenied(error)) onDenied(entry.thread);
      // Other read failures say nothing about the preceding write.
    }
    update(previous => previous.get(key) === reading ? new Map(previous).set(key, { entry, outcome, decision }) : previous);
  }

  function reopen(entry: Entry) {
    const key = version(entry);
    if (!versions.has(key) || receipts.get(key)?.outcome !== "pending" || !writable(entry) || durableFor(entry)) return;
    update(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }

  function dock(selected?: Task, excluded?: Task) {
    const owner = selected ?? excluded;
    const latest = owner && shell.members?.find(member => member.childThreadId === owner.childThreadId)?.latestDelegationId;
    const matches = (task?: Task) => {
      if (!owner) return true;
      const same = latest === owner.id ? task?.childThreadId === owner.childThreadId : task?.id === owner.id;
      return selected ? same : !same;
    };
    const visible = (entry: Entry) => permitted(entry) && matches(entry.task);
    const activeRows = new Map(live.filter(visible).filter(entry => !durableFor(entry)).map(entry => [version(entry), entry]));
    for (const { entry, outcome } of receipts.values()) {
      if (visible(entry) && !reviews.has(identity(entry)) && !durableFor(entry) && !isDurableDecisionOutcome(outcome)) {
        activeRows.set(version(entry), entry);
      }
    }
    const reviewItems: DecisionReceiptItem[] = [];
    for (const [key, { review, task }] of reviews) {
      if (!matches(task)) continue;
      reviewItems.push({
        key,
        requestId: review.requestId,
        sourceLabel: task ? name(task) : t("decisionSourceMain"),
        sourceKind: task ? "member" : "main",
        outcome: review.state,
      });
    }
    const totalPending = activeRows.size;
    const showDock = totalPending > 0 || reviewItems.length > 0;
    if (!showDock) return null;

    const sortedActive = [...activeRows].sort(([, a], [, b]) => Number(pending.includes(b)) - Number(pending.includes(a)) || Number(!a.task) - Number(!b.task));

    return (
      <section
        tabIndex={-1}
        aria-label={t("decisionInbox")}
        data-pending-approval-dock={sortedActive.some(([key, entry]) => versions.has(key) && entry.request.kind === "approval") ? "" : undefined}
        className={requestDockHeight + " relative z-10 mx-auto mb-2 w-full max-w-[792px] space-y-2 overflow-y-auto border-t border-hairline bg-surface px-2 pt-2 text-sm"}
      >
        {(totalPending > 1 || (isOffline && totalPending > 0)) && (
          <div data-decision-header="" className="flex items-center justify-between gap-2 px-1 text-xs font-medium text-secondary">
            {t("decisionPendingTotal", { count: totalPending })}
            {isOffline && (
              <Button type="button" size="xs" variant="secondary" onClick={event => { retryFrom.current = event.currentTarget.closest("section"); retry(); }}>
                {t("decisionRetry")}
              </Button>
            )}
          </div>
        )}
        {sortedActive.map(([key, entry]) => {
          const { request, task } = entry;
          const label = task ? name(task) : t("decisionSourceMain");
          const sourceKind = task ? "member" : "main";
          const outcome = receipts.get(key)?.outcome;
          const gone = !versions.has(key);
          const replacement = gone && live.some(item => item.thread === entry.thread && item.request.id === request.id);
          const reviewing = outcome === "unknown" || outcome === "unverified" || outcome === "checking";
          const canRecheck = outcome === "pending" || (!shell.headerActionSlot && reviewing && outcome !== "checking");
          const message = outcome ? t(outcomeKey[outcome])
            : gone ? t(replacement ? "decisionReplaced" : "decisionGone")
              : !writable(entry) && !isOffline ? t("decisionReadOnly") : undefined;
          return (
            <div key={key} data-group={task ? "member" : "parent"} data-recheck={canRecheck ? "" : undefined} tabIndex={-1} className="space-y-1">
              <RuntimeRequestView
                request={request}
                source={label}
                sourceKind={sourceKind}
                offline={isOffline}
                disabled={!!outcome || gone || (!isOffline && !writable(entry))}
                saved={answers.get(key)}
                onDraft={value => save(previous => new Map(previous).set(key, value))}
                onRespond={body => submit(entry, body)}
              />
              {(!reviewing || !shell.headerActionSlot) && (message || canRecheck) && (
                <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-secondary">
                  {message && <output className={outcome === "unknown" || outcome === "unverified" ? "text-amber" : undefined}>{message}</output>}
                  {canRecheck && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isOffline || !respond || (outcome === "pending" && !writable(entry))}
                      onClick={() => outcome === "pending" ? reopen(entry) : void check(entry)}
                    >
                      {t(outcome === "pending" ? "decisionReopen" : "decisionRecheck")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {reviewItems.length > 0 && (
          <div className="space-y-1">
            {reviewItems.map(item => (
              <DecisionReceiptRow
                key={item.key}
                requestId={item.requestId}
                sourceLabel={item.sourceLabel}
                sourceKind={item.sourceKind}
                outcome={item.outcome}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  const allHistoryMap = new Map<string, DecisionReceiptItem>();
  for (const [idKey, { decision, task }] of durableByIdentity) {
    allHistoryMap.set(idKey, {
      key: idKey,
      requestId: decision.requestId,
      sourceLabel: task ? name(task) : t("decisionSourceMain"),
      sourceKind: task ? "member" : "main",
      outcome: decision.outcome,
      promptSummary: decision.promptSummary,
    });
  }
  for (const { entry, outcome, decision } of receipts.values()) {
    if (!permitted(entry) || !isDurableDecisionOutcome(outcome)) continue;
    const idKey = entry.request.attemptId ? decisionKey(entry.thread, entry.request.attemptId, entry.request.id) : identity(entry);
    if (allHistoryMap.has(idKey)) continue;
    allHistoryMap.set(idKey, {
      key: idKey,
      requestId: entry.request.id,
      sourceLabel: entry.task ? name(entry.task) : t("decisionSourceMain"),
      sourceKind: entry.task ? "member" : "main",
      outcome,
      promptSummary: decisionPromptSummary(entry.request, decision),
    });
  }
  const allHistoryItems = [...allHistoryMap.values()];

  const openArtifactItem = (item: DeliverableArtifactItem, button: HTMLButtonElement) => {
    if (item.status !== "ready") return;
    if (item.isHistorical && !item.originRunId) return;
    reviewOutlet?.rememberReportTrigger?.(item.sourceThreadId, button);
    const panel = useRightPanelStore.getState().byThreadId[parentId];
    const active = panel?.tabs.find(tab => tab.id === panel.activeTabId);
    const expectedOriginTab = memberTabId(item.sourceThreadId, item.delegationId, item.isHistorical);
    const originTabId = active?.kind === "member"
      && active.childThreadId === item.sourceThreadId
      && (active.delegationId === item.delegationId || (!item.isHistorical && !active.delegationId))
      ? active.id
      : expectedOriginTab;
    useRightPanelStore.getState().openFileTab(parentId, item.pathOrRef, undefined, item.sourceThreadId, {
      title: `${item.sourceLabel} · ${item.title}`,
      originTabId,
      ...(item.originRunId ? { originRunId: item.originRunId } : {}),
      ...(item.kind === "html" || item.kind === "report" ? { staticPreview: true } : {}),
    });
  };

  const buildMemberArtifacts = (task: Task, sourceLabel: string) => {
    const member = shell.members?.find(item => item.childThreadId === task.childThreadId);
    const isHistorical = Boolean(member && member.latestDelegationId !== task.id);
    const unauthorized = member?.reuse.reasonCode === "caller_not_authorized";
    return buildDeliverableArtifacts({
      task,
      deliverables: shell.results?.[task.id]?.deliverables ?? [],
      sourceLabel,
      isHistorical,
      unauthorized,
    });
  };

  const workbench: DelegationWorkbenchProps = {
    ...shell,
    tasks: ordered,
    requests,
    historyControl: allHistoryItems.length ? {
      count: allHistoryItems.length,
      content: <DecisionReceiptHistory items={allHistoryItems} embedded />,
    } : undefined,
    decisionSurface: {
      dock,
      artifacts: (task, sourceLabel): readonly TurnArtifactItem[] => {
        const { artifacts } = buildMemberArtifacts(task, sourceLabel);
        return artifacts.map(item => {
          const disabled = item.status !== "ready" || (item.isHistorical && !item.originRunId);
          return {
            id: item.sourceKey,
            kind: item.kind === "report" || item.kind === "html" ? "report" : "file",
            label: item.title,
            meta: item.status === "ready" || !item.statusReasonKey ? undefined : t(item.statusReasonKey),
            disabled,
            onOpen: disabled ? undefined : (button) => openArtifactItem(item, button),
          };
        });
      },
      state: task => {
        if (requests.some(item => item.task.childThreadId === task.childThreadId)) return t("decisionWaiting");
        const receipt = [...receipts.values()].reverse().find(item => item.entry.task?.id === task.id);
        if (receipt && task.status === "blocked") {
          if (receipt.outcome === "expired" || receipt.outcome === "missing" || receipt.outcome === "gone" || receipt.outcome === "replaced") return t("decisionUnavailable");
          if (["sending", "unknown", "checking", "pending", "unverified"].includes(receipt.outcome)) return t("decisionChecking");
          return t("decisionSubmitted");
        }
        return task.status === "blocked" ? t("decisionReadOnly") : undefined;
      },
      detail: (task, inspect, sourceLabel) => {
        const peers = new Map<string, Task>();
        for (const other of ordered) {
          if (!other.resultReady || other.parentRunId !== task.parentRunId) continue;
          if (other.childThreadId === task.childThreadId && (other.boundRunId ?? other.id) === (task.boundRunId ?? task.id)) continue;
          const key = JSON.stringify([other.childThreadId, other.boundRunId ?? other.id]);
          if (!peers.has(key)) peers.set(key, other);
        }
        const peer = task.resultReady && peers.size === 1 && peers.values().next().value;
        const comparison = peer && shell.results?.[peer.id];
        const { artifacts, prLinks } = buildMemberArtifacts(task, sourceLabel);
        const openArtifact = openArtifactItem;
        const taskHistoryMap = new Map<string, DecisionReceiptItem>();
        for (const decision of task.requestDecisions ?? []) {
          const idKey = decisionKey(task.childThreadId, decision.attemptId, decision.requestId);
          taskHistoryMap.set(idKey, {
            key: idKey,
            requestId: decision.requestId,
            sourceLabel: name(task),
            sourceKind: "member",
            outcome: decision.outcome,
            promptSummary: decision.promptSummary,
          });
        }
        for (const { entry, outcome, decision } of receipts.values()) {
          if (entry.task?.id !== task.id || !isDurableDecisionOutcome(outcome)) continue;
          const idKey = entry.request.attemptId ? decisionKey(entry.thread, entry.request.attemptId, entry.request.id) : identity(entry);
          if (taskHistoryMap.has(idKey)) continue;
          taskHistoryMap.set(idKey, {
            key: idKey,
            requestId: entry.request.id,
            sourceLabel: name(task),
            sourceKind: "member",
            outcome,
            promptSummary: decisionPromptSummary(entry.request, decision),
          });
        }
        const taskHistoryItems = [...taskHistoryMap.values()];
        return <div className="space-y-2">
          <p>{task.taskSummary}</p>
          <details><summary className="cursor-pointer">{t("memberTechnicalMeta")}</summary>
            {[...new Set(ordered.filter(other => other.childThreadId === task.childThreadId).map(other => other.boundRunId))]
              .map(run => run && <p data-i18n-preserve className="break-all font-mono-code text-xs text-secondary" key={run}>{run}</p>)}
          </details>
          <DecisionReceiptHistory items={taskHistoryItems} />
          {(artifacts.length > 0 || prLinks.length > 0) && (
            <div className="space-y-2">
              <ArtifactCardGrid items={artifacts} onOpen={openArtifact} />
              {prLinks.map(link => <PlainPrLink key={link.key} link={link} />)}
            </div>
          )}
          {task.resultReady && <><p data-i18n-preserve className="whitespace-pre-wrap break-words">{shell.results?.[task.id]?.body}</p>
            <p className="text-xs text-secondary">{task.readAt ? t("decisionRead") : t("decisionUnread")} · {task.consumedAt ? t("inspectConsumedShort") : t("decisionUnused")} · {t("decisionUnverified")}</p></>}
          {peer && comparison && comparison.delegationId === peer.id && comparison.body &&
            shell.results?.[task.id]?.delegationId === task.id && shell.results[task.id]?.body &&
            <details key={JSON.stringify([task.id, peer.id])}>
              <summary className="cursor-pointer">{t("decisionCompare")}</summary>
              <MemberTaskLink task={peer} name={peer.title || peer.role || peer.handle} inspect={inspect} />
              <p data-i18n-preserve className="whitespace-pre-wrap break-words">{comparison.body}</p>
            </details>}
          {ordered.filter(other => other.childThreadId === task.childThreadId && other.id !== task.id).map(other =>
            <MemberTaskLink key={other.id} task={other} inspect={inspect} />)}
        </div>;
      },
    },
    renderParent: (lead, inspect, identities) => renderParent(lead, inspect, requests, identities),
  };
  const slot = shell.headerActionSlot;
  const checks = [...receipts].filter(([, { entry, outcome }]) =>
    permitted(entry) && !reviews.has(identity(entry)) && !durableFor(entry) &&
    (outcome === "unknown" || outcome === "checking" || outcome === "unverified"));
  return <>
    {slot && checks.map(([key, { entry, outcome }]) => {
      const source = entry.task ? name(entry.task) : t("decisionSourceMain");
      return createPortal(<MemberOutcome initialOpen={opening === key}
        label={t("pendingDecision", { source, id: entry.request.id })}
        description={t(outcome === "unverified" ? "decisionInconclusive" : "decisionUnknown")}
        disabled={isOffline || outcome === "checking"} check={() => check(entry)} />, slot, key);
    })}
    {background ? <ThreadBackgroundJobs {...workbench} {...background} threadId={parentId} board={workingBoard} taskProgress={taskProgress} />
      : workingBoard ? <WorkingBoardWorkbench {...workbench} board={workingBoard} /> : <DelegationWorkbench {...workbench} />}
  </>;
}
