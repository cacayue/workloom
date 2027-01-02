import { Collapsible } from "@base-ui/react/collapsible";
import {
  ChevronDown,
  ChevronRight,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { previewAttachment } from "./attachment-client";
import { MessageAttachments } from "./message-attachments";
import type { AttachmentRef, QueuePauseReason, QueueState } from "@workloom/contracts";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import {
  deriveAdmissionCapabilities,
  type AdmissionDisplayState,
  type AdmissionRecord,
} from "./admission-status";
import { ComposerPrimaryAction } from "./composer-primary-action";
import { QueueTray, type QueueTrayItem } from "./queue-tray";
import { TiptapComposer, type ComposerFocusHandle, type ComposerSubmission } from "./tiptap-composer";

export interface LaunchAdmissionViewProps {
  readonly threadTitle: string;
  readonly records: readonly AdmissionRecord[];
  readonly queueItems?: readonly QueueTrayItem[] | undefined;
  readonly queueState?: QueueState | undefined;
  readonly queuePauseReason?: QueuePauseReason | undefined;
  readonly draft: string;
  readonly onDraftChange: (value: string) => void;
  readonly onSendDraft: (submission: ComposerSubmission) => void;
  readonly onCancelItem: (record: AdmissionRecord) => void;
  readonly onRetryItem: (record: AdmissionRecord) => void;
  readonly onReviseSubmit: (original: AdmissionRecord, submission: ComposerSubmission) => void;
  readonly onReconcileItem: (record: AdmissionRecord) => void;
  readonly onStopItem: (record: AdmissionRecord) => void;
  readonly reopened?: boolean | undefined;
  readonly notice?: { readonly tone: "neutral" | "sage" | "amber" | "danger"; readonly text: string } | null | undefined;
  readonly busy?: boolean | undefined;
  readonly defaultExpandedDetails?: boolean | undefined;
  readonly revisingCommandId?: string | null | undefined;
  readonly onRevisingCommandIdChange?: ((commandId: string | null) => void) | undefined;
  readonly stashedDraft?: string | null | undefined;
  readonly onStashedDraftChange?: ((draft: string | null) => void) | undefined;
  readonly toolbarSlot?: ReactNode;
  readonly className?: string | undefined;
}

const stateTone = {
  saving: "muted",
  saved_waiting: "amber",
  starting: "amber",
  running: "sage",
  stopping: "amber",
  not_executed: "danger",
  unknown_outcome: "stale",
  cancelled: "muted",
} as const satisfies Record<AdmissionDisplayState, "muted" | "amber" | "sage" | "danger" | "stale">;

export function AdmissionBubble({ prompt, attachments, attachmentNames = [], superseded = false }: {
  prompt: string;
  attachments?: readonly AttachmentRef[] | undefined;
  attachmentNames?: readonly string[];
  superseded?: boolean;
}) {
  if (attachments?.length) {
    return <div className={cn("grid min-w-0 justify-items-end gap-2", superseded && "opacity-65")}>
      <MessageAttachments items={attachments.map(previewAttachment)} />
      {prompt && <AdmissionBubble prompt={prompt} />}
    </div>;
  }
  return (
    <div
      className={cn(
        "ml-auto w-fit max-w-[90%] rounded-xl bg-subtle px-4 py-2.5 text-body text-primary [overflow-wrap:anywhere] sm:max-w-[80%]",
        superseded && "opacity-65",
      )}
    >
      <p className="whitespace-pre-wrap">{prompt}</p>
      {attachmentNames.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {attachmentNames.map((name, index) => (
            <span
              key={index}
              className="inline-flex max-w-full items-center gap-1 rounded-sm border border-hairline bg-surface px-1.5 py-0.5 font-mono-code text-micro text-secondary"
            >
              <Paperclip className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{name}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function AdmissionDetailsList({
  record,
  queueCount,
  queueState,
}: {
  readonly record: AdmissionRecord;
  readonly queueCount: number;
  readonly queueState: QueueState;
}) {
  const { t } = useTranslation("workbench");
  const progressLabel =
    record.runStatus === "cancelled" && record.receipt?.runId != null
      ? t("laValueStopped")
      : record.stopRequested && record.runStatus === "running"
        ? t("laValueStopping")
        : record.nativeLaunch === "confirmed_started"
          ? t("laValueConfirmedStarted")
          : record.nativeLaunch === "preparing"
            ? t("laValuePreparing")
            : t("laValueNotStarted");

  const queueLabel =
    queueCount === 0
      ? t("laValueQueueNone")
      : queueState === "paused"
        ? t("laValueQueueHeld", { count: queueCount })
        : t("laValueQueueActive", { count: queueCount });

  const rows: readonly { readonly key: string; readonly label: string; readonly value: string; readonly mono?: boolean }[] = [
    { key: "cmd", label: t("laDetailCommandId"), value: record.commandId, mono: true },
    {
      key: "input",
      label: t("laDetailInputId"),
      value: record.receipt?.inputId ?? t("laValueNone"),
      mono: record.receipt?.inputId != null,
    },
    {
      key: "run",
      label: t("laDetailRunId"),
      value: record.receipt?.runId ?? t("laValueNotStarted"),
      mono: record.receipt?.runId != null,
    },
    {
      key: "at",
      label: t("laDetailAcceptedAt"),
      value: record.receipt?.acceptedAt ?? t("laValueNone"),
      mono: record.receipt?.acceptedAt != null,
    },
    { key: "progress", label: t("laDetailNativeLaunch"), value: progressLabel },
    { key: "attempts", label: t("laDetailAttempts"), value: String(record.submissionCount), mono: true },
    { key: "queue", label: t("laDetailQueueEffect"), value: queueLabel },
    ...(record.retryOfInputId
      ? [{ key: "retryOf", label: t("laDetailRetryOf"), value: record.retryOfInputId, mono: true }]
      : []),
    ...(record.supersededByInputId
      ? [{ key: "supersededBy", label: t("laDetailSupersededBy"), value: record.supersededByInputId, mono: true }]
      : []),
  ];

  return (
    <CollapsiblePanel>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 rounded-lg bg-subtle/60 px-3 py-2.5 text-meta sm:grid-cols-[88px_minmax(0,1fr)]">
        {rows.map(row => (
          <div key={row.key} className="contents">
            <dt className="text-muted">{row.label}</dt>
            <dd className={cn("min-w-0 text-primary [overflow-wrap:anywhere]", row.mono && "font-mono-code")}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </CollapsiblePanel>
  );
}

function AdmissionStatusFooter({
  record,
  queueCount,
  queueState,
  busy,
  isRevising,
  detailsOpen,
  onDetailsOpenChange,
  onCancel,
  onRetry,
  onReviseStart,
  onReconcile,
  onStop,
}: {
  readonly record: AdmissionRecord;
  readonly queueCount: number;
  readonly queueState: QueueState;
  readonly busy: boolean;
  readonly isRevising: boolean;
  readonly detailsOpen: boolean;
  readonly onDetailsOpenChange: (open: boolean) => void;
  readonly onCancel: () => void;
  readonly onRetry: () => void;
  readonly onReviseStart: () => void;
  readonly onReconcile: () => void;
  readonly onStop: () => void;
}) {
  const { t } = useTranslation("workbench");
  const caps = deriveAdmissionCapabilities(record);

  const labelMap: Record<AdmissionDisplayState, string> = {
    saving: t("laStateSaving"),
    saved_waiting: t("laStateSavedWaiting"),
    starting: t("laStateStarting"),
    running: t("laStateRunning"),
    stopping: t("laStateStopping"),
    not_executed: t("laStateNotExecuted"),
    unknown_outcome: t("laStateUnknownOutcome"),
    cancelled: t("laStateCancelled"),
  };

  const isAnomaly = !caps.superseded && (caps.state === "not_executed" || caps.state === "unknown_outcome");
  const statusLabel = caps.superseded ? t("laStateSuperseded") : labelMap[caps.state];
  const dotTone = caps.superseded ? "muted" : stateTone[caps.state];

  const detailsTrigger = (
    <Collapsible.Trigger
      className="inline-flex min-h-6 cursor-pointer items-center gap-0.5 rounded-sm px-1 text-meta text-muted hover:bg-hover hover:text-primary"
    >
      {detailsOpen ? (
        <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
      )}
      <span>{detailsOpen ? t("laActionHideDetails") : t("laActionDetails")}</span>
    </Collapsible.Trigger>
  );

  // Only anomalous states expand a recovery surface; normal states stay compact below the bubble.
  if (isAnomaly) {
    return (
      <Collapsible.Root
        open={detailsOpen}
        onOpenChange={onDetailsOpenChange}
        data-admission-state={caps.state}
        data-command-id={record.commandId}
        className={cn(
          "ml-auto w-full max-w-[96%] rounded-lg border bg-surface px-3 py-2.5 sm:max-w-[82%]",
          caps.state === "not_executed" ? "border-danger/30" : "border-stale/35",
          isRevising && "border-amber/45 bg-draft",
        )}
      >
        <div role="alert" className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusDot tone={dotTone} />
            <span className="text-ui text-primary">{statusLabel}</span>
          </div>
          {record.preflightError && caps.state === "not_executed" && (
            <p className="text-meta text-danger [overflow-wrap:anywhere]">
              {record.preflightError.message}
            </p>
          )}
          <p className="text-meta text-secondary [overflow-wrap:anywhere]">
            {caps.state === "unknown_outcome" ? t("laDescUnknownOutcome") : t("laDescNotExecuted")}
          </p>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          {detailsTrigger}
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {caps.canReconcile && (
              <Button size="xs" variant="ink" disabled={busy} onClick={onReconcile}>
                <RefreshCw className="size-3" aria-hidden="true" />
                {t("laActionReconcileOutcome")}
              </Button>
            )}
            {caps.canRetryInPlace && (
              <Button size="xs" variant="ink" disabled={busy} onClick={onRetry}>
                <RotateCcw className="size-3" aria-hidden="true" />
                {t("laActionRetry")}
              </Button>
            )}
            {caps.canRevise && (
              <Button size="xs" variant="outline" disabled={busy} onClick={onReviseStart}>
                {t("laActionRevise")}
              </Button>
            )}
            {caps.canCancel && (
              <Button size="xs" variant="danger" disabled={busy} onClick={onCancel}>
                <X className="size-3" aria-hidden="true" />
                {t("laActionCancel")}
              </Button>
            )}
          </div>
        </div>

        <AdmissionDetailsList record={record} queueCount={queueCount} queueState={queueState} />
      </Collapsible.Root>
    );
  }

  return (
    <Collapsible.Root
      open={detailsOpen}
      onOpenChange={onDetailsOpenChange}
      data-admission-state={caps.superseded ? "superseded" : caps.state}
      data-command-id={record.commandId}
      className="ml-auto w-full max-w-[96%] sm:max-w-[82%]"
    >
      <div
        className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-meta text-secondary"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <StatusDot
            tone={dotTone}
            pulse={!caps.superseded && (caps.state === "running" || caps.state === "starting" || caps.state === "stopping")}
          />
          <output>{statusLabel}</output>
        </span>
        {record.retryOfInputId && (
          <Badge tone="neutral">{t("laBadgeLinkedRevision", { id: record.retryOfInputId })}</Badge>
        )}
        {caps.canReconcile && (
          <Button size="xs" variant="ghost" disabled={busy} onClick={onReconcile} className="text-secondary">
            {t("laActionReconcileReceipt")}
          </Button>
        )}
        {caps.canCancel && (
          <Button size="xs" variant="ghost" disabled={busy} onClick={onCancel} className="hover:text-danger">
            {t("laActionCancel")}
          </Button>
        )}
        {caps.canStop && (
          <Button size="xs" variant="ghost" disabled={busy} onClick={onStop} className="hover:text-danger">
            <Square className="size-2.5 fill-current" aria-hidden="true" />
            {t("laActionStop")}
          </Button>
        )}
        {detailsTrigger}
      </div>
      <AdmissionDetailsList record={record} queueCount={queueCount} queueState={queueState} />
    </Collapsible.Root>
  );
}

export function LaunchAdmissionView({
  threadTitle,
  records,
  queueItems = [],
  queueState = "active",
  queuePauseReason = null,
  draft,
  onDraftChange,
  onSendDraft,
  onCancelItem,
  onRetryItem,
  onReviseSubmit,
  onReconcileItem,
  onStopItem,
  reopened = false,
  notice = null,
  busy = false,
  defaultExpandedDetails = false,
  revisingCommandId,
  onRevisingCommandIdChange,
  stashedDraft: controlledStashedDraft,
  onStashedDraftChange,
  toolbarSlot,
  className,
}: LaunchAdmissionViewProps) {
  const { t } = useTranslation("workbench");
  const composerRef = useRef<ComposerFocusHandle>(null);
  const [expandedIds, setExpandedIds] = useState<Readonly<Record<string, boolean>>>(() => {
    if (!defaultExpandedDetails) return {};
    return Object.fromEntries(records.map(item => [item.commandId, true]));
  });
  const [internalRevisingId, setInternalRevisingId] = useState<string | null>(null);
  const [internalStashedDraft, setInternalStashedDraft] = useState<string | null>(null);

  const revisingId = revisingCommandId !== undefined ? revisingCommandId : internalRevisingId;
  const stashedDraft = controlledStashedDraft !== undefined ? controlledStashedDraft : internalStashedDraft;

  const setRevisingId = (next: string | null) => {
    if (revisingCommandId === undefined) setInternalRevisingId(next);
    onRevisingCommandIdChange?.(next);
  };
  const setStashedDraft = (next: string | null) => {
    if (controlledStashedDraft === undefined) setInternalStashedDraft(next);
    onStashedDraftChange?.(next);
  };

  const revisingRecord = revisingId
    ? records.find(item => item.commandId === revisingId) ?? null
    : null;
  const staleReviseLock = revisingId !== null && revisingRecord === null;

  function startRevise(record: AdmissionRecord) {
    if (revisingId === null) {
      setStashedDraft(draft);
    }
    setRevisingId(record.commandId);
    onDraftChange(record.prompt);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  function cancelRevise() {
    setRevisingId(null);
    if (stashedDraft !== null) {
      onDraftChange(stashedDraft);
      setStashedDraft(null);
    }
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  function handleSubmit(submission: ComposerSubmission) {
    if (!submission.prompt.trim()) return;
    if (staleReviseLock) return;
    if (revisingRecord) {
      onReviseSubmit(revisingRecord, submission);
      setRevisingId(null);
      if (stashedDraft !== null) {
        onDraftChange(stashedDraft);
        setStashedDraft(null);
      } else {
        onDraftChange("");
      }
      requestAnimationFrame(() => composerRef.current?.focus());
      return;
    }
    onSendDraft(submission);
  }

  const hasText = draft.trim().length > 0;
  const hasPendingLocal = records.some(item => item.persistence === "local_only");
  const primaryMode = staleReviseLock
    ? "blocked"
    : revisingRecord
      ? hasText ? "edit_save" : "blocked"
      : hasText ? "send" : "blocked";

  return (
    <div className={cn("flex min-h-dvh min-w-0 flex-col bg-canvas text-primary", className)}>
      <header className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="min-w-0 truncate text-page-title text-primary">{threadTitle}</h1>
          {reopened && <Badge tone="neutral">{t("laReopenedBadge")}</Badge>}
        </div>
        {toolbarSlot && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">{toolbarSlot}</div>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-4 px-4 py-6">
          {reopened && (
            <Banner tone="neutral" role="note">
              {hasPendingLocal ? t("laReopenedBannerPending") : t("laReopenedBanner")}
            </Banner>
          )}

          {notice && (
            <Banner
              tone={notice.tone}
              role={notice.tone === "danger" || notice.tone === "amber" ? "alert" : "note"}
            >
              {notice.text}
            </Banner>
          )}

          <ol aria-label={t("laStreamLabel")} className="space-y-5">
            {records.map(record => {
              const caps = deriveAdmissionCapabilities(record);
              const detailsOpen = expandedIds[record.commandId] ?? false;

              return (
                <li key={record.commandId}>
                  <article className="space-y-1.5">
                    <AdmissionBubble prompt={record.prompt} attachmentNames={record.attachmentNames} superseded={caps.superseded} />

                    <AdmissionStatusFooter
                      record={record}
                      queueCount={queueItems.length}
                      queueState={queueState}
                      busy={busy}
                      isRevising={revisingId === record.commandId}
                      detailsOpen={detailsOpen}
                      onDetailsOpenChange={open =>
                        setExpandedIds(prev => ({ ...prev, [record.commandId]: open }))
                      }
                      onCancel={() => onCancelItem(record)}
                      onRetry={() => {
                        onRetryItem(record);
                        requestAnimationFrame(() => composerRef.current?.focus());
                      }}
                      onReviseStart={() => startRevise(record)}
                      onReconcile={() => onReconcileItem(record)}
                      onStop={() => onStopItem(record)}
                    />

                    {record.assistantText && (
                      <div className="max-w-[92%] pt-2 text-body text-primary [overflow-wrap:anywhere]">
                        <p className="whitespace-pre-wrap">{record.assistantText}</p>
                      </div>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        </div>
      </main>

      <footer className="border-t border-hairline bg-surface/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto w-full max-w-[760px] space-y-2">
          {queueItems.length > 0 && (
            <QueueTray
              items={queueItems}
              queueState={queueState}
              queuePauseReason={queuePauseReason}
              canSteer={false}
              wrapPromptOnMobile
              className="mb-1"
            />
          )}

          {revisingRecord && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber/35 bg-draft px-3 py-2 text-meta"
            >
              <output className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-amber [overflow-wrap:anywhere]">
                  {t("laRevisingBanner")}
                </span>
                {stashedDraft && stashedDraft.trim().length > 0 && (
                  <span className="block text-secondary">{t("laNextDraftPreserved")}</span>
                )}
              </output>
              <Button size="xs" variant="outline" onClick={cancelRevise}>
                {t("laActionCancelRevise")}
              </Button>
            </div>
          )}

          <TiptapComposer
            editorRef={composerRef}
            inputId="launch-admission-composer"
            value={draft}
            onChange={onDraftChange}
            onSubmit={handleSubmit}
            fileState={{ status: "unbound" }}
            placeholder={revisingRecord ? t("laRevisePlaceholder") : t("laComposerPlaceholder")}
            primaryAction={submit => (
              <ComposerPrimaryAction
                mode={primaryMode}
                type="button"
                blockedReason={t("laComposerSendLabel")}
                onAction={() => submit()}
              />
            )}
          />
        </div>
      </footer>
    </div>
  );
}
