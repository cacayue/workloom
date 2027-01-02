import type { ThreadSnapshotWithHistory } from "./thread-read.ts";
import { pendingRequestSchema } from "./runtime-request.ts";
import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { livePlanSchema, type LivePlan, streamChangeEntrySchema, threadSummarySchema, runTimelineEntrySchema, sessionNoticeSchema, threadReasoningSchema, threadToolCallSchema } from "./thread-read.ts";
export { livePlanSchema, type LivePlan };

export const THREAD_INDEX_STREAM_PATH = "/api/threads/stream";
export const THREAD_STREAM_PATH = "/api/threads/:threadId/stream";

const THREAD_LIVE_PHASES = ["preparing", "thinking", "tool", "responding", "waiting_request"] as const;
const phase = z.enum(THREAD_LIVE_PHASES);
export type ThreadLivePhase = z.infer<typeof phase>;
const startedAt = z.iso.datetime({ offset: true });
const ids = { threadId: z.string(), runId: z.string(), attemptId: z.string() };
const pendingRequests = z.array(pendingRequestSchema);
const threadLiveMessageSchema = z.object({
  stage: z.enum(["plan", "process", "answer", "unknown"]).exactOptional(),
  revision: z.int().positive().exactOptional(),
  complete: z.boolean().exactOptional(),
  messageId: z.string(), providerTurnId: z.string(), role: z.literal("assistant"), text: z.string(),
});
const threadLiveSnapshotSchema = z.object({
  ...ids, providerId: z.string(), startedAt, phase,
  plan: livePlanSchema.exactOptional(),
  planRevision: z.int().positive().exactOptional(),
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

export const threadStreamEventSchema = z.discriminatedUnion("type", [
  ...threadLiveStreamEventSchema.options,
  // Inclusive start when successive revisions of one input are sent as its final state.
  z.object({ type: z.literal("sync.event"), fromSeq: z.int().positive().exactOptional(), entry: streamChangeEntrySchema }),
  z.object({ type: z.literal("sync.ready"), throughSeq: z.int().nonnegative() }),
  z.object({ type: z.literal("sync.resync_required"), reason: z.enum(["cursor_ahead", "replay_limit_exceeded", "input_hydration_unavailable"]) }),
]);
export type ThreadStreamEvent = DeepReadonly<z.infer<typeof threadStreamEventSchema>>;
export const threadIndexStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("threads.snapshot"), threads: z.array(threadSummarySchema), invalidated: z.array(z.string()).exactOptional() }),
  z.object({ type: z.literal("thread.upserted"), thread: threadSummarySchema }),
  z.object({ type: z.literal("threads.heartbeat"), at: startedAt }),
]);
export type ThreadIndexStreamEvent = DeepReadonly<z.infer<typeof threadIndexStreamEventSchema>>;

// During the checkpoint interval, advance only the body of an already attributed
// partial message. Never infer ownership from a provider turn id alone.
export function withCurrentReply(snapshot: ThreadSnapshotWithHistory, live?: ThreadLiveSnapshot | null): ThreadSnapshotWithHistory {
  if (!live?.streamingMessages.length || !snapshot.history || live.threadId !== snapshot.thread.id ||
      live.runId !== snapshot.thread.activeRun?.runId) return snapshot;
  const owner = snapshot.attempts.find(a => a.id === live.attemptId && a.runId === live.runId);
  if (!owner || owner.native.kind !== "identified" || owner.instanceId !== live.providerId) return snapshot;
  const turn = owner.native.turnId;
  const updates = new Map(live.streamingMessages.map(m => [m.messageId, m]));
  let changed = false;
  const history = snapshot.history.map(entry => {
    if (entry.status !== "available" || entry.binding.instanceId !== owner.instanceId ||
        entry.binding.providerThreadId !== owner.providerThreadId) return entry;
    const messages = entry.value.messages.map(message => {
      if (message.role !== "assistant" || message.attemptId !== owner.id ||
          message.providerTurnId !== turn || message.complete !== false) return message;
      const next = updates.get(message.messageId);
      if (!next || next.providerTurnId !== turn || !next.revision || next.revision <= (message.revision ?? 0)) return message;
      changed = true;
      return { ...message, text: next.text, revision: next.revision };
    });
    return { ...entry, value: { ...entry.value, messages } };
  });
  return changed ? { ...snapshot, history } : snapshot;
}
