import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, LoaderCircle, SlidersHorizontal, WifiOff } from "lucide-react";
import type { PendingRequest, RespondRuntimeRequestBody } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { cn } from "@/lib/cn";

/**
 * Isolated Story control drawer shared across batches 1-4.
 * Collapsed by default so debug controls, replay notes, and sample disclaimers
 * never pollute the product canvas, screenshots, or keyboard focus flow.
 */
export function StoryControlsDrawer({
  label = "演示控制",
  sampleNotice = "内存样例数据 · 非真实 Host / 持久化",
  statusText,
  children,
  defaultOpen = false,
}: {
  label?: string;
  sampleNotice?: string;
  statusText?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div
      data-story-controls=""
      className="shrink-0 border-b border-hairline/60 bg-canvas/70 text-xs text-secondary"
    >
      <div className="flex items-center justify-end gap-2 px-3 py-1">
        <button
          type="button"
          aria-expanded={open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-6 items-center gap-1 rounded-sm px-2 text-[11px] text-muted transition-colors hover:bg-subtle hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-1"
        >
          <SlidersHorizontal aria-hidden className="size-3 shrink-0" />
          <span>{label}</span>
          <ChevronDown
            aria-hidden
            className={cn(
              "size-3 shrink-0 transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-hairline/60 bg-subtle/80 px-3 py-2">
          {children}
          <output className="ml-auto flex flex-wrap items-center gap-x-2 text-[11px] text-muted tabular-nums">
            {statusText && <span>{statusText}</span>}
            {statusText && sampleNotice && <span aria-hidden>·</span>}
            {sampleNotice && <span>{sampleNotice}</span>}
          </output>
        </div>
      )}
    </div>
  );
}

const APPROVAL_LABELS = {
  accept: "允许本次",
  acceptForSession: "本会话允许",
  acceptAlways: "始终允许",
  decline: "拒绝",
  cancel: "取消",
} as const;

const APPROVAL_KEYS = {
  accept: "Y",
  acceptForSession: "A",
  decline: "N",
  cancel: undefined,
  acceptAlways: undefined,
} as const;

/**
 * Clean isolated approval card for batches 1-4.
 * Keeps source once, concrete action/path, buttons, and Y/N keyboard shortcuts
 * (via aria-keyshortcuts + onKeyDown), without noisy permanent shortcut hints,
 * attempt IDs, submission counts, or duplicate waiting labels.
 */
export function StoryDecisionCard({
  sourceLabel,
  sourceKind = "main",
  request,
  offline = false,
  submitting = false,
  onRespond,
}: {
  sourceLabel: string;
  sourceKind?: "main" | "member";
  request: Extract<PendingRequest, { kind: "approval" }>;
  offline?: boolean;
  submitting?: boolean;
  onRespond: (body: RespondRuntimeRequestBody) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const blocked = offline || submitting || !request.attemptId;

  async function submit(decision: (typeof request.allowedDecisions)[number]) {
    if (blocked || !request.attemptId) return;
    setError(null);
    try {
      await onRespond({ kind: "approval", decision, attemptId: request.attemptId });
    } catch {
      setError("操作未能提交，请稍后重试。");
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (
      blocked ||
      event.defaultPrevented ||
      event.repeat ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable]"))
    ) {
      return;
    }
    const decision = request.allowedDecisions.find(
      (item) => APPROVAL_KEYS[item] === event.key.toUpperCase(),
    );
    if (decision) {
      event.preventDefault();
      void submit(decision);
    }
  }

  return (
    <Card
      surface="instrument"
      data-decision-card={request.id}
      data-owner-kind={sourceKind}
      className={cn(
        "rounded-lg px-3 py-2.5 text-sm shadow-none",
        offline && "border-amber/40",
      )}
    >
      <fieldset disabled={blocked} className="min-w-0 space-y-2">
        <legend className="sr-only">{sourceLabel}待确认操作</legend>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <Badge tone={sourceKind === "main" ? "blue" : "stale"} truncate>
            {sourceLabel}
          </Badge>
          {offline && (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber">
              <WifiOff aria-hidden className="size-3" />
              断线只读
            </span>
          )}
          {submitting && !offline && (
            <span className="inline-flex items-center gap-1 text-[11px] text-sage">
              <LoaderCircle aria-hidden className="size-3 motion-safe:animate-spin" />
              提交中…
            </span>
          )}
        </div>
        <p data-i18n-preserve className="whitespace-pre-wrap break-words text-sm leading-5 text-primary">
          {request.prompt}
        </p>
        <div className="flex flex-wrap gap-2">
          {request.allowedDecisions.map((decision) => (
            <Button
              key={decision}
              type="button"
              size="sm"
              aria-label={APPROVAL_LABELS[decision]}
              aria-keyshortcuts={APPROVAL_KEYS[decision]}
              variant={
                decision === "accept"
                  ? "ink"
                  : decision === "decline" || decision === "cancel"
                    ? "danger"
                    : "outline"
              }
              onKeyDown={handleKeyDown}
              onClick={() => void submit(decision)}
            >
              {APPROVAL_LABELS[decision]}
            </Button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </fieldset>
    </Card>
  );
}

export interface StoryRecipientOption {
  readonly value: string;
  readonly label: string;
}

export function StoryComposerFooter({
  draft,
  recipientId,
  options,
  onDraftChange,
  onRecipientChange,
  placeholder = "继续输入…",
}: {
  draft: string;
  recipientId: string;
  options: readonly StoryRecipientOption[];
  onDraftChange: (value: string) => void;
  onRecipientChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <footer className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 pt-1">
      <div className="rounded-xl border border-hairline bg-surface px-3 py-2 focus-within:border-strong">
        <div className="mb-1.5 flex items-center gap-2 border-b border-hairline pb-1.5 text-xs">
          <span className="shrink-0 text-muted">发送给</span>
          <SettingsSelect<string>
            aria-label="草稿收件人"
            className="h-6 w-48 max-w-full text-xs"
            value={recipientId}
            onValueChange={onRecipientChange}
            options={options.map((o) => ({ label: o.label, value: o.value }))}
          />
        </div>
        <textarea
          aria-label="消息草稿"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={placeholder}
          rows={2}
          className="w-full resize-none bg-transparent text-sm text-primary placeholder:text-muted focus:outline-none"
        />
      </div>
    </footer>
  );
}
