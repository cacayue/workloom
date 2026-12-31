import { useId, useRef, useState } from "react";
import { CheckCircle2, FileEdit, History, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BoardBlock, ProposalResponseBody, ProposalResponseRecord } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ApiClientError } from "@/api/orpc-client";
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
export function ProposalCard({
  threadId,
  block,
  history,
  responses = [],
  offline = false,
  readOnly = false,
  onRespond,
  onConflictRefresh,
  footer,
}: {
  readonly threadId: string;
  readonly block: BoardBlock;
  readonly history?: readonly BoardBlock[] | undefined;
  readonly responses?: readonly ProposalResponseRecord[] | undefined;
  readonly offline?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onRespond?: RespondProposalFn | undefined;
  readonly onConflictRefresh?: (() => void) | undefined;
  readonly footer?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation("workbench");
  const feedbackId = useId();
  const versions = history && history.length > 0 ? history : [block];
  const latest = versions.at(-1)!;
  const [selectedRevision, setSelectedRevision] = useState<number>(latest.revision);
  const [prevLatestRevision, setPrevLatestRevision] = useState<number>(latest.revision);
  const [editingRevision, setEditingRevision] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState<"confirm" | "execute" | "revise" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localConfirmed, setLocalConfirmed] = useState<ProposalResponseRecord | null>(null);
  const [localRevisions, setLocalRevisions] = useState<readonly ProposalResponseRecord[]>([]);
  const pendingKeyRef = useRef<{ signature: string; key: string } | null>(null);

  if (latest.revision !== prevLatestRevision) {
    setPrevLatestRevision(latest.revision);
    setSelectedRevision(latest.revision);
    setEditingRevision(false);
    setErrorMsg(null);
  }

  const validSelected = versions.some(v => v.revision === selectedRevision)
    ? selectedRevision
    : latest.revision;
  const viewed = versions.find(v => v.revision === validSelected) ?? latest;
  const isLatest = viewed.revision === latest.revision && !latest.superseded;
  const hasNewerVersion = versions.some(v => v.revision > viewed.revision);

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

  const isReadOnly = !isLatest || viewed.superseded || Boolean(confirmedForViewed) || readOnly || !onRespond;
  const action = viewed.nextAction;
  const revising = revisionsForViewed.some(item => item.delivery?.status === "queued");
  const pending = isLatest && !revising && !readOnly && !offline && Boolean(onRespond);
  const canRespond = pending && !execution && submitting === null;
  const canAct = canRespond && !confirmedForViewed;
  const canExecute = canRespond && Boolean(action) && !editingRevision;

  function describeError(error: unknown, executing = false) {
    if (error instanceof ApiClientError) {
      switch (error.errorInfo.code) {
        case "Board:already_confirmed":
          return { message: t("proposalConflictConfirmed"), refresh: true, clearKey: true };
        case "Board:revision_conflict":
          return { message: t("proposalConflictSuperseded"), refresh: true, clearKey: true };
        case "Board:request_key_conflict":
          return { message: t("proposalActionConflict"), refresh: true, clearKey: true };
        case "Runtime:PendingRequestBlocksAction":
          return { message: t(executing ? "proposalExecutionBlocked" : "proposalRevisionPendingRequest"), refresh: false, clearKey: false };
        case "Runtime:PolicyNotAllowed":
          return { message: t(executing ? "proposalExecutionPolicy" : "proposalRevisionPolicyBlocked"), refresh: false, clearKey: false };
        default:
          if (error.status === 409) {
            return { message: t("proposalActionConflict"), refresh: true, clearKey: true };
          }
          return { message: error.errorInfo.message || t("proposalResponseFailed"), refresh: false, clearKey: false };
      }
    }
    return { message: t("proposalResponseFailed"), refresh: false, clearKey: false };
  }

  function requestKeyFor(signature: string) {
    if (pendingKeyRef.current?.signature === signature) return pendingKeyRef.current.key;
    const key = crypto.randomUUID();
    pendingKeyRef.current = { signature, key };
    return key;
  }

  async function handleConfirm(execute = false) {
    if (!onRespond || !(execute ? canExecute : canAct)) return;
    const signature = `${execute ? "execute" : "confirm"}:${block.blockId}:${latest.revision}`;
    const requestKey = requestKeyFor(signature);
    setSubmitting(execute ? "execute" : "confirm");
    setErrorMsg(null);
    try {
      const record = await onRespond(block.blockId, {
        requestKey,
        revision: latest.revision,
        ...(execute && action && { nextAction: action }),
        action: execute ? "execution_requested" : "confirmed",
      });
      pendingKeyRef.current = null;
      setLocalConfirmed(record);
      setEditingRevision(false);
    } catch (error) {
      const info = describeError(error, execute);
      if (info.clearKey) pendingKeyRef.current = null;
      setErrorMsg(info.message);
      if (info.refresh) onConflictRefresh?.();
    } finally {
      setSubmitting(null);
    }
  }

  async function handleSubmitRevision() {
    const note = feedback.trim();
    if (!onRespond || !canAct || !note) return;
    const signature = `revise:${block.blockId}:${latest.revision}:${note}`;
    const requestKey = requestKeyFor(signature);
    setSubmitting("revise");
    setErrorMsg(null);
    try {
      const record = await onRespond(block.blockId, {
        requestKey,
        revision: latest.revision,
        action: "revision_requested",
        note,
      });
      pendingKeyRef.current = null;
      setLocalRevisions(prev => [...prev, record]);
      setFeedback("");
      setEditingRevision(false);
    } catch (error) {
      const info = describeError(error);
      if (info.clearKey) pendingKeyRef.current = null;
      setErrorMsg(info.message);
      if (info.refresh) onConflictRefresh?.();
    } finally {
      setSubmitting(null);
    }
  }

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
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/70 px-3.5 py-2">
        <span data-i18n-preserve className="min-w-0 truncate text-sm font-medium text-primary">
          {viewed.title}
        </span>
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
                    setErrorMsg(null);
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
              <Button type="button" size="xs" variant="primary" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" disabled={!canExecute} onClick={() => void handleConfirm(true)}>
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
                        setErrorMsg(null);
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
                      onClick={() => void handleConfirm()}
                    >
                      {t(submitting === "confirm" ? "proposalConfirming" : action ? "proposalConfirmButton" : "proposalApprove")}
                    </Button>
                    {action && (
                      <Button type="button" size="xs" variant="primary" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" disabled={!canExecute} onClick={() => void handleConfirm(true)}>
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
                        onClick={() => void handleSubmitRevision()}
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
        {isLatest && errorMsg && <p role="alert" className="text-xs text-danger">{errorMsg}</p>}
        {footer}
      </div>
    </section>
  );
}
