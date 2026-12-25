import type { HistoryRound, ThreadSegment, ThreadSegmentQuery } from "@workloom/contracts";
import type { ThreadHistory, ThreadHistoryReadOptions } from "../shared/ports/thread-history.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { nativeTurnKey } from "./thread-history-window.ts";
import type { createThreadRead } from "./thread-read.ts";

export type LoadHistory = Parameters<typeof createThreadRead>[1];

export interface SegmentReadOptions extends ThreadHistoryReadOptions {
  /** Strip source thread's private child delegation metadata on cross-thread peer reads. */
  readonly stripPeerPrivateMetadata?: boolean;
}

function redactEntry(entry: HistoryRound["first"]): HistoryRound["first"] {
  const { executionMentions, promptFragments, ...rest } = entry;
  const mentions = executionMentions?.filter(mention => mention.kind !== "child_thread");
  const fragments = promptFragments?.filter(fragment => fragment.kind !== "child_thread");
  return {
    ...rest,
    ...(mentions?.length && { executionMentions: mentions }),
    ...(fragments?.length && { promptFragments: fragments }),
  };
}

function redactRound<T extends Pick<HistoryRound, "tasks" | "first" | "supplements">>(round: T): T {
  return {
    ...round,
    tasks: [],
    first: redactEntry(round.first),
    supplements: round.supplements.map(redactEntry),
  };
}

function sliceMessagesToAuthorizedUsers<T extends { readonly role: string }>(
  messages: readonly T[],
  maxUsers: number,
): readonly T[] {
  if (maxUsers <= 0) return [];
  let seenUsers = 0;
  for (let i = 0; i < messages.length; i++) {
    if (messages[i]!.role === "user") {
      seenUsers += 1;
      if (seenUsers > maxUsers) return messages.slice(0, i);
    }
  }
  return messages;
}

export function createSegmentReader(history: ThreadHistory, threadRead: ReturnType<typeof createThreadRead>, load: LoadHistory) {
  return async (query: ThreadSegmentQuery, options?: SegmentReadOptions): Promise<ThreadSegment> => {
    const { threadId } = query;
    if (threadRead.blocked(threadId)) throw new RuntimeError("Thread:NotFound");
    const historyOptions: ThreadHistoryReadOptions | undefined =
      options?.maxEventRowId !== undefined || options?.excludeDelegationResults
        ? {
          ...(options.maxEventRowId !== undefined && { maxEventRowId: options.maxEventRowId }),
          ...(options.excludeDelegationResults && { excludeDelegationResults: true }),
        }
        : undefined;

    if (query.view === "rounds") {
      const page = history.page(threadId, query.limit ?? 10, query.beforeInputId, historyOptions);
      if (!page) throw new RuntimeError("Thread:NotFound");
      const rounds = options?.stripPeerPrivateMetadata
        ? page.rounds.map(redactRound)
        : page.rounds;
      return { threadId, view: query.view, rounds, nextBeforeInputId: page.nextBeforeInputId };
    }
    if (query.view === "input") {
      const detail = history.expand(threadId, query.inputId, historyOptions);
      if (!detail) throw new RuntimeError("Thread:NotFound");
      const { inputs, cwd, assistantMessageIds, ...rawRound } = detail;
      const round = options?.stripPeerPrivateMetadata ? redactRound(rawRound) : rawRound;
      const delivered = [round.first, ...round.supplements].filter(i => i.delivery === "delivered");
      const turns = await Promise.all(round.attempts.map(async attempt => {
        const { id: attemptId, instanceId, providerThreadId, native } = attempt;
        if (native.kind === "unobserved") return { attemptId, messages: [], gap: "turn_unidentified" as const };
        const binding = { instanceId, providerThreadId };
        const value = await load(binding, threadId, undefined, cwd).catch(() => null);
        if (!value || value.threadId !== threadId || value.providerThreadId !== providerThreadId)
          return { attemptId, messages: [], gap: "history_unavailable" as const };
        const key = nativeTurnKey(attempt, native.turnId);
        const turnMessages = value.messages.filter(m => nativeTurnKey(binding, m.providerTurnId) === key);
        const messages = historyOptions?.maxEventRowId !== undefined
          ? sliceMessagesToAuthorizedUsers(turnMessages, delivered.length)
          : turnMessages;
        if (!messages.length) return { attemptId, messages: [...messages], gap: "turn_missing" as const };
        // A progress message cannot stand in for a missing final answer. Only
        // compare IDs within the selected Run and native turn.
        const replies = messages.filter(m => m.role === "assistant");
        const readable = new Set(replies.filter(m => m.text.trim()).map(m => m.messageId));
        const partial = messages.filter(m => m.role === "user").length !== delivered.length ||
          replies.some(m => !m.text.trim()) ||
          (historyOptions?.maxEventRowId === undefined && assistantMessageIds.some(id => !readable.has(id))) ||
          (native.kind === "terminal" && native.outcome === "completed" && !readable.size);
        return { attemptId, messages: [...messages], gap: partial ? "partial_history" as const : null };
      }));
      const resultAccess = turns.some(turn => turn.gap === "partial_history") ? "partial_history"
        : turns.some(turn => turn.messages.some(m => m.role === "assistant" && m.text.trim())) ? "available" : "unavailable";
      return { ...round, resultAccess, view: query.view, inputs: inputs.map(({ id, prompt }) => ({ inputId: id, prompt })), turns };
    }

    const { offset = 0, limit = 10 } = query;
    if (historyOptions && history.authorizedInputIdsThrough) {
      const allowed = history.authorizedInputIdsThrough(threadId, historyOptions);
      if (!allowed) throw new RuntimeError("Thread:NotFound");
      const page = await threadRead.snapshot(threadId, true);
      if (!page) throw new RuntimeError("Thread:NotFound");
      const authorizedRuns = page.runs.filter(run => allowed.allowedInputIds.has(run.inputId));
      const slice = authorizedRuns.slice(offset, offset + limit);
      const next = offset + slice.length;
      return {
        threadId,
        nextOffset: next < authorizedRuns.length ? next : null,
        runs: slice.map(run => {
          const messages = (page.inputs ?? []).filter(i => i.id === run.inputId && allowed.allowedInputIds.has(i.id))
            .map(i => ({ role: "user" as const, text: i.prompt }));
          const replies = page.attempts.filter(a => a.runId === run.id).flatMap(a => {
            if (a.native.kind === "unobserved") return [];
            const turn = a.native.turnId;
            const hist = page.history?.find(h => h.binding.instanceId === a.instanceId &&
              h.binding.providerThreadId === a.providerThreadId);
            return hist?.status === "available" ? hist.value.messages
              .filter(m => (m.attemptId ? m.attemptId === a.id : m.providerTurnId === turn) && m.role === "assistant")
              .map(m => ({ role: m.role, text: m.text })) : [];
          });
          return {
            runId: run.id,
            status: run.status,
            messages: [...messages, ...replies],
            activities: page.timelineByRun?.[run.id] ?? [],
          };
        }),
      };
    }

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
          const hist = page.history?.find(h => h.binding.instanceId === a.instanceId &&
            h.binding.providerThreadId === a.providerThreadId);
          return hist?.status === "available" ? hist.value.messages
            .filter(m => (m.attemptId ? m.attemptId === a.id : m.providerTurnId === turn) && m.role === "assistant")
            .map(m => ({ role: m.role, text: m.text })) : [];
        });
        return { runId: run.id, status: run.status, messages: [...messages, ...replies],
          activities: page.timelineByRun?.[run.id] ?? [] };
      }) };
  };
}
