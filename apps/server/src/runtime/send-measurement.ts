import type { AcceptSendResult, CommandReceipt, SendCommandInput } from "@workloom/contracts";
import { begin, hasMeasurementRecorder, observe } from "../shared/measurement-context.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { ExecutionPresetError } from "./execution-presets.ts";

type Command = Pick<SendCommandInput, "threadId" | "commandId">;
type Operation = "launch" | "send";

export function rejectionCode(error: unknown) {
  if (error instanceof RuntimeError) return error.code;
  if (error instanceof ExecutionPresetError) {
    switch (error.errorCode) {
      case "Runtime:PolicyNotAllowed":
      case "Crew:InvalidMembers":
      case "Runtime:TargetBlocked": return error.errorCode;
    }
  }
  return "unknown";
}

export function rejectCommand(operation: Operation, { commandId, threadId }: Command, error: unknown) {
  observe({ source: "runtime", stage: "rejected" }, { operation, commandId, threadId, reason: rejectionCode(error) });
}

export function replayReceipt(operation: Operation, { commandId, threadId, inputId, runId }: CommandReceipt, reason?: string) {
  observe({ source: "runtime", stage: "replay" }, { operation, commandId, threadId, inputId, runId: runId ?? undefined, reason });
}

// Stop at the receipt: a subsequent steer delivery failure is not a rejected command.
export async function admit<T extends AcceptSendResult>(operation: Operation, command: Command, action: (committed: () => void) => Promise<T>) {
  const { commandId, threadId } = command;
  const end = begin({ source: "runtime", stage: "admission" }, { operation, commandId, threadId });
  let pending = true;
  const committed = () => {
    pending = false;
    end();
  };
  try {
    const result = await action(committed);
    if (result.kind === "commandConflict") {
      observe({ source: "runtime", stage: "rejected" }, { operation, commandId, threadId, reason: "command_conflict" });
    }
    return result;
  } catch (error) {
    if (pending) rejectCommand(operation, command, error);
    // No receipt exists before admission; only a recorder can supply rejection details.
    if (pending && error instanceof RuntimeError && error.code === "Runtime:ModelUnavailable" && !hasMeasurementRecorder())
      throw new RuntimeError(error.code, error.referenceId, { ...error.params, inspection: "unavailable" });
    throw error;
  } finally {
    if (pending) end();
  }
}
