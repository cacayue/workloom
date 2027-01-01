import { ApiClientError } from "@/api/orpc-client";
import { RUNTIME_ERROR_CODES, type JobControl, type JobView } from "@workloom/contracts";
import { loadRecoveryGuards, saveRecoveryGuards } from "./recovery-key";
import { isSendRejected } from "./thread-failure";

const storageKey = "workloom:job-restart-guards:v1";
const guards = loadRecoveryGuards<{ id: string }>(storageKey);
const submitting = new Set<string>();
export class JobUnconfirmed extends Error {}
const unknown = () => new JobUnconfirmed("Runtime:OutcomeUnknown");

const stopKey = "workloom:job-stop-guards:v1";
const stops = loadRecoveryGuards<{ id: string }>(stopKey);

export function pendingJobIds(threadId: string) {
  const result = new Set<string>();
  for (const key of [...stops.keys(), ...guards.keys()]) {
    try {
      const [owner, id] = JSON.parse(key);
      if (owner === threadId && typeof id === "string") result.add(id);
    } catch { /* Ignore unreadable identities, never dispatch them. */ }
  }
  return [...result];
}

export function pendingJobAction(threadId: string, jobId: string) {
  const target = JSON.stringify([threadId, jobId]);
  if (stops.has(target)) return "stop";
  if (guards.has(target)) return "restart";
  return undefined;
}

type WriteJob = (body: JobControl) => Promise<JobView>;
type ReadJobs = () => Promise<JobView | undefined>;

export function requestJobControl(
  threadId: string,
  jobId: string,
  action: "stop" | "restart" | "retry" | "check",
  write: WriteJob,
  read: ReadJobs,
) {
  // A confirmation may predate another entry point's pending operation.
  const pending = pendingJobAction(threadId, jobId);
  const request = (pending ?? action) === "stop" ? requestJobStop : requestJobRestart;
  return request(threadId, jobId, pending || action === "check" ? undefined : write, read);
}

async function requestJobStop(threadId: string, jobId: string, write: WriteJob | undefined, read: ReadJobs) {
  const target = JSON.stringify([threadId, jobId]);
  const prior = stops.get(target);
  if (!prior && !write) return;
  const guard = prior ?? { id: jobId };
  if (!prior) {
    stops.set(target, guard);
    if (!saveRecoveryGuards(stopKey, stops)) {
      stops.delete(target);
      throw new Error("Could not persist job stop guard");
    }
  }
  function settle() {
    if (stops.get(target) !== guard) return;
    stops.delete(target);
    saveRecoveryGuards(stopKey, stops);
  }
  try {
    const view = prior || !write ? await read() : await write({ id: jobId, action: "stop" });
    const job = view?.jobs.find(item => item.id === jobId && item.threadId === threadId);
    if (!job || !["stopped", "completed", "failed"].includes(job.status)) throw unknown();
    settle();
  } catch (error) {
    // Host also reports Busy when the process has not confirmed termination.
    const busy = error instanceof ApiClientError && error.errorInfo.code === RUNTIME_ERROR_CODES.WorkspaceBusy;
    if (!prior && !busy && isSendRejected(error)) settle();
    throw error;
  }
}

async function requestJobRestart(threadId: string, jobId: string, write: WriteJob | undefined, read: ReadJobs) {
  const target = JSON.stringify([threadId, jobId]);
  const hasReceipt = (view: JobView | undefined, id: string) =>
    view?.jobs.some(job => job.id === id && job.threadId === threadId);
  if (submitting.has(target)) throw unknown();
  const prior = guards.get(target);
  if (prior) {
    // A repeat on the original task is only a read, even when that read proves admission.
    if (!hasReceipt(await read(), prior.id)) throw unknown();
    if (guards.get(target) === prior) {
      guards.delete(target);
      saveRecoveryGuards(storageKey, guards);
    }
    return;
  }

  // A check rendered before another reader settled the guard must never become a write.
  if (!write) return;
  const id = crypto.randomUUID();
  guards.set(target, { id });
  if (!saveRecoveryGuards(storageKey, guards)) {
    guards.delete(target);
    throw new Error("Could not persist job restart guard");
  }
  submitting.add(target);
  try {
    if (!hasReceipt(await write({ id: jobId, action: "restart", restartId: id }), id)) throw unknown();
  } catch (error) {
    if (!isSendRejected(error)) throw error;
    guards.delete(target);
    saveRecoveryGuards(storageKey, guards);
    throw error;
  } finally {
    submitting.delete(target);
  }
  guards.delete(target);
  saveRecoveryGuards(storageKey, guards);
}
