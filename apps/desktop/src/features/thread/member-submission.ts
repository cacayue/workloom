import { useState } from "react";
import type { FollowUpBody } from "@workloom/contracts";
import type { SendClick } from "@/api/send-measurement";
import { threads } from "./api";
import { saveBeforeSend, useDraftStore } from "./draft-store";
import { isSendRejected } from "./thread-failure";
import { onViewCleared } from "./thread-store";

export class MemberSubmissionError extends Error {
  readonly reason: "inputNotSent" | "memberSendConflict";
  constructor(reason: MemberSubmissionError["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

function settle(id: string, key: string, commandId: string, accepted: boolean) {
  const state = useDraftStore.getState();
  if (state.pendingMemberCommands?.[id] !== commandId) return;
  const pendingMemberCommands = { ...state.pendingMemberCommands };
  delete pendingMemberCommands[id];
  const memberDrafts = { ...state.memberDrafts };
  const draft = memberDrafts[key];
  // Editing replaces the draft without its submission marker.
  if (draft?.commandId === commandId) {
    if (accepted) delete memberDrafts[key];
    else memberDrafts[key] = { prompt: draft.prompt, chipDoc: draft.chipDoc };
  }
  useDraftStore.setState({ pendingMemberCommands, memberDrafts });
}

export type MemberSubmission = FollowUpBody | Pick<FollowUpBody, "commandId" | "childThreadId">;

export async function submitMemberFollowUp(parentId: string, command: MemberSubmission, key: string, click?: SendClick) {
  const { childThreadId: id, commandId } = command;
  const state = useDraftStore.getState();
  const pending = state.pendingMemberCommands?.[id];
  if (pending && pending !== commandId) return;
  const controller = new AbortController();
  const stop = () => controller.abort();
  const offParent = onViewCleared(parentId, stop);
  const offChild = onViewCleared(id, stop);
  try {
    if (pending) {
      // A missing receipt may still be in flight. Never submit the edited payload here.
      const inputId = await threads.followUpReceipt(id, pending, controller.signal);
      if (!inputId || controller.signal.aborted || useDraftStore.getState().pendingMemberCommands?.[id] !== pending) return;
      settle(id, key, pending, true);
      return { inputId };
    }

    // A stale check must never turn into a write after another read settles it.
    if (!("prompt" in command)) return;
    const draft = state.memberDrafts[key];
    if (!saveBeforeSend(() => useDraftStore.setState({
      pendingMemberCommands: { ...state.pendingMemberCommands, [id]: commandId },
      ...(draft && draft.prompt === command.prompt && {
        memberDrafts: { ...state.memberDrafts, [key]: { ...draft, commandId } },
      }),
    }))) throw new MemberSubmissionError("inputNotSent");
    const response = await threads.followUp(parentId, command, click);
    if (controller.signal.aborted || useDraftStore.getState().pendingMemberCommands?.[id] !== commandId) return;
    settle(id, key, commandId, response.kind === "accepted");
    if (response.kind !== "accepted") throw new MemberSubmissionError("memberSendConflict");
    return response.receipt;
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!pending && isSendRejected(error)) settle(id, key, commandId, false);
    throw error;
  } finally {
    offParent();
    offChild();
  }
}

// Closing a member tab must not release its in-flight command or retry identity.
export function useMemberSubmissions() {
  type Operation = "send" | "check";
  const [inFlight, setInFlight] = useState<ReadonlyMap<string, Operation>>(new Map());
  async function run<T>(thread: string, operation: Operation, execute: () => Promise<T>) {
    setInFlight(previous => new Map(previous).set(thread, operation));
    try {
      return await execute();
    } finally {
      setInFlight(previous => {
        const next = new Map(previous);
        next.delete(thread);
        return next;
      });
    }
  }
  return { inFlight, run };
}
