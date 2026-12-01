import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { runTimelineEntrySchema, pendingRequestSchema, sessionNoticeSchema, threadReasoningSchema, threadToolCallSchema } from "./thread-read.ts";

export const THREAD_LIVE_PHASES = ["preparing", "thinking", "tool", "responding", "waiting_request"] as const;
const phase = z.enum(THREAD_LIVE_PHASES);
export type ThreadLivePhase = z.infer<typeof phase>;
const startedAt = z.iso.datetime({ offset: true });
const ids = { threadId: z.string(), runId: z.string(), attemptId: z.string() };
const pendingRequests = z.array(pendingRequestSchema);
export const threadLiveMessageSchema = z.object({
  messageId: z.string(), providerTurnId: z.string(), role: z.literal("assistant"), text: z.string(),
});
export const threadLiveSnapshotSchema = z.object({
  ...ids, providerId: z.string(), startedAt, phase,
  timelineOrder: z.array(runTimelineEntrySchema).exactOptional(),
  reasonings: z.array(threadReasoningSchema).exactOptional(),
  notices: z.array(sessionNoticeSchema).exactOptional(),
  toolCalls: z.array(threadToolCallSchema),
  streamingMessages: z.array(threadLiveMessageSchema),
  pendingRequests,
});
export const threadLiveStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("live.snapshot"), snapshot: threadLiveSnapshotSchema.nullable() }),
  z.object({ type: z.literal("live.phase"), ...ids, phase, startedAt }),
  z.object({ type: z.literal("live.message"), ...ids, message: threadLiveMessageSchema }),
  z.object({ type: z.literal("live.tool_call"), ...ids, toolCall: threadToolCallSchema }),
  z.object({ type: z.literal("live.reasoning"), ...ids, reasoning: threadReasoningSchema }),
  z.object({ type: z.literal("live.notice"), threadId: ids.threadId, notice: sessionNoticeSchema }),
  z.object({ type: z.literal("live.request"), threadId: ids.threadId, pendingRequests }),
  z.object({ type: z.literal("live.terminal"), ...ids }),
  z.object({ type: z.literal("live.heartbeat"), at: startedAt }),
]);
export type ThreadLiveSnapshot = DeepReadonly<z.infer<typeof threadLiveSnapshotSchema>>;
export type ThreadLiveStreamEvent = DeepReadonly<z.infer<typeof threadLiveStreamEventSchema>>;
