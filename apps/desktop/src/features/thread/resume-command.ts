import type { ResumeTarget, ThreadInput, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { create } from "zustand";
import { threads } from "./api";
import { queueFailure, type ActionFailure } from "./queue-actions";

type ResumeState =
  | { status: "pending"; commandId: string }
  | { status: "blocked"; reason: "resumeTargetChanged" | "resumeUnavailable" }
  | { status: "failed"; failure: ActionFailure };

// A pane can unmount before the Host decides. Keep the result with its thread,
// not the selected pane, the history cache or the persisted draft.
const useCommands = create(() => new Map<string, ResumeState>());

export function useResumeCommand(id: string | undefined) {
  return useCommands(commands => id ? commands.get(id) : undefined);
}

export function forgetResume(id: string) {
  const commands = useCommands.getState();
  if (!commands.has(id)) return;
  const next = new Map(commands);
  next.delete(id);
  useCommands.setState(next, true);
}

export function dismissResume(id: string) {
  if (useCommands.getState().get(id)?.status !== "pending") forgetResume(id);
}

export async function requestResume(snapshot: ThreadSnapshotWithHistory, target: ResumeTarget, queued: readonly ThreadInput[]) {
  const id = snapshot.thread.id;
  const commands = useCommands.getState();
  if (commands.get(id)?.status === "pending") return;
  const request = { status: "pending" as const, commandId: crypto.randomUUID() };
  useCommands.setState(new Map(commands).set(id, request), true);
  let feedback: ResumeState | undefined;
  try {
    const result = await threads.resumeThread(id, request.commandId, target);
    if (result.kind === "blocked" || result.kind === "commandConflict") {
      feedback = { status: "blocked", reason: result.kind === "blocked" && result.reason === "target_changed"
        ? "resumeTargetChanged" : "resumeUnavailable" };
    }
  } catch (error) {
    feedback = { status: "failed", failure: queueFailure(error, snapshot, target.kind === "paused_queue" ? queued : []) };
  }
  // A late reply cannot recreate state after access was revoked.
  const current = useCommands.getState();
  if (current.get(id) !== request) return;
  if (feedback) useCommands.setState(new Map(current).set(id, feedback), true);
  else forgetResume(id);
}
