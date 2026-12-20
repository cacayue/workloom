import type { TargetResolutionInput, TargetResolutionResult } from "@workloom/contracts";
import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import {
  createTargetResolver,
  type ExecutionSpecStageResult,
  type TargetResolutionContext,
  type TargetResolutionDeps,
} from "./target-resolution.ts";

interface DelegationKernelOptions {
  readonly targetResolution?: TargetResolutionDeps;
}

interface DelegationKernelBase {
  admit(input: Parameters<DelegationStore["admit"]>[0]): ReturnType<DelegationStore["admit"]>;
  getByHandle: DelegationStore["getByHandle"];
  getByRequestKey: DelegationStore["getByRequestKey"];
  ownsChild: DelegationStore["ownsChild"];
  listByParent: DelegationStore["listByParent"];
  readDelegationResult: DelegationStore["readDelegationResult"];
  cancelForThread(threadId: string, deleting: boolean): Promise<void>;
  cancel(id: string): Promise<DelegationRecord | null>;
  recover(blockedWorkspaces: ReadonlySet<string | undefined>): Promise<void>;
}

interface DelegationKernelTargetVerifier {
  readonly resolvePreset?: TargetResolutionDeps["resolvePreset"];
  resolveExecutionSpec(
    input: Omit<TargetResolutionInput, "targetCwd"> & { targetCwd?: string },
    context?: Omit<TargetResolutionContext, "mode">,
  ): Promise<ExecutionSpecStageResult>;
  verifyWorkspaceContext(
    spec: ExecutionSpecStageResult,
    targetCwd: string,
    context?: Pick<TargetResolutionContext, "prompt" | "sourceCwd">,
  ): Promise<TargetResolutionResult>;
}

export function createDelegationKernel(
  store: DelegationStore,
  now: () => string,
  cleanup: (child: DelegationRecord) => Promise<void>,
  wake: () => void,
  options: { readonly targetResolution: TargetResolutionDeps },
): DelegationKernelBase & DelegationKernelTargetVerifier;
export function createDelegationKernel(
  store: DelegationStore,
  now: () => string,
  cleanup: (child: DelegationRecord) => Promise<void>,
  wake: () => void,
  options?: DelegationKernelOptions,
): DelegationKernelBase & Partial<DelegationKernelTargetVerifier>;
export function createDelegationKernel(
  store: DelegationStore,
  now: () => string,
  cleanup: (child: DelegationRecord) => Promise<void>,
  wake: () => void,
  options?: DelegationKernelOptions,
): DelegationKernelBase & Partial<DelegationKernelTargetVerifier> {
  const targetResolver = options?.targetResolution
    ? createTargetResolver(options.targetResolution)
    : undefined;

  async function reclaim(child: DelegationRecord) {
    await cleanup(child);
    store.finishCleanup(child.id, now());
    wake();
  }

  const base: DelegationKernelBase = {
    admit(input: Parameters<DelegationStore["admit"]>[0]) {
      const result = store.admit(input);
      if (result.kind === "admitted") wake();
      return result;
    },
    getByHandle: store.getByHandle,
    getByRequestKey: store.getByRequestKey,
    ownsChild: store.ownsChild,
    listByParent: store.listByParent,
    readDelegationResult: store.readDelegationResult,
    async cancelForThread(threadId: string, deleting: boolean) {
      const pending = store.cancelForThread(threadId, now(), deleting);
      for (const child of pending) await reclaim(child);
    },
    async cancel(id: string) {
      const child = store.cancelDelegationCas(id, now());
      if (child?.cleanupState !== "pending") return child;
      await reclaim(child);
      return store.getById(id);
    },
    async recover(blockedWorkspaces: ReadonlySet<string | undefined>) {
      // The process registry runs before Host creation. An unresolved tree must stay pending.
      for (const { delegation, cwd } of store.pendingCleanup()) {
        if (!blockedWorkspaces.has(undefined) && !blockedWorkspaces.has(cwd)) await reclaim(delegation);
      }
      store.recoverDelegations(now());
    },
  };

  if (!targetResolver) return base;

  return {
    ...base,
    ...(options?.targetResolution?.resolvePreset && { resolvePreset: options.targetResolution.resolvePreset }),
    resolveExecutionSpec(
      input: Omit<TargetResolutionInput, "targetCwd"> & { targetCwd?: string },
      context: Omit<TargetResolutionContext, "mode"> = {},
    ): Promise<ExecutionSpecStageResult> {
      return targetResolver.resolveExecutionSpec(input, {
        ...context,
        mode: "delegation",
        ...(context.parentInstanceId !== undefined && context.requireMcp === undefined && { requireMcp: true }),
      });
    },
    verifyWorkspaceContext(
      spec: ExecutionSpecStageResult,
      targetCwd: string,
      context: Pick<TargetResolutionContext, "prompt" | "sourceCwd"> = {},
    ): Promise<TargetResolutionResult> {
      return targetResolver.verifyWorkspaceContext(spec, targetCwd, context);
    },
  };
}
