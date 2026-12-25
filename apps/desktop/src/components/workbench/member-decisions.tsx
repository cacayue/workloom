import { memberTabId, useRightPanelStore } from "@/stores/right-panel-store";
import { ReviewOutlet, ReviewRun } from "@/lib/review-slots";
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ArtifactCardGrid, PlainPrLink } from "@/features/thread/artifact-card";
import { buildDeliverableArtifacts, type DeliverableArtifactItem } from "@/features/thread/artifact-projection";
import { computeMemberIdentityMeta } from "@/features/thread/member-projection";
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
import { ChevronRight, FileText, WifiOff } from "lucide-react";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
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
const identity = ({ thread, request }: Entry) => JSON.stringify([thread, request.attemptId, request.id]);
const version = (entry: Entry) => JSON.stringify([identity(entry), entry.task?.id, entry.task?.boundRunId, entry.request]);
const name = (task: Task) => task.title || task.role || task.handle;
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
const DURABLE_OUTCOMES = new Set<Outcome>(["allowed", "declined", "cancelled", "answered"]);
type Receipt = { entry: Entry; outcome: Outcome; decision?: RuntimeRequestDecisionRecord | undefined };

export interface DecisionProps extends Omit<DelegationWorkbenchProps, "renderParent" | "requests" | "onRespond"> {
  state: "ready" | "loading" | "error" | "revoked";
  offline?: boolean | undefined;
  workingBoard?: React.ComponentProps<typeof WorkingBoardWorkbench>["board"];
  parentReady?: boolean;
  parentId: string;
  parentRequests: readonly PendingRequest[];
  parentDecisions?: readonly RuntimeRequestDecisionRecord[] | undefined;
  tasks: readonly Task[];
  retry: () => void;
  onDenied: (thread: string) => void;
  retryAccess?: () => void;
  readCurrent: (thread: string, task?: Task) => Promise<ThreadSnapshotWithHistory>;
  renderParent: (dock: ReactNode, inspect: (id: string) => void, content: ReactNode, pending: NonNullable<DelegationWorkbenchProps["requests"]>) => ReactNode;
  respond?: ((thread: string, id: string, body: RespondRuntimeRequestBody) => Promise<{ status: "resolved"; decision?: RuntimeRequestDecisionRecord | undefined }>) | undefined;
}

export function MemberDecisions(props: DecisionProps) {
  const { t } = useTranslation("workbench");
  if (props.state === "revoked" || props.state === "loading") return <output className="block p-6 text-sm">
    {props.state === "loading" ? t("loading") : t("decisionRevoked")}
    {props.state === "revoked" && props.retryAccess && <Button size="sm" onClick={props.retryAccess}>{t("decisionRetry")}</Button>}
  </output>;
  return <Workspace key={props.parentId} {...props} />;
}

function decisionKey(threadId: string, attemptId: string, requestId: string) {
  return JSON.stringify([threadId, attemptId, requestId]);
}

function Workspace({
  workingBoard,
  parentReady = true,
  parentId,
  parentRequests,
  parentDecisions,
  tasks,
  respond,
  state,
  offline,
  retry,
  onDenied,
  readCurrent,
  renderParent,
  ...shell
}: DecisionProps) {
  const { t } = useTranslation("workbench");
  const reviewOutlet = useContext(ReviewOutlet);
  const [receipts, update] = useState(() => new Map<string, Receipt>());
  const [answers, save] = useState(() => new Map<string, AnswerDrafts>());
  const retryFrom = useRef<HTMLElement | null>(null);
  const locks = useRef(new Set<string>());
  const isOffline = !!offline || state === "error";

  useLayoutEffect(() => {
    const inbox = retryFrom.current;
    if (!inbox || isOffline) return;
    retryFrom.current = null;
    const target = inbox.querySelector<HTMLElement>("[data-recheck]") ?? inbox;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [isOffline]);

  const ordered = tasks.filter(task => task.parentThreadId === parentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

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
  const permitted = (entry: Entry) => entry.thread === parentId || ordered.some(task =>
    task.childThreadId === entry.thread && task.id === entry.task?.id);
  const live = [...entries.values()];
  const versions = new Set(live.map(version));
  const durableFor = (entry: Entry) =>
    entry.request.attemptId ? durableByIdentity.get(decisionKey(entry.thread, entry.request.attemptId, entry.request.id))?.decision : undefined;

  const interrupted = [...receipts].filter(([key, item]) =>
    (item.outcome === "checking" || item.outcome === "pending") && (!versions.has(key) || isOffline));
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
    if (receipt) return permitted(receipt.entry) && !durableFor(receipt.entry) && !["answered", "expired", "missing"].includes(receipt.outcome);
    return versions.has(key);
  };
  if ([...answers.keys()].some(key => !keepAnswer(key))) save(new Map([...answers].filter(([key]) => keepAnswer(key))));
  if ([...receipts.values()].some(item => !permitted(item.entry))) update(new Map([...receipts].filter(([, item]) => permitted(item.entry))));

  const writable = (entry: Entry) => !!respond && !isOffline && (!!entry.task || parentReady) && !!entry.request.attemptId;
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
      decision = result.decision;
      if (result.status !== "resolved") outcome = "unknown";
      else if (decision) outcome = decision.outcome;
      else outcome = body.kind !== "approval" ? "answered"
        : body.decision === "decline" ? "declined" : body.decision === "cancel" ? "cancelled" : "allowed";
    } catch (error) {
      if (isAccessDenied(error)) onDenied(entry.thread);
      const code = error instanceof ApiClientError ? error.errorInfo.code : undefined;
      outcome = code === RUNTIME_ERROR_CODES.RequestExpired ? "expired"
        : code === RUNTIME_ERROR_CODES.RequestNotFound ? "missing" : "unknown";
    } finally {
      locks.current.delete(key);
    }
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
          ? snapshot.requestDecisions?.find(item => item.attemptId === entry.request.attemptId && item.requestId === entry.request.id)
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
    if (!versions.has(key) || receipts.get(key)?.outcome !== "pending" || isOffline || durableFor(entry)) return;
    update(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }

  function dock(selected?: Task) {
    const visible = (entry: Entry) => permitted(entry) && (!selected || entry.task?.id === selected.id);
    const visibleDurable = [...durableByIdentity.entries()].filter(([, item]) => !selected || item.task?.id === selected.id);
    const activeRows = new Map(live.filter(visible).filter(entry => !durableFor(entry)).map(entry => [version(entry), entry]));
    for (const { entry, outcome } of receipts.values()) {
      if (visible(entry) && !durableFor(entry) && !DURABLE_OUTCOMES.has(outcome)) {
        activeRows.set(version(entry), entry);
      }
    }
    const readOnlyReceipts = new Map<string, { requestId: string; sourceLabel: string; sourceKind: "main" | "member"; outcome: RuntimeRequestDecisionOutcome; promptSummary?: string | undefined }>();
    for (const [idKey, { decision, task }] of visibleDurable) {
      readOnlyReceipts.set(idKey, {
        requestId: decision.requestId,
        sourceLabel: task ? name(task) : t("decisionSourceMain"),
        sourceKind: task ? "member" : "main",
        outcome: decision.outcome,
        promptSummary: decision.promptSummary,
      });
    }
    for (const { entry, outcome, decision } of receipts.values()) {
      if (!visible(entry) || !DURABLE_OUTCOMES.has(outcome)) continue;
      const idKey = entry.request.attemptId ? decisionKey(entry.thread, entry.request.attemptId, entry.request.id) : identity(entry);
      if (readOnlyReceipts.has(idKey)) continue;
      const promptSummary = decision?.promptSummary ?? (entry.request.kind === "approval" ? entry.request.prompt : entry.request.questions[0]?.prompt);
      readOnlyReceipts.set(idKey, {
        requestId: entry.request.id,
        sourceLabel: entry.task ? name(entry.task) : t("decisionSourceMain"),
        sourceKind: entry.task ? "member" : "main",
        outcome: outcome as RuntimeRequestDecisionOutcome,
        promptSummary,
      });
    }
    const totalPending = activeRows.size;
    if (!totalPending && !readOnlyReceipts.size && !isOffline) return null;

    const sortedActive = [...activeRows].sort(([, a], [, b]) => Number(pending.includes(b)) - Number(pending.includes(a)) || Number(!a.task) - Number(!b.task));
    const receiptItems = [...readOnlyReceipts.entries()];

    return (
      <section
        tabIndex={-1}
        aria-label={t("decisionInbox")}
        data-pending-approval-dock={sortedActive.some(([key, entry]) => versions.has(key) && entry.request.kind === "approval") ? "" : undefined}
        className={requestDockHeight + " relative z-10 mx-auto mb-2 w-full max-w-[792px] space-y-2 overflow-y-auto border-t border-hairline bg-surface px-2 pt-2 text-sm"}
      >
        {isOffline && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber/35 bg-amber-soft/35 px-3 py-1.5 text-xs text-amber">
            <WifiOff className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{t("decisionOffline")}</span>
            <Button type="button" size="xs" variant="secondary" onClick={event => { retryFrom.current = event.currentTarget.closest("section"); retry(); }}>
              {t("decisionRetry")}
            </Button>
          </div>
        )}
        {totalPending > 1 && (
          <p data-decision-header="" className="px-1 text-xs font-medium text-secondary">
            {t("decisionPendingTotal", { count: totalPending })}
          </p>
        )}
        {sortedActive.map(([key, entry]) => {
          const { request, task } = entry;
          const label = task ? name(task) : t("decisionSourceMain");
          const sourceKind = task ? "member" : "main";
          const outcome = receipts.get(key)?.outcome;
          const gone = !versions.has(key);
          const replacement = gone && live.some(item => item.thread === entry.thread && item.request.id === request.id);
          const canRecheck = outcome === "unknown" || outcome === "unverified" || outcome === "pending";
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
              {(message || canRecheck) && (
                <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-secondary">
                  {message && <output className={outcome === "unknown" || outcome === "unverified" ? "text-amber" : undefined}>{message}</output>}
                  {canRecheck && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isOffline || !respond}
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
        {receiptItems.length > 0 && (
          <div aria-label={t("decisionReceiptsLabel")} className="space-y-1">
            {receiptItems.map(([idKey, item]) => (
              <DecisionReceiptRow key={idKey} {...item} />
            ))}
          </div>
        )}
      </section>
    );
  }

  const workbench: DelegationWorkbenchProps = {
    ...shell,
    tasks: ordered,
    requests,
    decisionSurface: {
      dock,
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
      detail: (task, inspect) => {
        const member = shell.members?.find(item => item.childThreadId === task.childThreadId);
        const isHistorical = Boolean(member && member.latestDelegationId !== task.id);
        const meta = computeMemberIdentityMeta(shell.members ?? [], ordered).get(task.childThreadId);
        const sourceLabel = meta?.tabTitle ?? name(task);
        const unauthorized = member?.reuse.reasonCode === "caller_not_authorized";
        const { artifacts, prLinks } = buildDeliverableArtifacts({
          task,
          deliverables: shell.results?.[task.id]?.deliverables ?? [],
          sourceLabel,
          isHistorical,
          unauthorized,
        });
        const openArtifact = (item: DeliverableArtifactItem, button: HTMLButtonElement) => {
          if (item.status !== "ready") return;
          if (item.isHistorical && !item.originRunId) return;
          reviewOutlet?.rememberReportTrigger?.(item.sourceThreadId, button);
          const panel = useRightPanelStore.getState().byThreadId[parentId];
          const active = panel?.tabs.find(tab => tab.id === panel.activeTabId);
          const expectedOriginTab = memberTabId(item.sourceThreadId, item.delegationId, item.isHistorical);
          const originTabId = active?.kind === "member"
            && active.childThreadId === item.sourceThreadId
            && (item.isHistorical ? active.delegationId === item.delegationId : !active.delegationId)
            ? active.id
            : expectedOriginTab;
          useRightPanelStore.getState().openFileTab(parentId, item.pathOrRef, undefined, item.sourceThreadId, {
            title: `${item.sourceLabel} · ${item.title}`,
            originTabId,
            ...(item.originRunId ? { originRunId: item.originRunId } : {}),
            ...(item.kind === "html" || item.kind === "report" ? { staticPreview: true } : {}),
          });
        };
        return <div className="space-y-2">
          <p>{task.taskSummary}</p>
          <details><summary className="cursor-pointer">{t("decisionRuns")}</summary>
            {[...new Set(ordered.filter(other => other.childThreadId === task.childThreadId).map(other => other.boundRunId))]
              .map(run => run && <p key={run}>{run}</p>)}
          </details>
          {(artifacts.length > 0 || prLinks.length > 0) && (
            <div className="space-y-2">
              <ArtifactCardGrid items={artifacts} onOpen={openArtifact} />
              {prLinks.map(link => <PlainPrLink key={link.key} link={link} />)}
            </div>
          )}
          {task.resultReady && <><p data-i18n-preserve className="whitespace-pre-wrap break-words">{shell.results?.[task.id]?.body}</p>
            <p className="text-xs text-secondary">{task.readAt ? t("decisionRead") : t("decisionUnread")} · {task.consumedAt ? t("inspectConsumedShort") : t("decisionUnused")} · {t("decisionUnverified")}</p></>}
          {ordered.filter(other => other.childThreadId === task.childThreadId && other.id !== task.id).map(other =>
            <Button key={other.id} onClick={() => inspect(other.id)}>{t(other.followUpInputId ? "decisionFollow" : "decisionOriginal")}</Button>)}
        </div>;
      },
    },
    renderParent: (lead, inspect) => renderParent(lead, inspect,
      ordered.some(task => task.resultReady) && <Deliveries parentId={parentId} tasks={ordered} members={shell.members} results={shell.results} inspect={inspect} />, requests),
  };
  return workingBoard ? <WorkingBoardWorkbench {...workbench} board={workingBoard} /> : <DelegationWorkbench {...workbench} />;
}

function Deliveries({ parentId, tasks, members, results, inspect }: {
  parentId: string;
  tasks: Task[];
  members?: DecisionProps["members"];
  results: DecisionProps["results"];
  inspect: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const reviewOutlet = useContext(ReviewOutlet);
  const [comparison, setComparison] = useState<string>();
  const run = useContext(ReviewRun);
  const identityByChild = computeMemberIdentityMeta(members ?? [], tasks);
  const memberByChild = new Map((members ?? []).map(member => [member.childThreadId, member]));
  const seen = new Set<string>();
  const delivered = tasks.filter(task => {
    if (!task.resultReady || (run && task.parentRunId !== run)) return false;
    const dedupKey = JSON.stringify([task.childThreadId, task.boundRunId ?? task.id]);
    if (seen.has(dedupKey)) return false;
    seen.add(dedupKey);
    return true;
  });
  const openArtifact = (item: DeliverableArtifactItem, button: HTMLButtonElement) => {
    if (item.status !== "ready") return;
    if (item.isHistorical && !item.originRunId) return;
    reviewOutlet?.rememberReportTrigger?.(item.sourceThreadId, button);
    useRightPanelStore.getState().openFileTab(parentId, item.pathOrRef, undefined, item.sourceThreadId, {
      title: `${item.sourceLabel} · ${item.title}`,
      originTabId: memberTabId(item.sourceThreadId, item.delegationId, item.isHistorical),
      ...(item.originRunId ? { originRunId: item.originRunId } : {}),
      ...(item.kind === "html" || item.kind === "report" ? { staticPreview: true } : {}),
    });
  };
  const comparable = delivered.length === 2 &&
    delivered.every(task => results?.[task.id]?.delegationId === task.id && results[task.id]?.body);
  const pair = JSON.stringify(delivered.map(task => [task.id, task.boundRunId, task.resultDisposition]));
  if (comparison && comparison !== pair) setComparison(undefined);
  const compare = comparable && comparison === pair;
  if (!delivered.length) return null;
  const artifactMap = new Map<string, DeliverableArtifactItem>();
  const allPrLinks = new Map<string, ReturnType<typeof buildDeliverableArtifacts>["prLinks"][number]>();
  for (const task of delivered) {
    const member = memberByChild.get(task.childThreadId);
    const isHistorical = Boolean(member && member.latestDelegationId !== task.id);
    const meta = identityByChild.get(task.childThreadId);
    const { artifacts, prLinks } = buildDeliverableArtifacts({
      task,
      deliverables: results?.[task.id]?.deliverables ?? [],
      sourceLabel: meta?.tabTitle ?? name(task),
      isHistorical,
      unauthorized: member?.reuse.reasonCode === "caller_not_authorized",
    });
    for (const item of artifacts) {
      const existing = artifactMap.get(item.sourceKey);
      if (existing) {
        artifactMap.set(item.sourceKey, {
          ...existing,
          originRunId: existing.originRunId ?? item.originRunId,
          refCount: existing.refCount + item.refCount,
        });
      } else {
        artifactMap.set(item.sourceKey, item);
      }
    }
    for (const link of prLinks) {
      if (!allPrLinks.has(link.url)) allPrLinks.set(link.url, link);
    }
  }
  const allArtifacts = [...artifactMap.values()];
  return <section className="border-b border-hairline pb-3">
    <h2 className="text-base font-medium">{t("decisionResults")} · {delivered.length}</h2>
    <div className={compare ? "grid gap-4 @min-[660px]:grid-cols-2" : ""}>{delivered.map(task => {
      const meta = identityByChild.get(task.childThreadId);
      return <div key={task.id} className="min-w-0 break-words py-2">
        <button type="button" data-member-row={task.childThreadId} className="flex w-full items-center gap-2 rounded-md text-left hover:bg-hover" onClick={() => inspect(task.id)}>
          <FileText aria-hidden className="size-4 shrink-0" />
          <span data-i18n-preserve className="min-w-0 flex-1 font-medium">{meta?.displayName ?? name(task)}</span>
          {meta?.duplicated && meta.disambiguator && (
            <Badge tone="neutral"><span data-i18n-preserve>{meta.disambiguator}</span></Badge>
          )}
          {task.resultDisposition?.candidateRef && <span data-i18n-preserve className="max-w-[45%] break-all font-mono-code text-xs text-secondary">{task.resultDisposition.candidateRef}</span>}
          <ChevronRight aria-hidden className="size-4 shrink-0" />
        </button>
        <p className="pl-6 text-secondary">{task.resultDisposition?.disposition === "adopted" ? t("delegationDispositionAdopted") :
          task.resultDisposition?.disposition === "rejected" ? t("delegationDispositionRejected") : t("delegationDispositionPending")} {task.resultDisposition?.note}</p>
        {compare && <p data-i18n-preserve className="whitespace-pre-wrap break-words pl-6">{results?.[task.id]?.body}</p>}
      </div>;
    })}</div>
    {(allArtifacts.length > 0 || allPrLinks.size > 0) && (
      <div className="mt-2 space-y-2">
        <ArtifactCardGrid items={allArtifacts} onOpen={openArtifact} />
        {[...allPrLinks.values()].map(link => <PlainPrLink key={link.key} link={link} />)}
      </div>
    )}
    {comparable && <Button onClick={() => setComparison(compare ? undefined : pair)}>{t(compare ? "decisionClose" : "decisionCompare")}</Button>}
  </section>;
}
