import { RUNTIME_ERROR_CODES, type SetThreadBindingBody, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { ApiClientError } from "@/api/orpc-client";
import { threads } from "./api";
import { isSendRejected } from "./thread-failure";

function persist(key: string, value: string) {
  localStorage.setItem(key, value);
  if (localStorage.getItem(key) !== value) throw new Error("Command identity not saved");
}

function release(key: string, value: string) {
  if (localStorage.getItem(key) !== value) return false;
  localStorage.removeItem(key);
  return true;
}

type BindingTarget = { projectId: string | null; worktreeId: string | null; isolated: boolean };

export function pendingBinding(id: string): BindingTarget | undefined {
  try {
    const value = localStorage.getItem("workloom:binding:v1:" + id);
    return value ? JSON.parse(value) : undefined;
  } catch { return undefined; }
}

export function pendingStop(id: string, runId: string) {
  try { return !!localStorage.getItem(stopKey(id, runId)); }
  catch { return false; }
}

export async function requestBinding(id: string, body: SetThreadBindingBody, unchanged: boolean, readOnly = false) {
  const key = "workloom:binding:v1:" + id;
  const prior = localStorage.getItem(key);
  if (!prior && (unchanged || readOnly)) return;
  const isolation = "isolateWorktree" in body ? body.isolateWorktree : undefined;
  const reserved = !prior && isolation && body.worktreeId === null ? crypto.randomUUID() : undefined;
  const target: BindingTarget = prior ? JSON.parse(prior) : {
    projectId: body.projectId, worktreeId: reserved ?? body.worktreeId, isolated: !!isolation,
  };
  const identity = prior ?? JSON.stringify({ ...target, nonce: crypto.randomUUID() });
  if (!prior) persist(key, identity);
  try {
    const updated = prior
      ? (await threads.snapshot(id, AbortSignal.timeout(10000), false)).thread
      : await threads.bind(id, reserved && "isolateWorktree" in body
        ? { ...body, isolateWorktree: { ...body.isolateWorktree, newWorktreeId: reserved } } : body);
    if (updated.id !== id || updated.projectId !== target.projectId || updated.worktreeId !== target.worktreeId) return;
    if (!release(key, identity)) return;
    return { updated, isolated: target.isolated, checked: !!prior };
  } catch (error) {
    if (readOnly) throw error;
    if (!prior && isSendRejected(error)) {
      if (!release(key, identity)) return;
      throw error;
    }
    // Neither a missing snapshot nor a lost reply proves the write was rejected.
    return;
  }
}

const stopPrefix = (id: string) => "workloom:stop:v1:" + JSON.stringify(id) + ":";
const stopKey = (id: string, runId: string) => stopPrefix(id) + runId;

export function reconcileStops(snapshot: ThreadSnapshotWithHistory) {
  try {
    const id = snapshot.thread.id;
    const prefix = stopPrefix(id);
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const runId = key.slice(prefix.length);
      const run = snapshot.runs.find(item => item.id === runId);
      if (run && ("finishedAt" in run ||
        snapshot.attempts.findLast(item => item.runId === runId)?.cancellation?.delivery === "rejected")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // A retained guard only allows another read.
  }
}

export async function requestStop(id: string, runId: string) {
  const key = stopKey(id, runId);
  const prior = localStorage.getItem(key);
  if (prior) {
    const snapshot = await threads.snapshot(id, AbortSignal.timeout(10000), false).catch(() => null);
    if (snapshot?.thread.id !== id) return "unknown";
    const run = snapshot.runs.find(item => item.id === runId);
    if (run && "finishedAt" in run) {
      release(key, prior);
      return "terminal";
    }
    const delivery = snapshot.attempts.findLast(item => item.runId === runId)?.cancellation?.delivery;
    if (delivery === "rejected") {
      release(key, prior);
      return "rejected";
    }
    return delivery === "pending" || delivery === "acknowledged" ? "requested" : "unknown";
  }
  const identity = crypto.randomUUID();
  persist(key, identity);
  try {
    const result = await threads.cancel(id, runId);
    if (result.runId !== runId) return "unknown";
    if (result.status === "cancelled") release(key, identity);
    return result.status;
  } catch (error) {
    if (isSendRejected(error) && error instanceof ApiClientError &&
      error.errorInfo.code !== RUNTIME_ERROR_CODES.CancelUnconfirmed) {
      release(key, identity);
      throw error;
    }
    return "unknown";
  }
}
