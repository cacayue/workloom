import { deriveRawThreadTitle, deriveThreadTitle, parseThreadPaste, serializePromptFragments, threadMarkdown, type PromptFragment } from "@workloom/contracts";
import { and, eq, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import { appendThreadEvent } from "./thread-events.ts";
import type { WriteTxDb } from "../sqlite.ts";
import { boardRevisions, conversationMessages, delegations, threadEvents, threadInputs, threads } from "./schema.ts";

// Unattributed user/Git content is not a copy. Follow explicit source references, never run a global text search.
const removed = "[来源已删除]";

export function removeDerivedRecords(tx: WriteTxDb, ids: string[]) {
  const deleted = new Set(ids);
  const changed = new Set<string>();
  const inputs = tx.select().from(threadInputs).where(and(notInArray(threadInputs.threadId, ids),
    or(isNotNull(threadInputs.referencesJson), isNotNull(threadInputs.executionMentionsJson)))).all();
  for (const input of inputs) {
    // A queued reference must still dispatch its explicit source_unavailable gap.
    const affected = input.referencesJson?.some(ref => deleted.has(ref.threadId));
    const mentions = input.executionMentionsJson?.filter(item => item.kind !== "child_thread" || !deleted.has(item.childThreadId));
    if (!affected && mentions?.length === input.executionMentionsJson?.length) continue;
    const fragments = input.promptFragmentsJson?.map((part): PromptFragment =>
      part.kind === "thread" && deleted.has(part.threadId) ? { ...part, label: removed }
        : part.kind === "child_thread" && deleted.has(part.childThreadId) ? { kind: "text", text: removed } : part);
    const prompt = fragments?.length ? serializePromptFragments(fragments)
      : parseThreadPaste(undefined, input.prompt).map(part => part.kind === "text" ? part.text
        : deleted.has(part.threadId) ? removed : threadMarkdown(part)).join("");
    if (prompt === input.prompt && mentions?.length === input.executionMentionsJson?.length) continue;
    changed.add(input.threadId);
    // Older excerpts include the Markdown link or unrefined leading tokens. Scrub any exact derivative.
    const title = deriveThreadTitle(prompt, fragments);
    const oldTitles = Array.from(new Set([
      deriveThreadTitle(input.prompt),
      deriveRawThreadTitle(input.prompt, input.promptFragmentsJson ?? undefined),
      deriveThreadTitle(input.prompt, input.promptFragmentsJson ?? undefined),
    ])).filter(old => old !== title);
    if (oldTitles.length) {
      tx.update(threads).set({ title }).where(and(eq(threads.id, input.threadId), inArray(threads.title, oldTitles))).run();
      tx.update(threadEvents).set({ payloadJson: sql`json_set(${threadEvents.payloadJson}, '$.thread.title', ${title})` })
        .where(and(eq(threadEvents.threadId, input.threadId), eq(threadEvents.eventType, "threadUpdated"),
          inArray(sql`json_extract(${threadEvents.payloadJson}, '$.thread.title')`, oldTitles))).run();
    }
    tx.update(threadInputs).set({ prompt,
      promptFragmentsJson: fragments ?? null, executionMentionsJson: mentions?.length ? mentions : null })
      .where(eq(threadInputs.id, input.id)).run();
  }

  // A board revision stores both the projected block and its original write for idempotent replay.
  const revisions = tx.select().from(boardRevisions).where(and(notInArray(boardRevisions.rootId, ids),
    sql`EXISTS (SELECT 1 FROM json_each(${boardRevisions.block}, '$.sources') AS source
      WHERE json_extract(source.value, '$.threadId') IN (SELECT value FROM json_each(${JSON.stringify(ids)})))`)).all();
  for (const { rootId, cursor, block, request } of revisions) {
    const affected = block.sources.filter(ref => deleted.has(ref.threadId));
    const quotes = tx.select({ text: threadInputs.prompt }).from(threadInputs)
      .where(inArray(threadInputs.id, affected.map(ref => ref.inputId))).all();
    const replies = tx.select({ text: conversationMessages.body }).from(conversationMessages)
      .where(inArray(conversationMessages.threadId, affected.map(ref => ref.threadId))).all();
    const excerpts = [...new Set([...quotes, ...replies].flatMap(({ text }) =>
      [text, ...text.split("\n").map(line => line.trim())]).filter(Boolean))].sort((a, b) => b.length - a.length);
    const redact = (text: string) => {
      if (excerpts.includes(text)) return removed;
      return text.split("\n").map(line => {
        const quote = /^\s*>+\s*(.+)$/.exec(line)?.[1]?.trim();
        if (quote && excerpts.some(source => source.includes(quote))) return removed;
        if (excerpts.includes(line.trim())) return removed;
        return excerpts.reduce((value, body) => {
          // Do not replace unrelated words or single characters of independently authored prose.
          if (body.length < 2) return value;
          return value.replaceAll(body, (match, index) =>
            /[\p{Letter}\p{Number}]/u.test(value[index - 1] ?? "") ||
            /[\p{Letter}\p{Number}]/u.test(value[index + match.length] ?? "") ? match : removed);
        }, line);
      }).join("\n");
    };
    const sources = block.sources.filter(ref => !deleted.has(ref.threadId));
    const markdown = redact(block.markdown);
    const title = redact(block.title);
    tx.update(boardRevisions).set({
      block: { ...block, sources, markdown, title },
      request: { ...request, title, markdown, ...(request.sources && { sources: request.sources.filter(ref => !deleted.has(ref.threadId)) }) },
    }).where(and(eq(boardRevisions.rootId, rootId), eq(boardRevisions.cursor, cursor))).run();
  }
  tx.update(delegations).set({ resultBody: null, resultRefJson: null })
    .where(or(inArray(delegations.childThreadId, ids), inArray(delegations.parentThreadId, ids))).run();

  // Replays may carry an old member summary. Preserve the cursor, but retain only invalidation.
  tx.update(threadEvents).set({ eventType: "historyChanged", payloadJson: JSON.stringify({ kind: "historyChanged" }) })
    .where(and(eq(threadEvents.eventType, "delegationUpdated"),
      inArray(sql`json_extract(${threadEvents.payloadJson}, '$.delegation.childThreadId')`, ids))).run();
  // A branch remains an independent thread. Invalidate the historical link, including its copied title.
  const origins = tx.select().from(threadEvents).where(and(notInArray(threadEvents.threadId, ids),
    eq(threadEvents.eventType, "systemMarkerRecorded"),
    eq(sql`json_extract(${threadEvents.payloadJson}, '$.marker.markerKind')`, "branchOrigin"),
    inArray(sql`json_extract(${threadEvents.payloadJson}, '$.marker.threadId')`, ids))).all();
  for (const event of origins) {
    const { marker } = JSON.parse(event.payloadJson);
    if (marker.title === removed) continue;
    changed.add(event.threadId);
    tx.update(threadEvents).set({ payloadJson: sql`json_set(${threadEvents.payloadJson}, '$.thread.title', ${removed})` })
      .where(and(eq(threadEvents.threadId, event.threadId), eq(threadEvents.eventType, "threadUpdated"),
        eq(sql`json_extract(${threadEvents.payloadJson}, '$.thread.title')`, marker.title))).run();
    tx.update(threads).set({ title: removed }).where(and(eq(threads.id, event.threadId), eq(threads.title, marker.title))).run();
    tx.update(threadEvents).set({ payloadJson: sql`json_set(${threadEvents.payloadJson}, '$.marker.title', ${removed})` })
      .where(and(eq(threadEvents.threadId, event.threadId), eq(threadEvents.seq, event.seq))).run();
  }
  for (const id of changed) appendThreadEvent(tx, id, { kind: "historyChanged" }, new Date().toISOString());
}
