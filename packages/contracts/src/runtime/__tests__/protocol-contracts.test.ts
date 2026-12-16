import { expect, it } from "vitest";
import { deriveThreadTitle } from "../thread.ts";
import { launchRecovery, matchesLaunchReceipt } from "../thread-promotion.ts";
import type { LaunchThreadResult } from "../thread-contract.ts";
import { threadChangesPageSchema } from "../thread-read.ts";
import { queueActionSchema, resumeResultSchema } from "../thread-contract.ts";
import { sendCommandBodySchema } from "../send-command.ts";
import { serializePromptFragments } from "../prompt-fragments.ts";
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
  for (const position of [-1, 0.5]) expect(queueActionSchema.safeParse({ kind: "reorder", position }).success).toBe(false);
  for (const kind of ["cancel", "promote_to_steer"]) expect(queueActionSchema.parse({ kind })).toEqual({ kind });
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
