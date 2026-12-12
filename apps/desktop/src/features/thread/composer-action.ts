import { canSteerPrompt } from "@workloom/contracts";
import type { ComposerPrimaryActionProps } from "./composer-primary-action";

export function composerAction(s: {
  runState: "running" | "queued" | undefined; stopping: boolean; cooldown: boolean;
  blocked: boolean; editing: boolean; hasAttachments?: boolean; prompt: string; steerCompatible: boolean;
  preference: "steer" | "queue"; pausedQueue: boolean; interrupted: boolean; settled: boolean;
}, inverted: boolean): ComposerPrimaryActionProps {
  const hasContent = !!s.prompt.trim() || !!s.hasAttachments;
  if (s.runState === "queued" && !s.stopping) return { mode: "queued" };
  if (s.stopping || s.cooldown) return { mode: "stop_cooldown", stopping: s.stopping };
  if (s.runState === "running" && (s.blocked || (!hasContent && !s.editing))) return { mode: "stop" };
  if (s.blocked || (s.editing && !hasContent)) return { mode: "blocked" };
  if (s.editing) return { mode: "edit_save" };
  if (s.runState) {
    const canSteer = s.steerCompatible && canSteerPrompt(s.prompt);
    return { mode: canSteer && (s.preference === "steer") !== inverted ? "steer" : "queue", canSteer };
  }
  if (hasContent) return { mode: "send", pausedQueueAppend: s.pausedQueue };
  if (!s.settled && (s.pausedQueue || s.interrupted)) return { mode: "resume", manualResume: !s.pausedQueue };
  return { mode: "blocked" };
}
