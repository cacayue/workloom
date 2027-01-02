import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Pencil,
  Play,
  X,
} from "lucide-react";
import type {
  AttachmentRef,
  ContinuationMeta,
  ErrorInfo,
  InputSourceKind,
  PromptFragment,
  QueuePauseReason,
  QueueState,
} from "@workloom/contracts";
import { previewAttachment } from "./attachment-client";
import { AttachmentPreview } from "./attachment-preview";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { formatPromptFragmentsText, resolveExactPromptFragments } from "./composer-review";
import { formatPreflightError } from "./thread-failure";
import { canReviseQueued } from "./queue-actions";
import { cn } from "@/lib/cn";

export interface QueueTrayItem {
  readonly id: string;
  readonly prompt: string;
  readonly promptFragments?: readonly PromptFragment[] | undefined;
  readonly steerDisabledReason?: string;
  readonly needsModel?: boolean;
  readonly sourceKind: InputSourceKind;
  readonly targetRunId?: string | null;
  readonly continuation?: ContinuationMeta | null;
  readonly position?: number;
  readonly lastPreflightError?: ErrorInfo | null;
  /** Optional lightweight labels describing model/option/policy overrides for this queued item. */
  readonly configDiffLabels?: readonly string[];
  readonly attachments?: readonly AttachmentRef[];
  readonly attachmentCount?: number;
}

export interface QueueTrayProps {
  checkingInputs?: readonly string[] | undefined;
  items: readonly QueueTrayItem[];
  heldRun?: boolean;
  queueState: QueueState;
  queuePauseReason: QueuePauseReason;
  /** Explicit preflight error to display; falls back to the head item's `lastPreflightError`. */
  preflightError?: ErrorInfo | null | undefined;
  /** True when an active run accepts immediate steering. */
  canSteer: boolean;
  /** Tooltip explanation when "Send now (Steer)" is disabled. */
  steerDisabledReason?: string | undefined;
  /** ID of the queued item currently pulled back into the composer for editing. */
  editingInputId?: string | null | undefined;
  /** Disables queue item mutations while a request or cooldown is in flight. */
  busy?: boolean | undefined;
  /** Maximum items visible when collapsed (default: 3). */
  collapseLimit?: number | undefined;
  /** Controlled expanded state for queues longer than `collapseLimit`. */
  expanded?: boolean | undefined;
  onExpandedChange?: ((expanded: boolean) => void) | undefined;
  onPromoteToSteer?: ((inputId: string) => void) | undefined;
  onEdit?: ((inputId: string) => void) | undefined;
  onCancelEdit?: (() => void) | undefined;
  onReorder?: ((inputId: string, nextIndex: number) => void) | undefined;
  onCancel?: ((inputId: string) => void) | undefined;
  resumeKey?: string | undefined;
  onResumeQueue?: (() => void) | undefined;
  wrapPromptOnMobile?: boolean;
  renderDetails?: (inputId: string) => React.ReactNode;
  className?: string | undefined;
}

function ActionIconButton({
  label,
  tooltip,
  disabled,
  onClick,
  className,
  children,
}: {
  label: string;
  tooltip: string;
  disabled: boolean;
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const button = (
    <Button
      size="iconSm"
      variant="ghost"
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
      className={cn("rounded-md [&_svg]:size-3.5", className)}
    >
      {children}
    </Button>
  );
  return (
    <Tooltip content={tooltip} side="top">
      {disabled ? <span className="inline-flex">{button}</span> : button}
    </Tooltip>
  );
}

export function QueueTray({
  items,
  heldRun = false,
  queueState,
  queuePauseReason,
  preflightError,
  canSteer,
  steerDisabledReason,
  editingInputId = null,
  busy = false,
  collapseLimit = 3,
  expanded,
  onExpandedChange,
  onPromoteToSteer,
  onEdit,
  checkingInputs,
  onCancelEdit,
  onReorder,
  onCancel,
  resumeKey,
  onResumeQueue,
  renderDetails,
  wrapPromptOnMobile = false,
  className,
}: QueueTrayProps) {
  const { t } = useTranslation("workbench");
  const { t: errorText } = useTranslation("errors");
  const [internalExpanded, setInternalExpanded] = useState(false);

  if (items.length === 0 && queueState !== "paused") return null;

  const isExpanded = expanded ?? internalExpanded;
  const setExpanded = (next: boolean) => {
    if (expanded === undefined) setInternalExpanded(next);
    onExpandedChange?.(next);
  };

  const notices = items.filter(item => item.sourceKind === "delegation_result").length;
  const users = items.filter(item => item.sourceKind === "user").length;
  const collapsible = items.length > collapseLimit;
  const editingIndex = editingInputId ? items.findIndex(item => item.id === editingInputId && canReviseQueued(item)) : -1;
  const effectiveExpanded = isExpanded || editingIndex >= collapseLimit;
  const visibleItems = effectiveExpanded ? items : items.slice(0, collapseLimit);
  const hiddenCount = items.length - visibleItems.length;

  const failure = preflightError ?? items[0]?.lastPreflightError;
  const detail = failure && formatPreflightError(failure, errorText);
  const unknownSteer = failure?.code === "Runtime:OutcomeUnknown"
    || items.some(item => item.lastPreflightError?.code === "Runtime:OutcomeUnknown");
  const preflightGuide = failure?.code === "Runtime:ThreadBindingChanged"
    ? "queueBindingGuide"
    : items[0]?.needsModel ? "queueMissingModelGuide"
    : items[0] && canReviseQueued(items[0]) ? "queuePreflightGuide" : "queueContextGuide";
  const showPausedCount = queueState === "paused" && (queuePauseReason === "user_stop" ||
    (queuePauseReason === "preflight_failed" && !failure && !unknownSteer));
  const retained = heldRun && queuePauseReason === "user_stop";
  const pendingCount = items.length + Number(retained);
  const isPreflightFailed = queueState === "paused" && queuePauseReason === "preflight_failed" && !showPausedCount;
  const steerTooltip = canSteer ? t("queueSendNow") : (steerDisabledReason ?? t("queueSteerUnavailable"));

  return (
    <section
      aria-label={t("queueTitle")}
      className={cn(
        "mb-2 space-y-2 text-primary",
        className,
      )}
    >
      {showPausedCount && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle/80 px-3 py-2 text-[12px]",
          )}
        >
          <output className="flex min-w-0 items-center gap-2">
            <StatusDot tone="amber" />
            <span className="truncate font-medium text-primary">
              {pendingCount > 0
                ? t(retained ? "queuePausedHeld" : "queuePausedStopped", { count: pendingCount })
                : t("queuePausedStoppedEmpty")}
            </span>
          </output>
          {onResumeQueue && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy || pendingCount === 0}
              key={resumeKey}
              onClick={onResumeQueue}
              className="rounded-md [&_svg]:size-3"
            >
              <Play className="fill-current" aria-hidden="true" />
              {t(unknownSteer ? "queueResumeAll" : "queueResume")}
            </Button>
          )}
          {unknownSteer && <p role="alert" className="basis-full text-xs text-amber">{t("queueUnknownSteerGuide")}</p>}
        </div>
      )}

      {isPreflightFailed && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-subtle/80 px-3 py-2 text-[12px]"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2">
              <StatusDot tone="danger" />
              <span className="font-medium text-primary">{t(unknownSteer ? "queuePausedUnknown" : "queuePausedPreflight")}</span>
            </div>
            {detail && (
              <p className="pl-3.5 text-[12px] text-danger">
                {detail}
              </p>
            )}
            <p className="pl-3.5 text-[11px] text-secondary">{t(unknownSteer ? "queueUnknownSteerGuide" : preflightGuide)}</p>
          </div>
          {onResumeQueue && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy || items.length === 0}
              key={resumeKey}
              onClick={onResumeQueue}
              className="shrink-0 rounded-md [&_svg]:size-3"
            >
              <Play className="fill-current" aria-hidden="true" />
              {t(unknownSteer ? "queueResumeAll" : "queueResume")}
            </Button>
          )}
        </div>
      )}

      {!showPausedCount && !isPreflightFailed && items.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-secondary">
          <div className="flex items-center gap-1.5">
            <StatusDot tone="sage" />
            {notices > 0 && users + notices === items.length ? <>
              {users > 0 && <span>{t("queueUserCount", { count: users })}</span>}
              <span>{t("queueMemberCount", { count: notices })}</span>
            </> : <><span>{t("queueTitle")}</span><span className="font-mono-code tabular-nums text-muted">{items.length}</span></>}
          </div>
        </div>
      )}

      {visibleItems.length > 0 && (
        <ol className="space-y-2">
          {visibleItems.map((item, index) => {
            const canRevise = canReviseQueued(item);
            const uncertain = item.targetRunId != null && item.lastPreflightError?.code === "Runtime:OutcomeUnknown";
            const cancelLabel = t(uncertain ? "queueRemoveParked" : "queueCancel");
            const isEditing = index === editingIndex;
            const isHeadError = isPreflightFailed && index === 0;
            const isFirst = index === 0;
            const isLast = index === items.length - 1;
            const fragments = resolveExactPromptFragments(item, item.prompt);
            const attachmentCount = item.attachments?.length ?? item.attachmentCount ?? 0;
            const preview = item.attachments?.some(file => file.kind === "image") ? item.attachments : undefined;
            const displayPrompt = fragments ? formatPromptFragmentsText(fragments) : item.prompt;
            const visibleDiffs = item.configDiffLabels?.slice(0, 2) ?? [];
            const extraDiffCount = Math.max(0, (item.configDiffLabels?.length ?? 0) - visibleDiffs.length);

            if (isEditing) {
              return (
                <li
                  key={item.id}
                  data-editing="true"
                  className="flex items-center justify-between gap-2 rounded-lg bg-draft px-3 py-2 text-[12px]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="w-5 shrink-0 font-mono-code text-[11px] tabular-nums text-amber">
                      #{index + (retained ? 2 : 1)}
                    </span>
                    <StatusDot tone="amber" />
                    <span className="shrink-0 font-medium text-amber">
                      {t("queueEditingInComposer")}
                    </span>
                    <span className="hidden min-w-0 truncate text-secondary sm:inline" title={displayPrompt}>
                      · {displayPrompt}
                    </span>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onClick={onCancelEdit}
                    className="shrink-0 rounded-md"
                  >
                    {t("queueCancelEdit")}
                  </Button>
                </li>
              );
            }

            return (
              <li
                key={item.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg bg-subtle/75 px-3 py-2 text-[12px] hover:bg-hover/60 motion-safe:transition-colors",
                  isHeadError && "bg-danger-soft/40",
                )}
              >
                <div className={cn("flex min-w-0 flex-1 items-center gap-1.5", unknownSteer && "basis-56")}>
                  <span className="w-5 shrink-0 font-mono-code text-[11px] tabular-nums text-muted">
                    #{index + (retained ? 2 : 1)}
                  </span>
                  {item.sourceKind === "delegation_result" && (
                    <Badge tone="neutral"><span title={t("queueResultBadge")}>{t("queueMember")}</span></Badge>
                  )}
                  {item.sourceKind === "continuation" && (
                    <Badge tone="amber">{t("queueContinuationBadge")}</Badge>
                  )}
                  {unknownSteer && item.sourceKind === "user" && (uncertain || item.targetRunId == null) &&
                    <Badge tone={uncertain ? "amber" : "neutral"}>{t(uncertain ? "queueUnconfirmedSteer" : "queueEnqueued")}</Badge>}
                  <span className={cn("min-w-0 flex-1 text-primary", wrapPromptOnMobile ? "max-sm:[overflow-wrap:anywhere] sm:truncate" : "truncate")} title={displayPrompt}>
                    {displayPrompt}
                  </span>
                  {attachmentCount > 0 && !preview && (
                    <span
                      className="inline-flex shrink-0 items-center gap-0.5 font-mono-code text-[11px] text-secondary"
                      title={t("queueAttachments", { count: attachmentCount })}
                    >
                      <Paperclip className="size-3" aria-hidden="true" />
                      {attachmentCount}
                    </span>
                  )}
                  {visibleDiffs.length > 0 && (
                    <div className="hidden shrink-0 items-center gap-1 sm:flex">
                      {visibleDiffs.map(label => (
                        <Badge key={label} tone="neutral">
                          <span data-i18n-preserve className="font-mono-code text-[11px]">
                            {label}
                          </span>
                        </Badge>
                      ))}
                      {extraDiffCount > 0 && (
                        <span className="font-mono-code text-[11px] text-muted">
                          +{extraDiffCount}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="ml-auto flex shrink-0 items-center gap-0.5">
                  {renderDetails?.(item.id)}
                  {!checkingInputs?.includes(item.id) && (onEdit || onReorder || onCancel || onPromoteToSteer) && <>
                  {canRevise && (onEdit || onPromoteToSteer) && <>
                    <ActionIconButton
                      label={t("queueSendNow")}
                      tooltip={item.steerDisabledReason ?? steerTooltip}
                      disabled={busy || !canSteer || !!item.steerDisabledReason}
                      onClick={() => onPromoteToSteer?.(item.id)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </ActionIconButton>
                    <ActionIconButton
                      label={t("queueEdit")}
                      tooltip={t("queueEdit")}
                      disabled={busy || !!editingInputId}
                      onClick={() => onEdit?.(item.id)}
                    >
                      <Pencil aria-hidden="true" />
                    </ActionIconButton>
                  </>}
                  <ActionIconButton
                    label={t("queueMoveUp")}
                    tooltip={t("queueMoveUp")}
                    disabled={busy || item.targetRunId != null || isFirst}
                    onClick={() => onReorder?.(item.id, index - 1)}
                  >
                    <ChevronUp aria-hidden="true" />
                  </ActionIconButton>
                  <ActionIconButton
                    label={t("queueMoveDown")}
                    tooltip={t("queueMoveDown")}
                    disabled={busy || item.targetRunId != null || isLast}
                    onClick={() => onReorder?.(item.id, index + 1)}
                  >
                    <ChevronDown aria-hidden="true" />
                  </ActionIconButton>
                  <ActionIconButton
                    label={cancelLabel}
                    tooltip={cancelLabel}
                    disabled={busy || (item.targetRunId != null && !uncertain)}
                    onClick={() => onCancel?.(item.id)}
                    className="hover:text-danger"
                  >
                    <X aria-hidden="true" />
                  </ActionIconButton>
                  </>}
                </div>
                {preview && (
                  <div className="flex w-full flex-wrap items-start justify-end gap-2">
                    {preview.map(file => <AttachmentPreview key={file.id} item={previewAttachment(file)} scene="composer" />)}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded(!effectiveExpanded)}
          className="flex w-full items-center justify-center gap-1 rounded-lg bg-subtle/50 px-2.5 py-1 text-[11px] text-secondary hover:bg-hover"
        >
          {effectiveExpanded ? (
            <>
              <span>{t("queueCollapse")}</span>
              <ChevronUp className="size-3" aria-hidden="true" />
            </>
          ) : (
            <>
              <span>{t("queueExpandMore", { count: hiddenCount })}</span>
              <ChevronDown className="size-3" aria-hidden="true" />
            </>
          )}
        </button>
      )}
    </section>
  );
}
