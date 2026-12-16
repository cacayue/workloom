import type { ThreadSegment, ThreadSegmentQuery } from "@workloom/contracts";
import type { ThreadHistory } from "../shared/ports/thread-history.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { nativeTurnKey } from "./thread-history-window.ts";
import type { createThreadRead } from "./thread-read.ts";

export type LoadHistory = Parameters<typeof createThreadRead>[1];

export function createSegmentReader(history: ThreadHistory, threadRead: ReturnType<typeof createThreadRead>, load: LoadHistory) {
  return async (query: ThreadSegmentQuery): Promise<ThreadSegment> => {
    const { threadId } = query;
    if (query.view === "rounds") {
      const page = history.page(threadId, query.limit ?? 10, query.beforeInputId);
      if (!page) throw new RuntimeError("Thread:NotFound");
      return { threadId, view: query.view, ...page };
    }
    if (query.view === "input") {
      const detail = history.expand(threadId, query.inputId);
      if (!detail) throw new RuntimeError("Thread:NotFound");
      const { inputs, cwd, assistantMessageIds, ...round } = detail;
      const delivered = [round.first, ...round.supplements].filter(i => i.delivery === "delivered");
      const turns = await Promise.all(round.attempts.map(async attempt => {
        const { id: attemptId, instanceId, providerThreadId, native } = attempt;
        if (native.kind === "unobserved") return { attemptId, messages: [], gap: "turn_unidentified" as const };
        const binding = { instanceId, providerThreadId };
        const value = await load(binding, threadId, undefined, cwd).catch(() => null);
        if (!value || value.threadId !== threadId || value.providerThreadId !== providerThreadId)
          return { attemptId, messages: [], gap: "history_unavailable" as const };
        const key = nativeTurnKey(attempt, native.turnId);
        const messages = value.messages.filter(m => nativeTurnKey(binding, m.providerTurnId) === key);
        if (!messages.length) return { attemptId, messages, gap: "turn_missing" as const };
        // A progress message cannot stand in for a missing final answer. Only
        // compare IDs within the selected Run and native turn.
        const replies = messages.filter(m => m.role === "assistant");
        const readable = new Set(replies.filter(m => m.text.trim()).map(m => m.messageId));
        const partial = messages.filter(m => m.role === "user").length !== delivered.length ||
          replies.some(m => !m.text.trim()) || assistantMessageIds.some(id => !readable.has(id)) ||
          (native.kind === "terminal" && native.outcome === "completed" && !readable.size);
        return { attemptId, messages, gap: partial ? "partial_history" as const : null };
      }));
      const resultAccess = turns.some(turn => turn.gap === "partial_history") ? "partial_history"
        : turns.some(turn => turn.messages.some(m => m.role === "assistant" && m.text.trim())) ? "available" : "unavailable";
      return { ...round, resultAccess, view: query.view, inputs: inputs.map(({ id, prompt }) => ({ inputId: id, prompt })), turns };
    }

    const { offset = 0, limit = 10 } = query;
    const page = await threadRead.snapshot(threadId, true, undefined, { offset, limit });
    if (!page) throw new RuntimeError("Thread:NotFound");
    const next = offset + page.runs.length;
    return { threadId, nextOffset: next < (page.totalRuns ?? 0) ? next : null,
      runs: page.runs.map(run => {
        const messages = (page.inputs ?? []).filter(i => i.id === run.inputId)
          .map(i => ({ role: "user" as const, text: i.prompt }));
        const replies = page.attempts.filter(a => a.runId === run.id).flatMap(a => {
          if (a.native.kind === "unobserved") return [];
          const turn = a.native.turnId;
          const history = page.history?.find(h => h.binding.instanceId === a.instanceId &&
            h.binding.providerThreadId === a.providerThreadId);
          return history?.status === "available" ? history.value.messages
            .filter(m => m.providerTurnId === turn && m.role === "assistant")
            .map(m => ({ role: m.role, text: m.text })) : [];
        });
        return { runId: run.id, status: run.status, messages: [...messages, ...replies],
          activities: page.timelineByRun?.[run.id] ?? [] };
      }) };
  };
}
