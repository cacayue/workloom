import { useRef, type MouseEvent } from "react";
import { canSteerPrompt } from "@workloom/contracts";
import type { ComposerPrimaryActionProps } from "./composer-primary-action";

export type ComposerRunControl = {
  mode: "stop" | "resume";
  target: string;
  cancelHeld?: boolean;
  invoke: () => void;
};

export const STOP_COOLDOWN_MS = 500;
export const STOP_TIMEOUT_MS = 10_000;

// Resume can turn into Stop under the pointer before the second click lands.
// Apply the existing interval to that hit area only, never to typing or keys.
export function useRunClickGuard() {
  const last = useRef<{ at: number; rect: DOMRect; control: boolean } | null>(null);
  return (event: MouseEvent) => {
    if (!event.detail || !(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    const control = !!button?.hasAttribute("data-run-control");
    const previous = last.current;
    if (previous && (control || previous.control) && event.timeStamp - previous.at < STOP_COOLDOWN_MS) {
      const { left, right, top, bottom } = previous.rect;
      if (event.clientX >= left && event.clientX < right && event.clientY >= top && event.clientY < bottom) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (event.type === "click") {
      last.current = button && (control || button.hasAttribute("data-action-mode"))
        ? { at: event.timeStamp, rect: button.getBoundingClientRect(), control } : null;
    }
  };
}

export function composerAction(s: {
  runState: "running" | "queued" | undefined; stopping: boolean; cooldown: boolean; stopUnconfirmed?: boolean;
  blocked: boolean; editing: boolean; hasAttachments?: boolean; hasCitations?: boolean; prompt: string; steerCompatible: boolean;
  preference: "steer" | "queue"; pausedQueue: boolean; interrupted: boolean; settled: boolean;
}, inverted: boolean): ComposerPrimaryActionProps {
  const hasContent = !!s.prompt.trim() || !!s.hasAttachments || !!s.hasCitations;
  if (s.runState === "queued" && !s.stopping && !s.editing && !s.stopUnconfirmed) return { mode: "queued" };
  if (s.stopping || s.cooldown) return { mode: "stop_cooldown", stopping: s.stopping };
  if (s.stopUnconfirmed && s.runState) return { mode: "stop" };
  if (s.runState === "running" && !s.editing && (s.blocked || !hasContent)) return { mode: "stop" };
  if (s.blocked || (s.editing && !hasContent)) return { mode: "blocked" };
  if (s.editing) return { mode: "edit_save" };
  if (s.runState) {
    const canSteer = s.steerCompatible && canSteerPrompt(s.prompt);
    return { mode: canSteer && (s.preference === "steer") !== inverted ? "steer" : "queue", canSteer, alternateHeld: canSteer && inverted };
  }
  if (hasContent) return { mode: "send", pausedQueueAppend: s.pausedQueue };
  if (!s.settled && (s.pausedQueue || s.interrupted)) return { mode: "resume", manualResume: !s.pausedQueue };
  return { mode: "blocked" };
}
