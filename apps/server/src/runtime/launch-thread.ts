import type { FirstExecutionContext, IsoDateTime, LaunchThreadResult, ThreadBinding, ThreadId } from "@workloom/contracts";
import type { LaunchCommand, SendCommandStore, WorkspaceBinding } from "./runtime-ports.ts";
import { fingerprintCommand } from "./send-message.ts";

export function createLaunchThreadUseCase(deps: {
  authorizeThreadAccess: (scope: string, threadId: ThreadId) => void | Promise<void>;
  prepareWorkspace: (binding: ThreadBinding) => Promise<{ checkedBinding: WorkspaceBinding; checkout: FirstExecutionContext["checkout"] }>;
  resolveFirstExecutionContext: (command: LaunchCommand, checkout: FirstExecutionContext["checkout"]) => Promise<FirstExecutionContext>;
  store: Pick<SendCommandStore, "replayLaunch" | "acceptLaunch">;
  now: () => IsoDateTime;
}) {
  return async (command: LaunchCommand): Promise<LaunchThreadResult> => {
    await deps.authorizeThreadAccess(command.scope, command.threadId);
    const { binding, threadId, prompt, selection } = command;
    const payloadFingerprint = fingerprintCommand(["launch", threadId, binding.projectId, binding.worktreeId, prompt], selection);
    const replay = () => deps.store.replayLaunch(command, payloadFingerprint);
    const existing = replay();
    if (existing) return existing;

    let workspace: Awaited<ReturnType<typeof deps.prepareWorkspace>>;
    let firstContext: FirstExecutionContext;
    try {
      workspace = await deps.prepareWorkspace(binding);
      const { checkout } = workspace;
      const context = await deps.resolveFirstExecutionContext(command, checkout);
      firstContext = binding.projectId === null || !checkout ? context : {
        ...context, ...binding, checkout, policy: { ...context.policy, cwd: checkout.root },
      };
    } catch (error) {
      const concurrent = replay();
      if (concurrent) return concurrent;
      throw error;
    }
    return deps.store.acceptLaunch({ command, payloadFingerprint, firstContext, checkedBinding: workspace.checkedBinding, at: deps.now() });
  };
}
