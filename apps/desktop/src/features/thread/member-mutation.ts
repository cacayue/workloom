import { createContext, useContext, useState } from "react";
import { isSendRejected } from "./thread-failure";

export const MemberTaskRead = createContext<(() => void) | undefined>(undefined);

// Read-only projection of queue-actions' v1 guard. Never release it on a state
// observation: the original request may still be travelling to the Host.
export function memberMutation(parent: string, child: string, input: string | null | undefined, task?: string) {
  const target = input ? ["input", parent, child, input] : ["delegation", parent, child, task];
  try {
    const saved = localStorage.getItem("workloom:pending-mutation:v1:" + JSON.stringify(target));
    if (!saved) return;
    const { id, action, delegationId }: Record<string, unknown> = JSON.parse(saved);
    if (typeof id === "string" && typeof action === "string" &&
        (delegationId === undefined || typeof delegationId === "string")) return { id, action, delegationId };
  } catch {
    // Unavailable storage cannot establish that an earlier write was sent.
  }
}

export function useMemberCancellation(parent: string, child: string, task: string | undefined,
  input: string | null | undefined, cancel?: (id: string) => void) {
  const check = useContext(MemberTaskRead);
  const [attempt, setAttempt] = useState<{ task: string; status: "sending" | "unknown" | "rejected" | "blocked" }>();
  const current = attempt?.task === task ? attempt : undefined;
  const guard = task && cancel && check ? memberMutation(parent, child, input, task) : undefined;
  const pending = guard && (guard.delegationId === task || current?.status === "unknown") ? guard : undefined;
  async function run() {
    if (!task || !cancel || current?.status === "sending") return;
    setAttempt({ task, status: "sending" });
    try {
      await cancel(task);
      setAttempt(undefined);
    } catch (error) {
      const status = isSendRejected(error) ? "rejected"
        : memberMutation(parent, child, input, task) ? "unknown" : "blocked";
      setAttempt({ task, status });
    }
  }
  return { run, check, pending, status: current?.status, dismiss: () => setAttempt(undefined) };
}
