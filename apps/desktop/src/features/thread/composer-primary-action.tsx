import { createContext, useContext, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowUp,
  Check,
  CornerUpRight,
  ListPlus,
  LoaderCircle,
  Play,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type { ComposerRunControl } from "./composer-action";

export type ComposerPrimaryActionMode =
  | "send"
  | "stop"
  | "stop_cooldown"
  | "steer"
  | "queued"
  | "queue"
  | "resume"
  | "edit_save"
  | "blocked";

export interface ComposerPrimaryActionProps {
  mode: ComposerPrimaryActionMode;
  controlTarget?: string | undefined;
  motionSuppressed?: boolean;
  /** When true in `send` mode, tooltip indicates appending to the tail of a paused queue. */
  pausedQueueAppend?: boolean;
  /** When true, `queue` mode tooltip advertises modifier inversion to Steer. */
  canSteer?: boolean;
  alternateHeld?: boolean;
  /** In `stop_cooldown` mode, true shows spinning LoaderCircle; false shows post-stop 500ms cooldown. */
  stopping?: boolean;
  /** Shows a spinner while submitting `send`, `steer`, `queue`, `resume`, or `edit_save`. */
  submitting?: boolean;
  /** When true in `resume` mode, label reflects manual continuation of an interrupted run. */
  manualResume?: boolean;
  cancelHeld?: boolean;
  /** Optional custom tooltip/aria reason when `mode === "blocked"`. */
  blockedReason?: string | undefined;
  /** Override platform modifier label (defaults to `⌘` on macOS, `Ctrl` otherwise). */
  modifierKey?: string | undefined;
  /** Explicit button type; defaults to `submit` for form-submission modes and `button` otherwise. */
  type?: "button" | "submit" | undefined;
  /** Click handler for non-submit modes or standalone controlled usage. */
  onAction?: ((inverted: boolean) => void) | undefined;
  className?: string | undefined;
}

export const ConversationMotionSuppressed = createContext(false);

function defaultModifierKey() {
  return typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌘" : "Ctrl";
}

function isSubmitMode(mode: ComposerPrimaryActionMode) {
  return mode === "send" || mode === "steer" || mode === "queue" || mode === "edit_save";
}

// A disappearing action must not hand a held key to Send.
function releaseActionFocus(button: HTMLButtonElement | null) {
  if (!button) return;
  return () => {
    if (button === document.activeElement) {
      button.closest<HTMLElement>("[data-composer-footer]")?.focus({ preventScroll: true });
    }
  };
}

export function RunningDraftStop({ control }: { control: ComposerRunControl }) {
  const { t } = useTranslation("workbench");
  return (
    <Tooltip content={t(control.cancelHeld ? "cancelHeldHint" : "stopCurrentHint")} side="top">
      <Button type="button" variant="ghost" size="iconSm" className="rounded-full text-danger hover:bg-danger-soft"
        ref={releaseActionFocus} key={control.target} data-run-control="" aria-label={t(control.cancelHeld ? "cancelHeld" : "stopCurrent")}
        onMouseDown={event => event.preventDefault()} onClick={control.invoke}>
        <Square className="size-3 fill-current" aria-hidden />
      </Button>
    </Tooltip>
  );
}

export function DraftResumeControl({ control }: { control: ComposerRunControl }) {
  const { t } = useTranslation("workbench");
  const hint = useId();
  const instruction = control.manual === "instruction";
  return <>
    <Button key={control.target} data-run-control="" ref={releaseActionFocus} variant="outline" size="sm"
      className="h-auto min-h-[26px] max-w-full py-1 leading-tight"
      aria-describedby={hint}
      onMouseDown={event => event.preventDefault()} onClick={control.invoke}>
      <Play className="size-3 fill-current" aria-hidden />
      {t(instruction ? "continueInstruction" : "resumeRun")}
    </Button>
    <span id={hint} className="min-w-0 text-xs text-secondary">{t(instruction ? "continueInstructionHint" : "resumeWithDraft")}</span>
  </>;
}

export function ComposerPrimaryAction({
  mode,
  controlTarget,
  motionSuppressed: override,
  pausedQueueAppend = false,
  canSteer = false,
  alternateHeld = false,
  stopping = true,
  submitting = false,
  manualResume = false,
  cancelHeld = false,
  blockedReason,
  modifierKey,
  type,
  onAction,
  className,
}: ComposerPrimaryActionProps) {
  const { t } = useTranslation("workbench");
  const suppressed = useContext(ConversationMotionSuppressed);
  const motionSuppressed = override ?? suppressed;
  const mod = modifierKey ?? defaultModifierKey();
  const disabled = mode === "queued" || mode === "stop_cooldown" || mode === "blocked" || submitting;
  const resolvedType = type ?? (isSubmitMode(mode) ? "submit" : "button");

  const meta = (() => {
    switch (mode) {
      case "send":
        return {
          label: t("send"),
          tooltip: pausedQueueAppend ? t("sendPausedQueue") : t("sendEnter"),
          variant: "ink" as const,
          icon: submitting ? (
            <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUp className="size-4" aria-hidden="true" />
          ),
        };
      case "stop":
        return {
          label: t(cancelHeld ? "cancelHeld" : "stopRun"),
          tooltip: t(cancelHeld ? "cancelHeldHint" : "stopRun"),
          variant: "ink" as const,
          icon: <Square className="size-3 fill-current" aria-hidden="true" />,
        };
      case "queued":
        return { label: t("phasePreparing"), tooltip: t("phasePreparing"), variant: "ghost" as const, icon: <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> };
      case "stop_cooldown":
        return {
          label: stopping ? t("stopping") : t("stopCooldown"),
          tooltip: stopping ? t("stopping") : t("stopCooldown"),
          variant: "ghost" as const,
          icon: stopping ? (
            <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Square className="size-3 fill-current" aria-hidden="true" />
          ),
        };
      case "steer":
        return {
          label: t("steer"),
          tooltip: alternateHeld ? t("steer") : t("steerHint", { mod }),
          variant: "ink" as const,
          icon: submitting ? (
            <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <CornerUpRight className="size-4" aria-hidden="true" />
          ),
        };
      case "queue":
        return {
          label: t("queueAction"),
          tooltip: canSteer && alternateHeld ? t("queueAction") : canSteer ? t("queueHintSteerable", { mod }) : t("queueHint"),
          variant: "ink" as const,
          icon: submitting ? (
            <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <ListPlus className="size-4" aria-hidden="true" />
          ),
        };
      case "resume":
        return {
          label: manualResume ? t("resumeRun") : t("resumeQueue"),
          tooltip: manualResume ? t("resumeRun") : t("resumeQueue"),
          variant: "ink" as const,
          icon: submitting ? (
            <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Play className="size-3.5 translate-x-[0.5px] fill-current" aria-hidden="true" />
          ),
        };
      case "edit_save":
        return {
          label: t("editSave"),
          tooltip: t("editSaveHint"),
          variant: "ink" as const,
          icon: submitting ? (
            <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          ),
        };
      case "blocked":
        return {
          label: blockedReason ?? t("actionBlocked"),
          tooltip: blockedReason ?? t("actionBlocked"),
          variant: "ghost" as const,
          icon: <ArrowUp className="size-4" aria-hidden="true" />,
        };
    }
  })();

  const iconKey = `${mode}:${mode === "stop_cooldown" ? stopping : submitting}`;
  const [iconMotion, setIconMotion] = useState({ key: iconKey, pop: false });
  if (iconMotion.key !== iconKey || (motionSuppressed && iconMotion.pop)) {
    setIconMotion({ key: iconKey, pop: !motionSuppressed });
  }
  const button = (
    <Button
      key={controlTarget ?? "compose"}
      data-run-control={controlTarget && ""}
      ref={releaseActionFocus}
      onMouseDown={controlTarget ? event => event.preventDefault() : undefined}
      type={resolvedType}
      variant={meta.variant}
      size="icon"
      disabled={disabled}
      aria-label={meta.label}
      data-action-mode={mode}
      onClick={resolvedType === "button" ? event => onAction?.(event.ctrlKey || event.metaKey) : undefined}
      className={cn(
        "size-8 rounded-full",
        (mode === "blocked" || mode === "stop_cooldown") && "bg-elevated text-muted",
        (mode === "stop" || (mode === "stop_cooldown" && stopping)) && "bg-danger text-white hover:bg-danger hover:brightness-110",
        className,
      )}
    >
      <span key={iconKey}
        className={cn("inline-flex size-4 items-center justify-center", iconMotion.pop && "motion-pop")}
        onAnimationEnd={event => {
          if (event.target === event.currentTarget) setIconMotion({ key: iconKey, pop: false });
        }}>
        {meta.icon}
      </span>
    </Button>
  );

  return (
    <Tooltip content={meta.tooltip} side="top">
      {/* Keep the hover target mounted when the run-specific button key changes. */}
      <span className="inline-flex">{button}</span>
    </Tooltip>
  );
}
