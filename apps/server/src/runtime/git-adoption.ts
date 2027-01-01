import type { WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { createWorkspace } from "./workspace.ts";

type Request = { target: string; action: "automatic" | "confirm" | "cancel" };
type Result = "saved" | "waiting" | "cancelled";

export function createGitAdoption(store: WorkspaceStore, probe: ReturnType<typeof createWorkspace>["adoptionTarget"],
  exclusive: <T>(action: () => Promise<T>) => Promise<T>, assertIdle: (id: string) => void,
  refresh: (id: string) => void) {
  // Consent belongs to this Host lifetime and exactly one observed directory pair.
  const pending = new Map<string, { target: string; timer: NodeJS.Timeout }>();
  const changed = new Set<string>();
  let closed = false;
  function cancel(id: string) {
    clearTimeout(pending.get(id)?.timer);
    pending.delete(id);
  }
  async function read(id: string) {
    const observed = pending.get(id);
    const candidate = await probe(id);
    // Once a change is observed, even restoring the original directory needs new consent.
    if (observed && observed === pending.get(id) && observed.target !== candidate?.target) {
      cancel(id);
      changed.add(id);
    }
    if (!candidate) return null;
    const { target, automatic } = candidate;
    const waiting = pending.get(id);
    if (waiting?.target === target) return { target, state: "waiting" as const };
    if (waiting || changed.has(id)) return { target, state: "changed" as const };
    return { target, state: automatic ? "automatic" as const : "confirm" as const };
  }
  function apply(id: string, request: Request, retry?: NodeJS.Timeout): Promise<Result> {
    return exclusive(async (): Promise<Result> => {
      const { target, action } = request;
      if (closed || (retry && pending.get(id)?.timer !== retry)) return "cancelled";
      if (action === "cancel") {
        if (pending.get(id)?.target !== target) throw new RuntimeError("Runtime:ThreadBindingChanged");
        cancel(id);
        changed.add(id);
        return "cancelled";
      }
      const candidate = await probe(id);
      if (closed || (retry && pending.get(id)?.timer !== retry)) return "cancelled";
      const current = store.getProject(id);
      if (!candidate || candidate.target !== target || current.workspaceRoot !== candidate.next.workspaceRoot ||
          current.repositoryIdentity !== null || (action === "automatic" && (!candidate.automatic || changed.has(id))))
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      try {
        assertIdle(id);
        store.relocateProject(id, current.workspaceRoot, candidate.next);
      } catch (error) {
        if (!(error instanceof RuntimeError && error.code === "Workspace:Busy")) throw error;
        cancel(id);
        const timer = setTimeout(() => {
          void apply(id, request, timer).catch(() => {
            if (pending.get(id)?.timer === timer) {
              cancel(id);
              changed.add(id);
            }
          });
        }, 2000);
        pending.set(id, { target, timer });
        return "waiting";
      }
      cancel(id);
      changed.delete(id);
      refresh(id);
      return "saved";
    });
  }
  return { read, apply, close() {
    closed = true;
    for (const id of pending.keys()) cancel(id);
  } };
}
