import { MemberOutcome } from "./member-outcome";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { isAccessDenied } from "@/api/member-access";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { CheckCircle2, FileEdit, History, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BoardBlock, ProposalResponseBody, ProposalResponseRecord } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ApiClientError } from "@/api/orpc-client";
import { isSendRejected } from "./thread-failure";
import { useThreadView } from "./thread-store";

function ExecutionStatus({ threadId, inputId }: { threadId: string; inputId: string }) {
  const { t } = useTranslation("workbench");
  const run = useThreadView(threadId)?.snapshot.runs.find(item => item.inputId === inputId);
  const labels = {
    accepted: t("proposalExecutionAccepted"),
    queued: t("proposalExecutionQueued"),
    running: t("proposalExecutionRunning"),
    succeeded: t("proposalExecutionSucceeded"),
    failed: t("proposalExecutionFailed"),
    cancelled: t("proposalExecutionCancelled"),
  };
  return <output className="text-xs text-muted">{labels[run?.status ?? "accepted"]}</output>;
}

export type RespondProposalFn = (
  blockId: string,
  body: ProposalResponseBody,
) => Promise<ProposalResponseRecord>;

function proposalMarkdown(markdown: string, muted: boolean) {
  return (
    <div
      data-i18n-preserve
      className={cn(
        "space-y-2 text-sm leading-6 [overflow-wrap:anywhere] [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3",
        "[&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_pre]:whitespace-pre-wrap",
        "[&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:w-full [&_td]:p-1",
        muted && "text-secondary",
      )}
    >
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          h1: "h4",
          h2: "h4",
          h3: "h4",
          h4: "h4",
          h5: "h4",
          h6: "h4",
          a: ({ children }) => <span>{children}</span>,
          img: ({ alt }) => <span>{alt}</span>,
          input: ({ checked }) => (checked ? "☑" : "☐"),
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}

/**
 * Structured proposal card backed strictly by WorkingBoardStore `kind === "proposal"` records.
 * Plain Markdown is never upgraded into this card, and confirming never triggers execution.
 */
interface ProposalCardProps {
  readonly threadId: string;
  readonly block: BoardBlock;
  readonly history?: readonly BoardBlock[] | undefined;
  readonly responses?: readonly ProposalResponseRecord[] | undefined;
  readonly offline?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onRespond?: RespondProposalFn | undefined;
  readonly onConflictRefresh?: (() => void) | undefined;
  readonly footer?: React.ReactNode;
}

export function ProposalCard(props: ProposalCardProps) {
  const latest = props.history?.at(-1) ?? props.block;
  const identity = JSON.stringify([props.threadId, props.block.blockId, latest.revision]);
  return <ProposalVersion key={identity} {...props} />;
}

const changes = new EventTarget();

function subscribe(listener: () => void) {
  changes.addEventListener("change", listener);
  window.addEventListener("storage", listener);
  return () => {
    changes.removeEventListener("change", listener);
    window.removeEventListener("storage", listener);
  };
}

function readGuard(key: string) {
  try { return localStorage.getItem(key); }
  catch { return undefined; }
}

function releaseGuard(key: string, value: string) {
  if (readGuard(key) !== value) return;
  try { localStorage.removeItem(key); }
  catch { return; }
  changes.dispatchEvent(new Event("change"));
}

function receiptIdentity(record: ProposalResponseBody) {
  return JSON.stringify([record.action, record.requestKey]);
}

function pendingLabel(identity: string) {
  try {
    const [action] = JSON.parse(identity);
    if (action === "execution_requested") return "proposalExecutionPending";
    if (action === "revision_requested") return "proposalRevisionPending";
    if (action === "confirmed") return "proposalConfirmationPending";
  } catch {
    // Keep an unreadable guard read-only.
  }
  return "proposalPendingLabel";
}

function ProposalVersion({
  threadId,
  block,
  history,
  responses = [],
  offline = false,
  readOnly = false,
  onRespond,
  onConflictRefresh,
  footer,
}: ProposalCardProps) {
  const { t, i18n } = useTranslation("workbench");
  const feedbackId = useId();
  const versions = history && history.length > 0 ? history : [block];
  const latest = versions.at(-1)!;
  const [selectedRevision, setSelectedRevision] = useState<number>(latest.revision);
  const [editingRevision, setEditingRevision] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState<"confirm" | "execute" | "revise" | null>(null);
  const [denied, setDenied] = useState(false);
  const [attempted, setAttempted] = useState<string>();
  const [failure, setFailure] = useState<{ message: string; refresh: boolean } | null>(null);
  const [localConfirmed, setLocalConfirmed] = useState<ProposalResponseRecord | null>(null);
  const [localRevisions, setLocalRevisions] = useState<readonly ProposalResponseRecord[]>([]);
  const validSelected = versions.some(v => v.revision === selectedRevision)
    ? selectedRevision
    : latest.revision;
  const viewed = versions.find(v => v.revision === validSelected) ?? latest;
  const isLatest = viewed.revision === latest.revision && !latest.superseded;
  const hasNewerVersion = versions.some(v => v.revision > viewed.revision);

  const guardKey = "workloom:proposal:v1:" + JSON.stringify([threadId, block.blockId, viewed.revision]);
  const guard = useSyncExternalStore(subscribe, () => readGuard(guardKey), () => null);
  const matched = guard != null && responses.some(item => item.blockId === block.blockId &&
    item.revision === viewed.revision && receiptIdentity(item) === guard);
  useEffect(() => {
    if (guard && matched) releaseGuard(guardKey, guard);
  }, [guardKey, guard, matched]);
  const checking = guard != null && !matched;

  const byRequestKey = new Map<string, ProposalResponseRecord>();
  for (const item of responses) {
    if (item.blockId === block.blockId) byRequestKey.set(item.requestKey, item);
  }
  if (localConfirmed && localConfirmed.blockId === block.blockId && !byRequestKey.has(localConfirmed.requestKey)) {
    byRequestKey.set(localConfirmed.requestKey, localConfirmed);
  }
  for (const item of localRevisions) {
    if (item.blockId === block.blockId && !byRequestKey.has(item.requestKey)) {
      byRequestKey.set(item.requestKey, item);
    }
  }
  const blockResponses = [...byRequestKey.values()];
  const execution = blockResponses.find(
    item => item.revision === viewed.revision && item.action === "execution_requested",
  );
  const confirmedForViewed = execution ?? blockResponses.find(
    item => item.revision === viewed.revision && item.action === "confirmed",
  );
  const revisionsForViewed = blockResponses.filter(
    item => item.revision === viewed.revision && item.action === "revision_requested",
  );

  const isReadOnly = checking || !isLatest || viewed.superseded || Boolean(confirmedForViewed) || readOnly || !onRespond;
  const action = viewed.nextAction;
  const revising = revisionsForViewed.some(item => item.delivery?.status === "queued");
  const pending = !checking && isLatest && !revising && !readOnly && !offline && Boolean(onRespond);
  const canRespond = pending && !execution && submitting === null;
  const canAct = canRespond && !confirmedForViewed;
  const canExecute = canRespond && Boolean(action) && !editingRevision;

  function describeError(error: unknown, executing = false) {
    if (error instanceof ApiClientError) {
      switch (error.errorInfo.code) {
        case "Board:already_confirmed":
          return { message: t("proposalConflictConfirmed"), refresh: true };
        case "Board:revision_conflict":
          return { message: t("proposalConflictSuperseded"), refresh: true };
        case "Board:request_key_conflict":
          return { message: t("proposalActionConflict"), refresh: true };
        case "Runtime:PendingRequestBlocksAction":
          return { message: t(executing ? "proposalExecutionBlocked" : "proposalRevisionPendingRequest"), refresh: false };
        case "Runtime:PolicyNotAllowed":
          return { message: t(executing ? "proposalExecutionPolicy" : "proposalRevisionPolicyBlocked"), refresh: false };
        default:
          if (error.status === 409) {
            return { message: t("proposalActionConflict"), refresh: true };
          }
          return { message: t("proposalResponseFailed"), refresh: false };
      }
    }
    return { message: t("proposalResponseFailed"), refresh: false };
  }

  async function submit(kind: "confirm" | "execute" | "revise") {
    if (!onRespond || !(kind === "execute" ? canExecute : canAct)) return;
    if (kind === "revise" && !feedback.trim()) return;
    const body: ProposalResponseBody = {
      requestKey: crypto.randomUUID(),
      revision: latest.revision,
      action: kind === "execute" ? "execution_requested" : kind === "confirm" ? "confirmed" : "revision_requested",
      ...(kind === "execute" && action && { nextAction: action }),
      ...(kind === "revise" && { note: feedback.trim() }),
    };
    const identity = receiptIdentity(body);
    const existing = readGuard(guardKey);
    if (existing === undefined) return setFailure({ message: t("inputNotSent"), refresh: false });
    if (existing !== null) return;
    try { localStorage.setItem(guardKey, identity); }
    catch { return setFailure({ message: t("inputNotSent"), refresh: false }); }
    setAttempted(identity);
    setSubmitting(kind);
    setFailure(null);
    changes.dispatchEvent(new Event("change"));
    try {
      const record = await onRespond(block.blockId, body);
      if (record.blockId !== block.blockId || record.revision !== latest.revision ||
          receiptIdentity(record) !== identity) return;
      if (kind === "revise") {
        setLocalRevisions(prev => [...prev, record]);
        setFeedback("");
      } else {
        setLocalConfirmed(record);
      }
      setEditingRevision(false);
      releaseGuard(guardKey, identity);
    } catch (error) {
      if (error instanceof ApiClientError && (error.errorInfo.code === "Board:caller_not_authorized" ||
          (isAccessDenied(error) && error.errorInfo.code !== "Runtime:PolicyNotAllowed"))) {
        if (isSendRejected(error)) releaseGuard(guardKey, identity);
        setDenied(true);
        onConflictRefresh?.();
        return;
      }
      if (!isSendRejected(error) || readGuard(guardKey) !== identity) return;
      releaseGuard(guardKey, identity);
      setFailure(describeError(error, kind === "execute"));
    } finally {
      setSubmitting(null);
    }
  }

  if (denied) return <p role="alert">{t("proposalUnavailable")}</p>;
  return (
    <section
      aria-label={block.title}
      data-proposal-card={block.blockId}
      data-proposal-version={viewed.revision}
      data-proposal-readonly={isReadOnly ? "true" : "false"}
      className={cn(
        "overflow-hidden rounded-xl border bg-surface",
        pending && !confirmedForViewed ? "border-blue/40" : "border-hairline",
      )}
    >
      <header className="@container/thread-header flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/70 px-3.5 py-2">
        <span data-i18n-preserve className="min-w-0 truncate text-sm font-medium text-primary">
          {viewed.title}
        </span>
        {checking && !submitting && !readOnly && onRespond && <MemberOutcome key={guard}
          label={t(pendingLabel(guard))} initialOpen={attempted === guard}
          description={t("proposalCheckReceipt", { title: viewed.title, version: viewed.revision })}
          disabled={offline || !onConflictRefresh} check={() => onConflictRefresh?.()} />}
        {versions.length === 1 && <Badge tone="neutral">v{viewed.revision}</Badge>}
        {confirmedForViewed ? (
          <output
            data-proposal-receipt={block.blockId}
            className="ml-auto flex items-center gap-1 whitespace-nowrap text-xs font-medium text-sage"
          >
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            <time dateTime={confirmedForViewed.decidedAt} className="tabular-nums">
              {new Date(confirmedForViewed.decidedAt).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })}
            </time>
            <span>{t("proposalConfirmedReceipt")}</span>
          </output>
        ) : (
          <span className="ml-auto">
            <Badge tone={pending ? "blue" : "neutral"}>
              {t(revising && isLatest ? "proposalRevising" : pending ? "proposalBadgeCurrent" : "proposalBadgeReadOnly")}
            </Badge>
          </span>
        )}
      </header>

      {versions.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-canvas/50 px-3.5 py-1.5 text-xs">
          <History aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
          <div role="tablist" aria-label={t("proposalVersions")} className="flex flex-wrap items-center gap-1">
            {versions.map(entry => {
              const active = entry.revision === viewed.revision;
              const entryLatest = entry.revision === latest.revision && !latest.superseded;
              return (
                <button
                  key={entry.revision}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-proposal-tab={`v${entry.revision}`}
                  onClick={() => {
                    setEditingRevision(false);
                    setFailure(null);
                    setAttempted(undefined);
                    setSelectedRevision(entry.revision);
                  }}
                  className={cn(
                    "cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-1 focus-visible:outline-offset-1",
                    active
                      ? "border-strong bg-surface text-primary"
                      : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  v{entry.revision}
                  {entryLatest ? "" : t("proposalOldSuffix")}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!isLatest && (
        <div className="flex items-center gap-2 border-b border-hairline bg-amber-soft/25 px-3.5 py-1.5 text-xs text-amber">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            {t("proposalOldVersionBanner", { viewed: viewed.revision, latest: latest.revision })}
          </span>
        </div>
      )}

      <div className="space-y-3 px-3.5 py-3">
        {proposalMarkdown(viewed.markdown, !isLatest || viewed.superseded)}

        {revisionsForViewed.length > 0 && (
          <div className="space-y-1.5">
            {revisionsForViewed.map(item => {
              const queued = item.delivery?.status === "queued";
              const statusText = queued
                ? hasNewerVersion
                  ? t("proposalRevisionQueuedWithNewer", { latest: latest.revision })
                  : t("proposalRevisionQueued")
                : hasNewerVersion
                  ? t("proposalRevisionLegacyWithNewer", { latest: latest.revision })
                  : t("proposalRevisionNotSent");
              return (
                <output
                  key={item.requestKey}
                  data-proposal-delivery={queued ? (hasNewerVersion ? "superseded" : "queued") : "legacy"}
                  className="block rounded-lg border border-blue/25 bg-blue-soft/20 px-3 py-1.5 text-xs text-primary"
                >
                  <span data-i18n-preserve className="break-words">
                    {t("proposalRevisionRecorded", { note: item.note ?? "" })}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted">
                    {statusText} ·{" "}
                    <time dateTime={item.decidedAt}>
                      {new Date(item.decidedAt).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })}
                    </time>
                  </span>
                </output>
              );
            })}
          </div>
        )}

        {execution?.delivery ? (
          <ExecutionStatus threadId={threadId} inputId={execution.delivery.inputId} />
        ) : confirmedForViewed && action && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-xs text-muted [overflow-wrap:anywhere]">{action.scope}</p>
            {isLatest && !readOnly && onRespond && (
              <Button type="button" size="xs" variant="primary" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" disabled={!canExecute} onClick={() => void submit("execute")}>
                {submitting === "execute" ? t("proposalConfirming") : action.label}
              </Button>
            )}
          </div>
        )}

        {isLatest && !confirmedForViewed && !revising && (
          <div className="space-y-2 border-t border-hairline pt-2.5">
            {offline ? (
              <p className="text-xs text-amber">{t("proposalResponseOffline")}</p>
            ) : readOnly || !onRespond ? (
              <p className="text-xs text-muted">{t("proposalReadOnlyArchived")}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {action && <span className="min-w-0 text-xs text-muted [overflow-wrap:anywhere]">{action.scope}</span>}
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={!canAct}
                      onClick={() => {
                        setFailure(null);
                        setEditingRevision(prev => !prev);
                      }}
                    >
                      <FileEdit aria-hidden="true" className="size-3" />
                      <span>{t(editingRevision ? "proposalHideRevisionForm" : "proposalRequestRevision")}</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant={action ? "outline" : "primary"}
                      disabled={!canAct || editingRevision}
                      onClick={() => void submit("confirm")}
                    >
                      {t(submitting === "confirm" ? "proposalConfirming" : action ? "proposalConfirmButton" : "proposalApprove")}
                    </Button>
                    {action && (
                      <Button type="button" size="xs" variant="primary" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" disabled={!canExecute} onClick={() => void submit("execute")}>
                        {submitting === "execute" ? t("proposalConfirming") : t("proposalApproveAndAct", { action: action.label })}
                      </Button>
                    )}
                  </div>
                </div>

                {editingRevision && (
                  <div className="space-y-2 rounded-lg border border-hairline bg-subtle/60 p-2.5">
                    <label className="block text-xs font-medium text-primary" htmlFor={feedbackId}>
                      {t("proposalFeedbackLabel", { next: latest.revision + 1 })}
                    </label>
                    <textarea
                      id={feedbackId}
                      value={feedback}
                      onChange={e => setFeedback(e.target.value)}
                      rows={2}
                      disabled={submitting !== null}
                      placeholder={t("proposalFeedbackPlaceholder")}
                      className="w-full resize-none rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-primary placeholder:text-muted focus:border-strong focus:outline-none disabled:opacity-60"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={submitting !== null}
                        onClick={() => setEditingRevision(false)}
                      >
                        {t("proposalCancel")}
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="primary"
                        disabled={!canAct || !feedback.trim()}
                        onClick={() => void submit("revise")}
                      >
                        {t(submitting === "revise" ? "proposalSubmittingRevision" : "proposalSubmitRevision")}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {isLatest && !checking && !readOnly && failure && <MessageDialog open title={t("proposalRejectedTitle")}
          description={failure.message} onClose={() => {
            setFailure(null);
            if (failure.refresh) onConflictRefresh?.();
          }} closeLabel={t("outcomeClose")} />}
        {footer}
      </div>
    </section>
  );
}
