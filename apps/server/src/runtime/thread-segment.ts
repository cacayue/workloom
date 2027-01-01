import { CITATION_VERSION, projectCitationFragments, type HistoryRound, type ThreadSegment, type ThreadSegmentQuery } from "@workloom/contracts";
import { answerCitationSource } from "../shared/citation-source.ts";
import type { ThreadHistory, ThreadHistoryReadOptions } from "../shared/ports/thread-history.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { ConversationStore } from "../shared/ports/conversation.ts";
import { hasMissingTurnMessage, missingRecordedMessages } from "./record-history.ts";
import type { createThreadRead } from "./thread-read.ts";

export interface SegmentReadOptions extends ThreadHistoryReadOptions {
  /** Strip source thread's private child delegation metadata on cross-thread peer reads. */
  readonly stripPeerPrivateMetadata?: boolean;
}

function projectRound<T extends Pick<HistoryRound, "tasks" | "first" | "supplements">>(
  round: T, stripPeerPrivateMetadata: boolean, includeCitations: boolean,
): T {
  if (!stripPeerPrivateMetadata && includeCitations) return round;
  function projectEntry(entry: HistoryRound["first"]): HistoryRound["first"] {
    const { executionMentions, promptFragments, ...rest } = entry;
    const mentions = stripPeerPrivateMetadata
      ? executionMentions?.filter(mention => mention.kind !== "child_thread") : executionMentions;
    const projected = promptFragments && (includeCitations ? promptFragments : projectCitationFragments(promptFragments));
    const fragments = stripPeerPrivateMetadata ? projected?.filter(fragment => fragment.kind !== "child_thread") : projected;
    return {
      ...rest,
      ...(mentions?.length && { executionMentions: mentions }),
      ...(fragments?.length && { promptFragments: fragments }),
    };
  }
  return {
    ...round,
    ...(stripPeerPrivateMetadata && { tasks: [] }),
    first: projectEntry(round.first),
    supplements: round.supplements.map(projectEntry),
  };
}

export function createSegmentReader(history: ThreadHistory, threadRead: ReturnType<typeof createThreadRead>, records: ConversationStore) {
  return async (query: ThreadSegmentQuery, options?: SegmentReadOptions): Promise<ThreadSegment> => {
    const { threadId } = query;
    const stripPeerPrivateMetadata = options?.stripPeerPrivateMetadata === true;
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
      const rounds = stripPeerPrivateMetadata ? page.rounds.map(round => projectRound(round, true, false)) : page.rounds;
      return { threadId, view: query.view, rounds, nextBeforeInputId: page.nextBeforeInputId };
    }
    if (query.view === "input") {
      const detail = history.expand(threadId, query.inputId, historyOptions);
      if (!detail) throw new RuntimeError("Thread:NotFound");
      const { inputs, cwd: _, assistantMessageIds, ...rawRound } = detail;
      const includeCitations = !stripPeerPrivateMetadata && query.citationVersion === CITATION_VERSION;
      const round = projectRound(rawRound, stripPeerPrivateMetadata, includeCitations);
      const delivered = new Set([round.first, ...round.supplements].filter(i => i.delivery === "delivered").map(i => i.inputId));
      let bodies: ReturnType<ConversationStore["read"]> | null;
      try {
        bodies = records.read(threadId, round.attempts.map(a => a.id), options?.maxEventRowId);
      } catch {
        bodies = null;
      }
      const missing = bodies !== null && options?.maxEventRowId === undefined
        ? missingRecordedMessages(assistantMessageIds, bodies) : [];
      const turns = round.attempts.map(({ id: attemptId, native }) => {
        if (native.kind === "unobserved") return { attemptId, messages: [], gap: "turn_unidentified" as const };
        const turnBodies = bodies?.filter(m => m.attemptId === attemptId && m.turn === native.turnId) ?? [];
        const replies = turnBodies.filter(m => m.integrity !== "conflict");
        const messages = [
          ...inputs.filter(i => delivered.has(i.id)).map(i => ({ at: i.updatedAt, message: {
            role: "user" as const, messageId: i.id, providerTurnId: native.turnId, attemptId, text: i.prompt,
            ...(includeCitations && i.citationSource && { citationSource: i.citationSource }),
          } })),
          ...replies.map(m => {
            const citationSource = includeCitations && round.run && answerCitationSource(m, {
              inputId: round.first.inputId, status: round.run.status,
            }, native.kind === "terminal");
            return { at: m.startedAt, message: {
              role: "assistant" as const, messageId: m.id, providerTurnId: m.turn, attemptId, text: m.body,
              complete: m.integrity === "confirmed", stage: m.kind, revision: m.version,
              ...(citationSource && { citationSource }),
            } };
          }),
        ].sort((a, b) => a.at.localeCompare(b.at)).map(entry => entry.message);
        const turnMissing = hasMissingTurnMessage(missing, attemptId, native.turnId);
        const gap = bodies === null ? "history_unavailable" as const
          : turnMissing && !turnBodies.length ? "turn_missing" as const
          : turnMissing || turnBodies.some(m => m.integrity !== "confirmed") ? "partial_history" as const : null;
        return { attemptId, messages, gap };
      });
      const resultAccess = bodies === null ? "unavailable"
        : missing.length || turns.some(turn => turn.gap === "partial_history") ? "partial_history" : round.resultAccess;
      return { ...round, resultAccess, view: query.view, inputs: inputs.map(({ id, prompt, citationSource }) => ({ inputId: id, prompt,
        ...(includeCitations && citationSource && { citationSource }),
      })), turns };
    }

    const { offset = 0, limit = 10 } = query;
    if (historyOptions && history.authorizedInputIdsThrough) {
      const allowed = history.authorizedInputIdsThrough(threadId, historyOptions);
      if (!allowed) throw new RuntimeError("Thread:NotFound");
      const page = await threadRead.snapshot(threadId);
      if (!page || records.blocked(threadId)) throw new RuntimeError("Thread:NotFound");
      const authorizedRuns = page.runs.filter(run => allowed.allowedInputIds.has(run.inputId));
      const slice = authorizedRuns.slice(offset, offset + limit);
      const next = offset + slice.length;
      return {
        threadId,
        nextOffset: next < authorizedRuns.length ? next : null,
        runs: slice.map(run => {
          const messages = (page.inputs ?? []).filter(i => i.id === run.inputId && allowed.allowedInputIds.has(i.id))
            .map(i => ({ role: "user" as const, text: i.prompt }));
          const ids = page.attempts.filter(a => a.runId === run.id).map(a => a.id);
          const replies = records.read(threadId, ids, historyOptions.maxEventRowId)
            .filter(m => m.integrity === "confirmed").map(m => ({ role: "assistant" as const, text: m.body }));
          return {
            runId: run.id,
            status: run.status,
            messages: [...messages, ...replies],
            activities: historyOptions.maxEventRowId === undefined ? page.timelineByRun?.[run.id] ?? [] : [],
          };
        }),
      };
    }

    const page = await threadRead.snapshot(threadId, true, undefined, { offset, limit });
    if (!page || records.blocked(threadId)) throw new RuntimeError("Thread:NotFound");
    const next = offset + page.runs.length;
    return { threadId, nextOffset: next < (page.totalRuns ?? 0) ? next : null,
      runs: page.runs.map(run => {
        const messages = (page.inputs ?? []).filter(i => i.id === run.inputId)
          .map(i => ({ role: "user" as const, text: i.prompt }));
        const replies = page.attempts.filter(a => a.runId === run.id).flatMap(a => {
          if (a.native.kind === "unobserved") return [];
          const hist = page.history?.find(h => h.binding.instanceId === a.instanceId &&
            h.binding.providerThreadId === a.providerThreadId);
          if (hist?.status === "unavailable") throw new Error("Local history unavailable");
          return hist?.status === "available" ? hist.value.messages
            .filter(m => m.attemptId === a.id && m.role === "assistant" && m.complete === true)
            .map(m => ({ role: m.role, text: m.text })) : [];
        });
        return { runId: run.id, status: run.status, messages: [...messages, ...replies],
          activities: page.timelineByRun?.[run.id] ?? [] };
      }) };
  };
}
