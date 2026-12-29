import type { DeliveryMode } from "./thread-input.ts";

export function normalizeDeliveryMode(mode?: DeliveryMode): DeliveryMode {
  return mode ?? "auto";
}

export function isMaintenanceCommand(prompt: string) {
  return /^\s*\/(?:clear|compact)(?:\s|$)/.test(prompt);
}

/** Whether a prompt and delivery mode are eligible to steer an active turn (excludes queued mode and maintenance commands). */
export function canSteerPrompt(prompt: string, mode: "auto" | "queue" | "steer" = "auto") {
  return mode !== "queue" && !isMaintenanceCommand(prompt);
}
