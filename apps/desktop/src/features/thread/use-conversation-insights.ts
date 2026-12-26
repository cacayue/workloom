import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationInsightsPage, ConversationInsightsQuery } from "@workloom/contracts";

export type InsightsReader = (query: ConversationInsightsQuery, signal: AbortSignal) => Promise<ConversationInsightsPage | "unavailable">;
type Owner = Pick<ConversationInsightsQuery, "threadId" | "projectId">;
type Entry = ConversationInsightsPage["entries"][number];
type Usage = Extract<Entry["sample"], { kind: "usage" }>;

// A mounted reader belongs to one project and thread. The inspector keys that lifetime.
export function useConversationInsights({ threadId, projectId }: { threadId: string; projectId: string | null | undefined }, read: InsightsReader, revision: string, disconnected: boolean) {
  const [head, setHead] = useState<ConversationInsightsPage>();
  const [older, setOlder] = useState<ConversationInsightsPage[]>([]);
  const [status, setStatus] = useState<"waiting" | "loading" | "ready" | "error" | "unavailable">("waiting");
  const [failedBefore, setFailedBefore] = useState<number>();
  const pending = useRef<AbortController | null>(null);
  const revoke = useCallback(() => {
    pending.current?.abort();
    setHead(undefined);
    setOlder([]);
    setStatus("unavailable");
  }, []);
  const fetchPage = useCallback(async (before?: number) => {
    if (projectId === undefined || disconnected) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setStatus(previous => previous === "unavailable" ? previous : "loading");
    try {
      const page = await read({ threadId, projectId, ...(before !== undefined && { before }) }, controller.signal);
      if (controller.signal.aborted) return;
      if (page === "unavailable") {
        revoke();
        return;
      }
      if (before === undefined) {
        setHead(page);
        setOlder([]);
      } else {
        setOlder(pages => [...pages, page]);
      }
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) {
        setFailedBefore(before);
        setStatus(previous => previous === "unavailable" ? previous : "error");
      }
    }
  }, [disconnected, projectId, read, revoke, threadId]);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => { if (!controller.signal.aborted) void fetchPage(); });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [fetchPage, revision]);
  const recording = head?.gaps.includes("recording_pending");
  useEffect(() => {
    if (!recording || status !== "ready" || disconnected || older.length) return;
    const timer = window.setTimeout(() => void fetchPage(), 500);
    return () => window.clearTimeout(timer);
  }, [disconnected, fetchPage, older.length, recording, status]);
  const nextBefore = (older.at(-1) ?? head)?.nextBefore ?? null;
  return { head, older, nextBefore, status: projectId === undefined ? "waiting" as const : status, headFailed: status === "error" && failedBefore === undefined, revoke,
    loadMore: () => { if (nextBefore !== null) void fetchPage(nextBefore); },
    retry: () => void fetchPage(failedBefore) };
}

function addUsage(target: Map<string, Usage>, entries: readonly Entry[], runId: string, attempts: ReadonlySet<string>) {
  for (const { sample } of entries) {
    if (sample.kind === "usage" && sample.runId === runId && attempts.has(sample.attemptId) && !target.has(sample.attemptId))
      target.set(sample.attemptId, sample);
  }
}

// Resolve only the active Run's Attempts. Historical reads never replace the headline window.
export function useAttemptInsights({ threadId, projectId }: Owner, runId: string, attempts: readonly string[],
  head: ConversationInsightsPage, read: InsightsReader, enabled: boolean, disconnected: boolean, revoke: () => void) {
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<{ head: ConversationInsightsPage; key: string; revision: number; entries: Map<string, Usage>; failed: boolean }>();
  const key = JSON.stringify(attempts);
  const current = new Map<string, Usage>();
  addUsage(current, head.entries, runId, new Set(attempts));
  const incomplete = enabled && current.size < attempts.length && head.nextBefore !== null;
  useEffect(() => {
    if (!incomplete || disconnected) return;
    const controller = new AbortController();
    const wanted = new Set<string>(JSON.parse(key));
    async function resolve(first: ConversationInsightsPage) {
      const entries = new Map<string, Usage>();
      addUsage(entries, first.entries, runId, wanted);
      let before = first.nextBefore;
      try {
        while (!controller.signal.aborted && before !== null && entries.size < wanted.size) {
          const page = await read({ threadId, projectId, before }, controller.signal);
          if (controller.signal.aborted) return;
          if (page === "unavailable") {
            revoke();
            return;
          }
          addUsage(entries, page.entries, runId, wanted);
          before = page.nextBefore;
        }
        if (!controller.signal.aborted) setHistory({ head: first, key, revision, entries, failed: false });
      } catch {
        if (!controller.signal.aborted) setHistory({ head: first, key, revision, entries, failed: true });
      }
    }
    void Promise.resolve().then(() => { if (!controller.signal.aborted) void resolve(head); });
    return () => controller.abort();
  }, [head, key, disconnected, incomplete, projectId, read, revision, revoke, runId, threadId]);
  const result = history?.head === head && history.key === key && history.revision === revision ? history : undefined;
  return { entries: result?.entries ?? current, loading: !!incomplete && !result && !disconnected,
    failed: result?.failed ?? false, retry: () => setRevision(n => n + 1) };
}
