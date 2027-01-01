import { admit, replayReceipt } from "./send-measurement.ts";
import type { AttachmentStore } from "./attachment-store.ts";
import type { FirstExecutionContext, IsoDateTime, LaunchThreadResult, ThreadId } from "@workloom/contracts";
import type { LaunchCommand, ResolvedExecutionMetadata, SendCommandStore, WorkspaceBinding } from "../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { fingerprintCommand } from "./send-message.ts";

export function createLaunchThreadUseCase(deps: {
  isolate?: (projectId: string, base: string) => Promise<{ slot: { id: string; projectId: string }; unlock: () => Promise<string>; rollback: () => Promise<void> }>;
  claim?: AttachmentStore["claim"];
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepare: (command: LaunchCommand, isolated: boolean) => Promise<{ promptFragments?: LaunchCommand["promptFragments"]; checkedBinding: WorkspaceBinding; firstContext: FirstExecutionContext; resolvedExecution?: ResolvedExecutionMetadata }>;
  store: Pick<SendCommandStore, "replayLaunch" | "acceptLaunch">;
  now: () => IsoDateTime;
}) {
  return (command: LaunchCommand): Promise<LaunchThreadResult> => admit("launch", command, async () => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const { binding, threadId, prompt, selection } = command;
    const payloadFingerprint = fingerprintCommand([
      "launch",
      threadId,
      binding.projectId,
      binding.worktreeId,
      ...(binding.isolateWorktree ? [binding.isolateWorktree] : []),
      ...(command.mainPresetId ? [["mainPresetId", command.mainPresetId]] : []),
      prompt,
      ...(command.promptFragments?.length ? [["promptFragments", command.promptFragments]] : []),
      ...(command.attachments?.length ? [command.attachments] : []),
    ], selection, command.policy, command.references, command.collaborationEnabled, command.executionMentions);
    const replay = () => {
      const existing = deps.store.replayLaunch(command, payloadFingerprint);
      if (existing?.kind === "accepted") replayReceipt("launch", existing.receipt);
      return existing;
    };
    const existing = replay();
    if (existing) return existing;
    if (command.promptFragments?.some(fragment => fragment.kind === "citation"))
      throw new RuntimeError("Runtime:CitationInvalid");

    let workspace: Awaited<ReturnType<typeof deps.prepare>>;
    const created = binding.isolateWorktree && binding.projectId && deps.isolate
      ? await deps.isolate(binding.projectId, binding.isolateWorktree.baseBranch) : undefined;
    if (created) command = { ...command, binding: { projectId: created.slot.projectId, worktreeId: created.slot.id } };
    let result: LaunchThreadResult;
    try {
      workspace = await deps.prepare(command, !!created);
      if (workspace.promptFragments) command = { ...command, promptFragments: workspace.promptFragments };
      using batch = command.attachments?.length ? await deps.claim?.(command.threadId, command.attachments) : undefined;
      if (batch) command = { ...command, attachments: batch.refs };
      result = deps.store.acceptLaunch({ command, payloadFingerprint, ...workspace, at: deps.now() });
    } catch (error) {
      if (created) await created.rollback();
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    if (created) {
      if (result.kind === "accepted" && result.thread.worktreeId === created.slot.id) await created.unlock().catch(error => console.warn("首发已提交，工作树解锁失败", created.slot.id, error));
      else await created.rollback();
    }
    return result;
  });
}
