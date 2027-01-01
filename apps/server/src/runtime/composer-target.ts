import {
  LOCAL_COMMAND_SCOPE,
  type TargetResolutionInput,
  type TargetResolutionResult,
  type ThreadBinding,
  type WorkspaceExecutionCheck,
  type RuntimeMode,
} from "@workloom/contracts";
import type { ThreadReadStore, WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import type { createWorkspace } from "./workspace.ts";
import { resolveExecutionPolicy } from "./policy-resolver.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { verifyWorkspaceFiles } from "./workspace-skills-refs.ts";
import {
  createTargetResolver,
  type TargetResolutionContext,
  type TargetResolutionDeps,
} from "./target-resolution.ts";

function findBinding(store: WorkspaceStore, cwd: string): { binding: ThreadBinding; slotReadonly: boolean } | null {
  if (!cwd) return { binding: { projectId: null, worktreeId: null }, slotReadonly: false };
  for (const project of store.listProjects()) {
    if (project.status !== "active") continue;
    if (project.workspaceRoot === cwd) return { binding: { projectId: project.id, worktreeId: null }, slotReadonly: false };
    const slot = store.listSlots(project.id).find(item => item.checkoutPath === cwd);
    if (slot) return { binding: { projectId: project.id, worktreeId: slot.id }, slotReadonly: slot.readonly };
  }
  return null;
}

function bindingFor(store: WorkspaceStore, cwd: string): ThreadBinding {
  const matched = findBinding(store, cwd);
  if (!matched) throw new RuntimeError("Workspace:InvalidPath");
  return matched.binding;
}

interface ComposerTargetResolutionContext extends Omit<TargetResolutionContext, "mode"> {
  readonly allowUnboundCwd?: boolean;
}

export function checkComposerTarget(
  store: WorkspaceStore,
  prepare: ReturnType<typeof createWorkspace>["prepare"],
  reads: ThreadReadStore,
  authorize: (scope: string, id: string) => void | Promise<void>,
  resolveModel: (selection: WorkspaceExecutionCheck["selection"], mode: WorkspaceExecutionCheck["policy"]["interactionMode"]) =>
    Promise<{ supportedRuntimeModes: readonly RuntimeMode[] }>,
  targetDeps?: Omit<TargetResolutionDeps, "verifyCwd">,
) {
  const check = async ({ cwd, projectId, files = [], references = [], execution }: {
    cwd: string; projectId?: string | null; files?: string[]; references?: string[]; execution?: WorkspaceExecutionCheck;
  }) => {
    const binding = bindingFor(store, cwd);
    if (projectId !== undefined && binding.projectId !== projectId) throw new RuntimeError("Workspace:InvalidPath");
    const workspace = store.resolveBinding(binding);
    let mode: RuntimeMode = "read-only";
    if (execution) {
      const { policy, selection } = execution;
      const resolved = await resolveModel(selection, policy.interactionMode);
      mode = resolveExecutionPolicy({
        requestedMode: policy.runtimeMode, requestedInteraction: policy.interactionMode,
        supportedModes: resolved.supportedRuntimeModes, slotReadonly: workspace.slot?.readonly === true,
      }).runtimeMode;
    }
    await prepare(workspace, mode);
    const checked = files.length
      ? await verifyWorkspaceFiles(cwd, files, { allowSymlinkInsideRoot: false })
      : { results: [] as { file: string; ok: boolean }[] };
    const invalidFiles = checked.results.filter(item => !item.ok).map(item => item.file);
    const invalidReferences: string[] = [];
    for (const id of references) {
      try {
        await authorize(LOCAL_COMMAND_SCOPE, id);
        if (reads.referenceSource(id)) continue;
      } catch { /* Do not disclose inaccessible sources. */ }
      invalidReferences.push(id);
    }
    return { invalidFiles, invalidReferences };
  };

  async function resolveTarget(
    input: TargetResolutionInput,
    context: ComposerTargetResolutionContext = {},
  ): Promise<TargetResolutionResult> {
    if (!targetDeps) {
      throw new Error("Composer target resolution dependencies are not configured");
    }
    const matched = findBinding(store, input.targetCwd);
    const resolver = createTargetResolver({
      ...targetDeps,
      verifyCwd: async (canonicalCwd, mode) => {
        if (!matched) {
          if (context.allowUnboundCwd) return;
          throw new RuntimeError("Workspace:InvalidPath");
        }
        if (matched.binding.projectId === null) return;
        const checkout = await prepare(store.resolveBinding(matched.binding), mode);
        if (!checkout || checkout.root !== canonicalCwd) {
          throw new RuntimeError("Runtime:WorktreeUnavailable");
        }
      },
    });
    return resolver.resolve(input, {
      ...context,
      mode: "thread",
      projectId: context.projectId ?? matched?.binding.projectId ?? null,
      slotReadonly: context.slotReadonly ?? matched?.slotReadonly ?? false,
    });
  }

  return Object.assign(check, { resolveTarget });
}
