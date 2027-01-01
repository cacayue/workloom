import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import { create } from "zustand";
import { threads } from "./api";
import { isSendRejected } from "./thread-failure";

type Fork = { sourceId: string; runId: string; targetId: string; failed: boolean; sending?: boolean; attempted?: boolean; reason?: "notSent" | "rejected" | "unsupported" | "no_terminal_turn" };
const prefix = "workloom:fork:v1:";
const keyOf = (sourceId: string, runId: string) => prefix + JSON.stringify([sourceId, runId]);

// Independent keys keep a late completion from overwriting other runs or threads.
function loadForks() {
  const result = new Map<string, Fork>();
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const [sourceId, runId] = JSON.parse(key.slice(prefix.length));
      const targetId = localStorage.getItem(key);
      if (typeof sourceId === "string" && typeof runId === "string" && targetId) {
        result.set(key, { sourceId, runId, targetId, failed: false });
      }
    }
  } catch {
    // Dispatch still requires an independent successful read and write below.
  }
  return result;
}

export const useForks = create<ReadonlyMap<string, Fork>>(loadForks);

function publish(key: string, fork?: Fork) {
  const next = new Map(useForks.getState());
  if (fork) next.set(key, fork);
  else next.delete(key);
  useForks.setState(next, true);
}

function settle(key: string, fork: Fork, failed: boolean, reason: Fork["reason"] = "rejected") {
  if (useForks.getState().get(key)?.targetId !== fork.targetId) return;
  if (localStorage.getItem(key) === fork.targetId) localStorage.removeItem(key);
  publish(key, failed ? { ...fork, failed, reason, attempted: true } : undefined);
}

export function pendingFork(sourceId: string) {
  return [...useForks.getState().values()].find(item => item.sourceId === sourceId && !item.failed);
}

export async function requestFork(sourceId: string, runId: string, known?: string, source?: ThreadSnapshotWithHistory) {
  const key = keyOf(sourceId, runId);
  const current = useForks.getState().get(key);
  if (known && current && !current.failed && known !== current.targetId) return;
  const targetId = (current && !current.failed ? current.targetId : known) ?? localStorage.getItem(key);
  if (targetId) {
    const fork = { sourceId, runId, targetId, failed: false };
    if (!current || current.targetId !== targetId) publish(key, fork);
    const signal = new AbortController().signal;
    const snapshot = source ?? await threads.snapshot(sourceId, signal, false);
    if (snapshot.thread.id !== sourceId) return;
    const intent = snapshot.pendingForks?.find(item => item.runId === runId && item.targetId === targetId);
    if (intent?.failed) {
      settle(key, fork, true);
      return;
    }
    if (!snapshot.systemMarkers?.some(({ marker }) => marker.markerKind === "branchCreated" &&
      marker.runId === runId && marker.childThreadId === targetId)) return;
    const child = await threads.snapshot(targetId, signal, false);
    if (child.thread.id !== targetId || !child.systemMarkers?.some(({ marker }) =>
      marker.markerKind === "branchOrigin" && marker.threadId === sourceId && marker.runId === runId)) return;
    settle(key, fork, false);
    return child.thread;
  }

  const fork = { sourceId, runId, targetId: crypto.randomUUID(), failed: false, attempted: true };
  try {
    localStorage.setItem(key, fork.targetId);
    if (localStorage.getItem(key) !== fork.targetId) throw new Error("Fork guard unavailable");
  } catch {
    publish(key, { ...fork, failed: true, reason: "notSent" });
    return;
  }
  publish(key, { ...fork, sending: true });
  let result;
  try {
    result = await threads.fork(sourceId, runId, fork.targetId);
  } catch (error) {
    if (isSendRejected(error)) settle(key, fork, true);
    return;
  } finally {
    if (useForks.getState().get(key)?.targetId === fork.targetId && useForks.getState().get(key)?.sending)
      publish(key, fork);
  }
  if (result.kind === "created") {
    if (result.thread.id !== fork.targetId) return;
    settle(key, fork, false);
    return result.thread;
  }
  if (result.reason !== "unknown") settle(key, fork, true, result.reason);
}


export function dismissFork(sourceId: string, runId: string, targetId: string) {
  const key = keyOf(sourceId, runId);
  const current = useForks.getState().get(key);
  if (current?.failed && current.targetId === targetId) publish(key, { ...current, attempted: false });
}
