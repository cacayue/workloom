import {
  CITATION_VERSION, captureCitationAnchor, resolveCitationAnchor,
  type CitationFragment, type CitationSource, type PromptFragment,
} from "@workloom/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import { answerCitationSource, userCitationSource } from "../../shared/citation-source.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { WriteTxDb } from "../sqlite.ts";
import { attempts, conversationMessages, runs, threadInputs } from "./schema.ts";
import { visibleInput } from "./visible-input.ts";

export function citationsOf(fragments: readonly PromptFragment[] | null | undefined): readonly CitationFragment[] {
  return fragments?.filter(fragment => fragment.kind === "citation") ?? [];
}

function citationBody(db: WriteTxDb, source: CitationSource) {
  if (source.kind === "user") {
    const input = db.select().from(threadInputs).where(and(
      eq(threadInputs.threadId, source.threadId), eq(threadInputs.id, source.inputId), visibleInput,
    )).get();
    return input && { current: userCitationSource(input), body: input.prompt };
  }
  const owner = db.select({ row: conversationMessages, inputId: runs.inputId, status: runs.status, outcome: attempts.nativeOutcome })
    .from(conversationMessages)
    .innerJoin(attempts, and(eq(conversationMessages.attemptId, attempts.id), eq(conversationMessages.turn, attempts.providerTurnId)))
    .innerJoin(runs, eq(attempts.runId, runs.id))
    .where(and(eq(conversationMessages.threadId, source.threadId), eq(conversationMessages.id, source.messageId),
      eq(runs.threadId, source.threadId), eq(runs.inputId, source.inputId), isNull(runs.rewoundAt))).get();
  return owner && { current: answerCitationSource(owner.row, owner, owner.outcome !== null), body: owner.row.body };
}

// New anchors must resolve inside this thread's recorded, visible messages. Previously
// admitted snapshots remain usable after a source is removed, including on retry.
export function checkCitations(db: WriteTxDb, threadId: string, citations: readonly CitationFragment[], previous?: readonly CitationFragment[]) {
  const admitted = new Map(previous?.map(({ note: _note, ...fragment }) => [fragment.id, fragment]));
  for (const { note: _note, ...fragment } of citations) {
    const { source, anchor, excerpt } = fragment;
    if (source.threadId !== threadId) throw new RuntimeError("Runtime:CitationInvalid");
    if (isDeepStrictEqual(fragment, admitted.get(fragment.id))) continue;
    const record = citationBody(db, source);
    if (!record?.current) throw new RuntimeError("Runtime:CitationInvalid");
    const { current, body } = record;
    const sameVersion = current.representationVersion === source.representationVersion &&
      (source.kind === "user" || (current.kind === "assistant" && current.revision === source.revision));
    if (source.kind === "assistant" && current.kind === "assistant" &&
        (source.identity !== current.identity || source.revision > current.revision))
      throw new RuntimeError("Runtime:CitationInvalid");
    const valid = sameVersion
      ? body.slice(anchor.start, anchor.end) === excerpt &&
        isDeepStrictEqual(captureCitationAnchor(body, anchor.start, anchor.end), anchor)
      : source.representationVersion <= CITATION_VERSION && resolveCitationAnchor(fragment, current, body).kind === "located";
    if (!valid) throw new RuntimeError("Runtime:CitationInvalid");
  }
}
