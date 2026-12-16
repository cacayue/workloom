import { boardSourceQuerySchema, boardReadSchema, boardWriteSchema } from "../working-board.ts";
import { expect, it } from "vitest";
import { deriveThreadTitle } from "../thread.ts";
import { launchRecovery, matchesLaunchReceipt } from "../thread-promotion.ts";
import type { LaunchThreadResult } from "../thread-contract.ts";
import { threadChangesPageSchema } from "../thread-read.ts";
import { queueActionSchema, resumeResultSchema } from "../thread-contract.ts";
import { sendCommandBodySchema } from "../send-command.ts";
import {
  findMentionTokenMatches,
  reconcilePromptFragmentsForPartialEdit,
  serializePromptFragments,
} from "../prompt-fragments.ts";
import { threadMarkdown } from "../thread-reference.ts";
import { normalizeDeliveryMode } from "../send-eligibility.ts";
import { attachmentRefSchema, MAX_IMAGE_BYTES } from "../thread-input.ts";

it.each(["\u2028", "\u2029", "\r"])("uses the first nonblank line with separator %j", separator => {
  expect(deriveThreadTitle(separator + " one" + separator + "two")).toBe("one");
});
it("counts Unicode code points rather than UTF-16 units", () => {
  expect(deriveThreadTitle("😀".repeat(81))).toBe("😀".repeat(80));
});
it("collapses internal whitespace", () => {
  expect(deriveThreadTitle("  one\t  two ")).toBe("one two");
});
it("trims whitespace left by truncation", () => {
  expect(deriveThreadTitle("a".repeat(79) + " b")).toBe("a".repeat(79));
});
it("uses the protocol title for a blank prompt", () => {
  expect(deriveThreadTitle(" \r\n\u2028\t")).toBe("新对话");
});

const pending = { threadId: "reserved", commandId: "command" };
const at = "2026-11-30T08:00:00Z";
const accepted = {
  kind: "accepted", receipt: { ...pending, scope: "local", inputId: "input", runId: "run", acceptedAt: at },
  thread: { id: pending.threadId, projectId: null, worktreeId: null, title: "Title", queueState: "active", queuePauseReason: null, settledAt: null,
    createdAt: at, updatedAt: at, latestProvider: null, activeRun: null },
} satisfies LaunchThreadResult;

it("accepts the receipt for this command and reserved thread", () => {
  expect(matchesLaunchReceipt(pending, accepted)).toBe(true);
});
it.each(["scope", "commandId", "threadId"] as const)("rejects a mismatched receipt %s", key => {
  expect(matchesLaunchReceipt(pending, { ...accepted, receipt: { ...accepted.receipt, [key]: "other" } })).toBe(false);
});
it("rejects a receipt returned with another thread", () => {
  expect(matchesLaunchReceipt(pending, { ...accepted, thread: { ...accepted.thread, id: "other" } })).toBe(false);
});
it("replaces the reservation on either form of collision", () => {
  expect(launchRecovery({ kind: "commandConflict" })).toBe("replaceReservation");
  expect(launchRecovery({ kind: "error", code: "Thread:AlreadyExists" })).toBe("replaceReservation");
});
it("retains the reservation for a correctable rejection", () => {
  expect(launchRecovery({ kind: "error", code: "Runtime:ModelUnavailable" })).toBe("edit");
});
it.each(["Server:InternalError", undefined])("replays an unconfirmed launch for %s", code => {
  expect(launchRecovery({ kind: "error", code })).toBe("retryOriginal");
});

it("accepts editable input fields and only nonnegative integral queue positions", () => {
  const edit = { kind: "edit", prompt: "next", attachments: [{ id: "file", kind: "file", source: "pasted-text", name: "paste.txt", mimeType: "text/plain", sizeBytes: 8, sha256: "0".repeat(64) }], policy: { runtimeMode: "read-only" } };
  expect(queueActionSchema.parse(edit)).toEqual(edit);
  const fragments = [
    { kind: "text", text: "普通文本 @Amber；真正点名 " },
    { kind: "preset", presetId: "preset-1", label: "Amber" },
  ] as const;
  const sendWithFragments = {
    commandId: "cmd-frag",
    prompt: serializePromptFragments(fragments),
    promptFragments: fragments,
    executionMentions: [{ kind: "preset", presetId: "preset-1" }],
  };
  expect(sendCommandBodySchema.safeParse(sendWithFragments).success).toBe(true);
  expect(sendCommandBodySchema.safeParse({ ...sendWithFragments, prompt: "wrong text" }).success).toBe(false);
  expect(sendCommandBodySchema.safeParse({ ...sendWithFragments, executionMentions: [] }).success).toBe(false);
  expect(queueActionSchema.safeParse({
    kind: "edit",
    prompt: sendWithFragments.prompt,
    promptFragments: fragments,
    executionMentions: [{ kind: "preset", presetId: "preset-1" }],
    references: [],
  }).success).toBe(true);
  expect(queueActionSchema.safeParse({
    kind: "edit",
    prompt: "plain text only",
    promptFragments: [],
    executionMentions: [],
    references: [],
  }).success).toBe(true);
  expect(queueActionSchema.safeParse({ kind: "edit", promptFragments: fragments }).success).toBe(false);
  expect(queueActionSchema.safeParse({ kind: "edit", executionMentions: [{ kind: "preset", presetId: "preset-2" }] }).success).toBe(true);
  expect(queueActionSchema.safeParse({ kind: "edit", promptFragments: [], executionMentions: [{ kind: "preset", presetId: "preset-2" }] }).success).toBe(false);
  for (const position of [-1, 0.5]) expect(queueActionSchema.safeParse({ kind: "reorder", position }).success).toBe(false);
  for (const kind of ["cancel", "promote_to_steer"]) expect(queueActionSchema.parse({ kind })).toEqual({ kind });
});

it("reconciles partial queue edits consistently and rejects ambiguous mappings", () => {
  const boundarySample = "请看 @AmberReview 和 user@Amber 与请看@Amber！";
  expect(findMentionTokenMatches(boundarySample, "@Amber")).toEqual([boundarySample.lastIndexOf("@Amber")]);

  const baseFragments = [
    { kind: "text" as const, text: "普通 @Amber；真正 " },
    { kind: "preset" as const, presetId: "preset-a", label: "Amber" },
  ];
  const basePrompt = "普通 @Amber；真正 @Amber";
  const mentionA = [{ kind: "preset" as const, presetId: "preset-a", label: "Amber" }];
  const mentionB = [{ kind: "preset" as const, presetId: "preset-b", label: "Amber" }];

  // 1. Same-name ID swap retains the second chip slot and leaves plain-text @Amber untouched.
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: basePrompt,
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: baseFragments,
    nextPrompt: basePrompt,
    nextReferences: [],
    nextMentions: mentionB,
  })).toEqual({
    kind: "update",
    fragments: [
      { kind: "text", text: "普通 @Amber；真正 " },
      { kind: "preset", presetId: "preset-b", label: "Amber" },
    ],
  });

  // 2. Different-name replacement or adding a second same-name mention without promptFragments must conflict.
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: basePrompt,
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: baseFragments,
    nextPrompt: basePrompt,
    nextReferences: [],
    nextMentions: [{ kind: "preset", presetId: "preset-c", label: "Bob" }],
  }).kind).toBe("conflict");
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: basePrompt,
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: baseFragments,
    nextPrompt: basePrompt,
    nextReferences: [],
    nextMentions: [...mentionA, ...mentionB],
  }).kind).toBe("conflict");

  // 3. Clearing executionMentions keeps file/thread chips intact while demoting the cleared mention to text.
  const refMd = threadMarkdown({ threadId: "t-ref", title: "Ref" });
  const mixedFragments = [
    { kind: "text" as const, text: "看 " },
    { kind: "file" as const, path: "src/demo.ts", label: "demo.ts" },
    { kind: "text" as const, text: " 和 " },
    { kind: "thread" as const, threadId: "t-ref", label: "Ref" },
    { kind: "text" as const, text: " 并 " },
    { kind: "preset" as const, presetId: "preset-a", label: "Amber" },
  ];
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: serializePromptFragments(mixedFragments),
    oldReferences: [{ kind: "thread", threadId: "t-ref" }],
    oldMentions: mentionA,
    oldFragments: mixedFragments,
    nextPrompt: serializePromptFragments(mixedFragments),
    nextReferences: [{ kind: "thread", threadId: "t-ref" }],
    nextMentions: [],
  })).toEqual({
    kind: "update",
    fragments: [
      { kind: "text", text: "看 " },
      { kind: "file", path: "src/demo.ts", label: "demo.ts" },
      { kind: "text", text: " 和 " },
      { kind: "thread", threadId: "t-ref", label: "Ref" },
      { kind: "text", text: " 并 @Amber" },
    ],
  });
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: `看 ${refMd}`,
    oldReferences: [{ kind: "thread", threadId: "t-ref" }],
    oldMentions: [],
    oldFragments: [{ kind: "text", text: "看 " }, { kind: "thread", threadId: "t-ref", label: "Ref" }],
    nextPrompt: `看 ${refMd}`,
    nextReferences: [],
    nextMentions: [],
  })).toEqual({ kind: "update", fragments: [] });

  // 4. Legacy records (no oldFragments): metadata-only keeps undefined; ambiguous same-name swap conflicts; unambiguous upgrades.
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: basePrompt,
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: undefined,
    nextPrompt: basePrompt,
    nextReferences: [],
    nextMentions: mentionA,
  })).toEqual({ kind: "keep", fragments: undefined });
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: basePrompt,
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: undefined,
    nextPrompt: basePrompt,
    nextReferences: [],
    nextMentions: mentionB,
  }).kind).toBe("conflict");
  expect(reconcilePromptFragmentsForPartialEdit({
    oldPrompt: "请看 @Amber",
    oldReferences: [],
    oldMentions: mentionA,
    oldFragments: undefined,
    nextPrompt: "请看 @Amber",
    nextReferences: [],
    nextMentions: mentionB,
  })).toEqual({
    kind: "update",
    fragments: [
      { kind: "text", text: "请看 " },
      { kind: "preset", presetId: "preset-b", label: "Amber" },
    ],
  });
});

it("distinguishes released input, new continuation, refusal, and command conflict", () => {
  for (const kind of ["manual_resume", "resumed_queue"]) {
    expect(resumeResultSchema.safeParse({ kind, inputId: "i" }).success).toBe(true);
    expect(resumeResultSchema.safeParse({ kind }).success).toBe(false);
  }
  expect(resumeResultSchema.safeParse({ kind: "blocked", reason: "busy" }).success).toBe(true);
  expect(resumeResultSchema.safeParse({ kind: "commandConflict" }).success).toBe(true);
  expect(resumeResultSchema.safeParse({ kind: "blocked", reason: "command_conflict" }).success).toBe(false);
});

it("exposes only causal metadata for timeline anchors", () => {
  const at = "2026-12-02T00:00:00Z";
  const item = { seq: 1, kind: "tool_call", refId: "tool", startedAt: at };
  const change = { kind: "timelineItemRecorded", runId: "run", item };
  const event = { threadId: "thread", seq: 5, at, change };
  expect(threadChangesPageSchema.parse({ resyncRequired: false, nextAfterSeq: 5,
    events: [{ ...event, change: { ...change, item: { ...item, output: "private" } } }] }))
    .toEqual({ resyncRequired: false, nextAfterSeq: 5, events: [event] });
});

it("normalizes only an omitted delivery mode", () => {
  expect(normalizeDeliveryMode()).toBe(normalizeDeliveryMode("auto"));
  for (const mode of ["auto", "queue", "steer"] as const) expect(normalizeDeliveryMode(mode)).toBe(mode);
});

it("requires a MIME type and enforces the image-specific size bound", () => {
  const image = { id: "i", kind: "image", name: "preview.png", mimeType: "image/png", sizeBytes: MAX_IMAGE_BYTES, sha256: "a".repeat(64) };
  expect(attachmentRefSchema.safeParse(image).success).toBe(true);
  expect(attachmentRefSchema.safeParse({ ...image, mimeType: "" }).success).toBe(false);
  expect(attachmentRefSchema.safeParse({ ...image, sizeBytes: MAX_IMAGE_BYTES + 1 }).success).toBe(false);
});

it("allows only scoped Board queries, complete CAS keys and attributed decisions", () => {
  const citation = { blockId: "one", threadId: "main", inputId: "i", acceptedSeq: 3 };
  expect(boardSourceQuerySchema.parse(citation)).toEqual(citation);
  for (const invalid of [{ acceptedSeq: 0 }, { blockId: "" }, { inputId: undefined }, { viewer: "other" }])
    expect(boardSourceQuerySchema.safeParse({ ...citation, ...invalid }).success).toBe(false);
  for (const query of [{}, { blockId: "one" }, { after: 0 }]) expect(boardReadSchema.parse(query)).toEqual(query);
  for (const query of [{ after: -1 }, { blockId: "one", after: 3 }, { rootId: "other" }])
    expect(boardReadSchema.safeParse(query).success).toBe(false);
  const create = { requestKey: "a", title: "Plan", markdown: "A", kind: "proposal" };
  expect(boardWriteSchema.parse(create)).toEqual(create);
  const update = { ...create, blockId: "one", baseRevision: 2, visibility: "members", memberThreadIds: ["child"] };
  expect(boardWriteSchema.parse(update)).toEqual(update);
  for (const invalid of [{ blockId: "one" }, { baseRevision: 1 }, { blockId: "one", baseRevision: 0 },
    { authorThreadId: "parent" }, { visibility: "members" }, { memberThreadIds: ["other"] }, { kind: "decision" },
    { sources: [{ threadId: "one", inputId: "i", acceptedSeq: 4 }] }, { markdown: " " }])
    expect(boardWriteSchema.safeParse({ ...create, ...invalid }).success).toBe(false);
});

it("preserves ordered Crew expectations only on Crew refs, separate from display fragments", () => {
  const crew = { kind: "crew", crewId: "team" };
  const body = {
    commandId: "retry", prompt: "@Team @Team",
    promptFragments: [{ kind: "text", text: "@Team " }, { ...crew, label: "Team" }],
    executionMentions: [{ ...crew, expectedPresetIds: ["b", "a"] }],
  };
  expect(sendCommandBodySchema.parse(body)).toEqual(body);
  expect(sendCommandBodySchema.parse({ ...body, executionMentions: [crew] }).executionMentions).toEqual([crew]);
  expect(sendCommandBodySchema.safeParse({ ...body, executionMentions: [{ ...crew, expectedPresetIds: [" "] }] }).success).toBe(false);
  expect(sendCommandBodySchema.safeParse({ commandId: "new", prompt: "@A",
    executionMentions: [{ kind: "preset", presetId: "a", expectedPresetIds: ["b"] }] }).success).toBe(false);
});
