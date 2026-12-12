import { realpath, stat } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import { LOCAL_COMMAND_SCOPE, type ThreadBinding } from "@workloom/contracts";
import type { ThreadReadStore, WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import type { createWorkspace } from "./workspace.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

function bindingFor(store: WorkspaceStore, cwd: string): ThreadBinding {
  if (!cwd) return { projectId: null, worktreeId: null };
  for (const project of store.listProjects()) {
    if (project.status !== "active") continue;
    if (project.workspaceRoot === cwd) return { projectId: project.id, worktreeId: null };
    const slot = store.listSlots(project.id).find(item => item.checkoutPath === cwd);
    if (slot) return { projectId: project.id, worktreeId: slot.id };
  }
  throw new RuntimeError("Workspace:InvalidPath");
}

export function checkComposerTarget(store: WorkspaceStore, prepare: ReturnType<typeof createWorkspace>["prepare"],
  reads: ThreadReadStore, authorize: (scope: string, id: string) => void | Promise<void>) {
  return async ({ cwd, files = [], references = [] }: { cwd: string; files?: string[]; references?: string[] }) => {
    const binding = bindingFor(store, cwd);
    await prepare(store.resolveBinding(binding), "read-only");
    const invalidFiles: string[] = [];
    const invalidReferences: string[] = [];
    for (const file of files) {
      const path = resolve(cwd, file);
      if (!cwd || isAbsolute(file) || !path.startsWith(cwd + sep) || await realpath(path).catch(() => null) !== path ||
          !await stat(path).then(info => info.isFile(), () => false)) invalidFiles.push(file);
    }
    for (const id of references) {
      try {
        await authorize(LOCAL_COMMAND_SCOPE, id);
        if (reads.referenceSource(id, binding)) continue;
      } catch { /* Do not disclose inaccessible sources. */ }
      invalidReferences.push(id);
    }
    return { invalidFiles, invalidReferences };
  };
}
