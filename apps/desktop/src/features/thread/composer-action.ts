import { canSteerPrompt } from "@workloom/contracts";
import type { ComposerPrimaryActionProps } from "./composer-primary-action";

export function composerAction(s: {
  runState: "running" | "queued" | undefined; stopping: boolean; cooldown: boolean;
  blocked: boolean; editing: boolean; prompt: string; steerCompatible: boolean;
  preference: "steer" | "queue"; pausedQueue: boolean; interrupted: boolean; settled: boolean;
}, inverted: boolean): ComposerPrimaryActionProps {
  if (s.stopping || s.runState === "queued" || s.cooldown) return { mode: "stop_cooldown", stopping: s.stopping || s.runState === "queued" };
  if (s.blocked || (s.editing && !s.prompt.trim())) return { mode: "blocked" };
  if (s.editing) return { mode: "edit_save" };
  if (s.runState) {
    if (!s.prompt.trim()) return { mode: "stop" };
    const canSteer = s.steerCompatible && canSteerPrompt(s.prompt);
    return { mode: canSteer && (s.preference === "steer") !== inverted ? "steer" : "queue", canSteer };
  }
  if (s.prompt.trim()) return { mode: "send", pausedQueueAppend: s.pausedQueue };
  if (!s.settled && (s.pausedQueue || s.interrupted)) return { mode: "resume", manualResume: !s.pausedQueue };
  return { mode: "blocked" };
}
