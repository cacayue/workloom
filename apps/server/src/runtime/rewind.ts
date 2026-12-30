import { Effect } from "effect";
import type { ThreadProviderBinding } from "@workloom/contracts";
import type { ProviderThreadSnapshot, ProviderAdapter } from "@workloom/provider-core";
import type { CancellationStore, ThreadReadStore } from "../shared/ports/runtime-stores.ts";
import { acceptsBinding, rememberBinding } from "../shared/native-bindings.ts";
import { rewindFiles } from "./rewind-files.ts";

interface Request {
  throughSeq: number;
  mode: "preview" | "unsent" | "conversation" | "files";
  files?: readonly string[];
}

interface Dependencies {
  read: ThreadReadStore["snapshot"];
  commit: CancellationStore["rewind"];
  busy: () => boolean;
  check: () => Promise<void>;
  close: () => Promise<void>;
  adapter: (instanceId: string) => Promise<ProviderAdapter>;
  history: (binding: ThreadProviderBinding, root: string) => Promise<ProviderThreadSnapshot | null>;
  root: (ids: readonly string[]) => Promise<string | undefined>;
}

export async function rewind(threadId: string, runId: string, request: Request, deps: Dependencies) {
  const result = (kind: "done" | "ready" | "blocked" | "files_failed", files: string[] = [], conflict = false) => ({ kind, files, conflict });
  const snap = deps.read(threadId);
  if (!snap || snap.throughSeq !== request.throughSeq || snap.thread.activeRun || snap.thread.readOnly ||
    snap.thread.archivedAt || snap.thread.settledAt || deps.busy() || snap.inputs?.some(i => i.status === "queued")) return result("blocked");
  const index = snap.runs.findIndex(r => r.id === runId);
  const target = snap.runs[index];
  if (!target || !snap.inputs?.some(i => i.id === target.inputId && i.sourceKind === "user")) return result("blocked");
  const tail = snap.runs.slice(index);
  const ids = tail.map(r => r.id);
  const attempts = snap.attempts.filter(a => ids.includes(a.runId) && a.dispatch.kind === "possiblyDelivered");
  if (request.mode === "unsent") {
    if (tail.length !== 1 || target.status !== "cancelled" || attempts.length ||
      !snap.inputs?.some(i => i.id === target.inputId && i.status === "cancelled" && i.lastPreflightError?.code !== "Runtime:OutcomeUnknown")) return result("blocked");
    return result(deps.commit(threadId, ids, request.throughSeq, new Date().toISOString()) ? "done" : "blocked");
  }
  const first = attempts[0];
  const context = target.firstContext;
  if (!first || !context || context.projectId !== snap.thread.projectId || context.worktreeId !== snap.thread.worktreeId ||
    first.runId !== runId || context.selection.instanceId !== first.instanceId ||
    attempts.some(a => a.native.kind !== "terminal" || a.providerThreadId !== first.providerThreadId || a.instanceId !== first.instanceId) ||
    !snap.bindings.some(b => b.instanceId === first.instanceId && b.providerThreadId === first.providerThreadId)) return result("blocked");
  const adapter = await deps.adapter(first.instanceId);
  if (adapter.driverKind !== "codex" || !acceptsBinding(adapter, threadId, first.providerThreadId)) return result("blocked");
  const previous = snap.attempts.findLast(a => !ids.includes(a.runId) && a.dispatch.kind === "possiblyDelivered");
  if (previous && (previous.instanceId !== first.instanceId || previous.native.kind !== "terminal")) return result("blocked");
  if (!previous && snap.systemMarkers?.some(m => m.marker.markerKind === "branchOrigin")) return result("blocked");
  const root = await deps.root(ids).catch(() => undefined);
  const plan = request.mode !== "conversation" && root && root === context.policy.cwd &&
    context.policy.runtimeMode !== "read-only" && tail.every(r => r.firstContext?.policy.cwd === root)
    ? await rewindFiles(root, threadId, ids, async () => {
      const history = await deps.history({ instanceId: first.instanceId, providerThreadId: first.providerThreadId }, root);
      if (!history || history.providerThreadId !== first.providerThreadId || history.threadId !== threadId) return [];
      const turns = new Set(attempts.flatMap(a => a.native.kind === "terminal" ? [a.native.turnId] : []));
      return history.toolCalls.filter(call => turns.has(call.providerTurnId) && call.status === "completed" && call.actionKind === "edit");
    }).catch(() => undefined) : undefined;
  if (request.mode === "preview") return result("ready", plan?.files, plan?.conflict);
  if (request.mode === "files" && (!plan || plan.conflict || plan.files.length !== request.files?.length ||
    plan.files.some((file, i) => file !== request.files?.[i]))) return result("blocked");
  await deps.close();
  const turnId = previous?.native.kind === "terminal" ? previous.native.turnId : undefined;
  let nativeId: string | null = null;
  if (turnId) {
    nativeId = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const session = yield* adapter.openSession(context);
      if (!session.forkThread) return null;
      return yield* session.forkThread({ threadId, targetThreadId: threadId, providerThreadId: first.providerThreadId, keepThroughTurnId: turnId });
    })).pipe(Effect.timeout("30 seconds")));
    if (!nativeId) return result("blocked");
  }
  await deps.check();
  if (deps.busy() || !acceptsBinding(adapter, threadId, first.providerThreadId)) return result("blocked");
  if (nativeId) rememberBinding(adapter, threadId, nativeId);
  let committed = false;
  try {
    committed = deps.commit(threadId, ids, request.throughSeq, new Date().toISOString(), { instanceId: first.instanceId, nativeId });
  } finally {
    if (!committed && nativeId) rememberBinding(adapter, threadId, first.providerThreadId);
  }
  if (!committed) return result("blocked");
  if (request.mode === "files" && !await plan!.restore().catch(() => false)) return result("files_failed");
  return result("done");
}
