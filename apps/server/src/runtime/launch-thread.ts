import type { AttachmentRef } from "@workloom/contracts";
import type { FirstExecutionContext, IsoDateTime, LaunchThreadResult, ThreadId } from "@workloom/contracts";
import type { LaunchCommand, SendCommandStore, WorkspaceBinding } from "./runtime-ports.ts";
import { fingerprintCommand } from "./send-message.ts";

export function createLaunchThreadUseCase(deps: {
  claim?: (id: string, refs: readonly AttachmentRef[]) => Promise<AttachmentRef[]>;
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepare: (command: LaunchCommand) => Promise<{ checkedBinding: WorkspaceBinding; firstContext: FirstExecutionContext }>;
  store: Pick<SendCommandStore, "replayLaunch" | "acceptLaunch">;
  now: () => IsoDateTime;
}) {
  return async (command: LaunchCommand): Promise<LaunchThreadResult> => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const { binding, threadId, prompt, selection } = command;
    const payloadFingerprint = fingerprintCommand(["launch", threadId, binding.projectId, binding.worktreeId, prompt, ...(command.attachments?.length ? [command.attachments] : [])], selection, command.policy);
    const replay = () => deps.store.replayLaunch(command, payloadFingerprint);
    const existing = replay();
    if (existing) return existing;

    let workspace: Awaited<ReturnType<typeof deps.prepare>>;
    try {
      workspace = await deps.prepare(command);
      if (command.attachments?.length && deps.claim) command = { ...command, attachments: await deps.claim(command.threadId, command.attachments) };
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    return deps.store.acceptLaunch({ command, payloadFingerprint, ...workspace, at: deps.now() });
  };
}
