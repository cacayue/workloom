import { LOCAL_COMMAND_SCOPE } from "./send-command.ts";
import type { LaunchThreadBody, LaunchThreadResult } from "./thread-contract.ts";

export function matchesLaunchReceipt(pending: Pick<LaunchThreadBody, "commandId" | "threadId">, result: Extract<LaunchThreadResult, { kind: "accepted" }>) {
  const { receipt, thread } = result;
  return receipt.scope === LOCAL_COMMAND_SCOPE && receipt.commandId === pending.commandId &&
    receipt.threadId === pending.threadId && thread.id === pending.threadId;
}

// Both collisions invalidate the reservation. An uncertain delivery must replay the original payload.
export function launchRecovery(failure: { kind: "commandConflict" } | { kind: "error"; code: string | undefined }) {
  if (failure.kind === "commandConflict" || failure.code === "Thread:AlreadyExists") return "replaceReservation";
  switch (failure.code) {
    case "Project:Archived": case "Git:BranchNotFound": case "Workspace:NotGitRepository":
    case "Http:InvalidInput": case "Http:ForbiddenCrossSite": case "Runtime:PolicyNotAllowed":
    case "Runtime:ModelUnavailable": case "Runtime:WorktreeUnavailable":
    case "Preset:NotFound": case "Preset:Forbidden":
    case "Crew:NotFound": case "Crew:Forbidden": case "Crew:InvalidMembers":
    case "Runtime:TargetBlocked": return "edit";
    default: return "retryOriginal";
  }
}
