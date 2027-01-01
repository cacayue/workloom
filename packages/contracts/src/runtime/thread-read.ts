import { threadExecutionOutcomesSchema } from "./execution-outcomes.ts";
import { proposalResponseRecordSchema } from "./working-board.ts";
import { delegationListResponseSchema, delegationSummarySchema } from "./delegation.ts";
import { threadReferencesSchema } from "./thread-reference.ts";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import { attachmentRefSchema, continuationMetaSchema, delegationResultMetaSchema, deliveryModeSchema, inputStatusSchema } from "./thread-input.ts";
import { pendingRequestSchema, runtimeRequestDecisionRecordSchema, runtimeRequestReviewSchema } from "./runtime-request.ts";
import { z } from "zod";
import { errorInfoSchema } from "../shared/error.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { attemptSchema } from "./attempt.ts";
import { ACTIVE_RUN_STATUSES, RUN_STATUSES, runSchema } from "./run.ts";
import { requestedPolicySchema } from "./send-command.ts";
import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import { COMPACTION_EVENT_PHASES, COMPACTION_OBSERVATION_CAPABILITIES } from "../provider/provider-session.ts";
import { executionMentionMarkerEntrySchema, executionMentionsSchema, presetSkillRefSchema } from "./execution-presets.ts";
import { CITATION_VERSION, citationSourceSchema } from "./citation.ts";
import { promptFragmentsSchema } from "./prompt-fragments.ts";
import { executionAdoptionRecordSchema, presetSourceVersionSchema } from "./target-resolution.ts";
import { threadSchema } from "./thread.ts";

const timestamp = z.iso.datetime({ offset: true });
const sequence = z.int().nonnegative();

const threadProviderBindingSchema = z.object({
  instanceId: z.string(),
  providerThreadId: z.string(),
});

const activeRunSummarySchema = z.object({
  runId: z.string(),
  status: z.enum(ACTIVE_RUN_STATUSES),
  originalResume: z.literal(true).exactOptional(),
});

const summaryFields = {
  activeRun: activeRunSummarySchema.nullable(),
  pendingRequestCount: sequence.exactOptional(),
  activeDelegationCount: sequence.exactOptional(),
  sidebarMeta: z.object({
    completedAt: timestamp.nullable(), failure: errorInfoSchema.nullable(),
    model: z.string().nullable(), branch: z.string().nullable(), path: z.string().nullable(),
  }).exactOptional(),
  latestProvider: z.string().nullable(),
};
export const threadSummarySchema = z.union([
  threadSchema.options[0].extend(summaryFields),
  threadSchema.options[1].extend(summaryFields),
]);

const threadHistoryMessageSchema = z.object({
  citationSource: citationSourceSchema.exactOptional(),
  attemptId: z.string().exactOptional(),
  stage: z.enum(["plan", "process", "answer", "unknown"]).exactOptional(),
  revision: z.int().positive().exactOptional(),
  importBatch: z.string().exactOptional(),
  source: z.enum(["live", "weak-live", "import", "weak-import", "external"]).exactOptional(),
  complete: z.boolean().exactOptional(),
  messageId: z.string(),
  attachments: z.array(attachmentRefSchema).exactOptional(),
  providerTurnId: z.string(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
});

const TIMELINE_ITEM_KINDS = ["reasoning", "tool_call", "request", "assistant_message"] as const;
export const runTimelineEntrySchema = z.object({
  seq: sequence, kind: z.enum(TIMELINE_ITEM_KINDS), refId: z.string(), startedAt: timestamp,
  finishedAt: timestamp.exactOptional(),
});
export type RunTimelineEntry = DeepReadonly<z.infer<typeof runTimelineEntrySchema>>;

export function timelineItemKey(item: Pick<RunTimelineEntry, "kind" | "refId">): string {
  return `${item.kind}:${item.refId}`;
}

const segmentId = z.string().min(1);
const segmentLimit = z.int().min(1).max(50).exactOptional();
export const threadSegmentQuerySchema = z.union([
  z.strictObject({ threadId: segmentId, view: z.literal("rounds"), beforeInputId: segmentId.exactOptional(), limit: segmentLimit }),
  z.strictObject({ threadId: segmentId, view: z.literal("input"), inputId: segmentId, citationVersion: z.literal(CITATION_VERSION).exactOptional() }),
  z.object({ threadId: segmentId, offset: sequence.exactOptional(), limit: segmentLimit,
    view: z.never().exactOptional(), inputId: z.never().exactOptional(), beforeInputId: z.never().exactOptional() }),
]);

const historyTask = z.object({
  delegationId: segmentId, handle: segmentId, parentRunId: segmentId, childThreadId: segmentId,
  boundRunId: segmentId.nullable(), boundAttemptId: segmentId.nullable(),
  resultAccess: z.enum(["pending", "available", "native_lookup", "unavailable"]),
});
const historyFields = z.object({
  inputId: segmentId, task: z.string(),
  attachments: z.array(attachmentRefSchema), references: threadReferencesSchema.exactOptional(),
  promptFragments: promptFragmentsSchema.exactOptional(),
  executionMentions: executionMentionsSchema.exactOptional(),
  acceptedSeq: sequence.nullable(), deliverySeq: sequence.nullable(),
  delivery: z.enum(["queued", "withdrawn", "rejected", "notSent", "unknown", "delivered"]),
});
const historyInput = z.discriminatedUnion("sourceKind", [
  historyFields.extend({ retryOfInputId: segmentId.exactOptional(), sourceKind: z.literal("user") }),
  historyFields.extend({ sourceKind: z.enum(["delegation", "delegation_follow_up"]), delegationId: segmentId }),
  historyFields.extend({ sourceKind: z.literal("continuation"), continuation: continuationMetaSchema }),
  historyFields.extend({ sourceKind: z.literal("delegation_result"), delegationResults: z.array(delegationResultMetaSchema).min(1) }),
]);
export const CONTINUITY_MATERIAL_MODES = ["continue", "delta", "rebuild"] as const;
export type ContinuityMaterialMode = (typeof CONTINUITY_MATERIAL_MODES)[number];

const runContinuitySummarySchema = z.object({
  attemptId: segmentId.exactOptional(),
  basis: z.object({
    version: z.literal(1),
    previousAttemptId: segmentId.exactOptional(),
    inputs: z.array(z.object({ inputId: segmentId, sourceKind: z.string(), delivery: z.string(), acceptedSeq: sequence.nullable() })),
    nonContiguousDeliveredIds: z.array(segmentId),
    compactionSeq: sequence.nullable(),
  }).exactOptional(),
  materialMode: z.enum(CONTINUITY_MATERIAL_MODES),
  sessionReused: z.boolean(),
  previousRunId: segmentId.exactOptional(),
  previousInstanceId: segmentId.exactOptional(),
  previousProviderThreadId: segmentId.exactOptional(),
  coveredThroughInputId: segmentId.nullable().exactOptional(),
  gapSummary: z.string().exactOptional(),
});

const historyRound = z.object({
  tasks: z.array(historyTask),
  resultAccess: z.enum(["native_lookup", "unavailable", "available", "partial_history"]),
  threadId: segmentId, run: z.object({
    id: segmentId,
    status: z.enum(RUN_STATUSES),
    selection: modelSelectionSchema.exactOptional(),
    policy: requestedPolicySchema.exactOptional(),
  }).nullable(),
  first: historyInput, supplements: z.array(historyInput),
  attempts: z.array(attemptSchema.pick({ id: true, instanceId: true, providerThreadId: true, native: true, dispatch: true })),
  adoption: executionAdoptionRecordSchema.exactOptional(),
  continuity: runContinuitySummarySchema.exactOptional(),
});
export type HistoryRound = DeepReadonly<z.infer<typeof historyRound>>;

const runSegment = z.object({
  threadId: z.string(),
  nextOffset: sequence.nullable(),
  runs: z.array(z.object({
    runId: z.string(),
    status: z.enum(RUN_STATUSES),
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string() })),
    activities: z.array(runTimelineEntrySchema),
  })),
});
export const threadSegmentSchema = z.union([
  runSegment,
  z.object({ threadId: segmentId, view: z.literal("rounds"), rounds: z.array(historyRound), nextBeforeInputId: segmentId.nullable() }),
  historyRound.extend({
    view: z.literal("input"),
    inputs: z.array(z.object({ inputId: segmentId, prompt: z.string(), citationSource: citationSourceSchema.exactOptional() })),
    turns: z.array(z.object({
      attemptId: segmentId, messages: z.array(threadHistoryMessageSchema),
      gap: z.enum(["turn_unidentified", "history_unavailable", "turn_missing", "partial_history"]).nullable(),
    })),
  }),
]);
export type ThreadSegmentQuery = DeepReadonly<z.infer<typeof threadSegmentQuerySchema>>;
export type ThreadSegment = DeepReadonly<z.infer<typeof threadSegmentSchema>>;

export const mainPresetInputSchema = z.object({
  preset: presetSourceVersionSchema,
  skills: z.array(presetSkillRefSchema).exactOptional(),
  refs: z.array(z.string().regex(/\S/)).exactOptional(),
  prompt: z.string().exactOptional(),
});
export type MainPresetInput = DeepReadonly<z.infer<typeof mainPresetInputSchema>>;

const inputState = z.object({
  id: z.string(), status: inputStatusSchema, position: sequence,
  deliveryMode: deliveryModeSchema, targetRunId: z.string().nullable(), updatedAt: timestamp,
});
const inputFields = inputState.extend({
  citationSource: citationSourceSchema.exactOptional(),
  threadId: z.string(),
  references: threadReferencesSchema.exactOptional(),
  promptFragments: promptFragmentsSchema.exactOptional(),
  executionMentions: z.array(executionMentionMarkerEntrySchema).exactOptional(),
  mainPreset: mainPresetInputSchema.exactOptional(),
  createdAt: timestamp, prompt: z.string(), attachments: z.array(attachmentRefSchema), selection: modelSelectionSchema.nullable(),
  policy: requestedPolicySchema.nullable(), lastPreflightError: errorInfoSchema.nullable(),
});
const threadInputSchema = z.discriminatedUnion("sourceKind", [
  inputFields.extend({ retryOfInputId: segmentId.exactOptional(), sourceKind: z.literal("user"), continuation: z.null() }),
  inputFields.extend({ sourceKind: z.literal("continuation"), continuation: continuationMetaSchema }),
  inputFields.extend({ sourceKind: z.literal("delegation_result"), continuation: z.null(), delegationResult: delegationResultMetaSchema, delegationResults: z.array(delegationResultMetaSchema).min(1) }),
]);
export type ThreadInput = DeepReadonly<z.infer<typeof threadInputSchema>>;

const marker = z.discriminatedUnion("markerKind", [
  z.object({ markerKind: z.literal("branchOrigin"), threadId: z.string(), runId: z.string(), turnNumber: z.int().positive().exactOptional(), title: z.string(), selection: modelSelectionSchema, policy: requestedPolicySchema }),
  z.object({ markerKind: z.literal("branchCreated"), runId: z.string(), childThreadId: z.string() }),
  z.object({ markerKind: z.literal("selection_changed"), runId: z.string(), previousRunId: z.string() }),
  z.object({ markerKind: z.literal("continuation_notice"), inputId: z.string(), continuation: continuationMetaSchema }),
  z.object({ markerKind: z.literal("steer_released"), inputId: z.string(), commandId: z.string() }),
  z.object({
    markerKind: z.literal("context_handoff"),
    runId: z.string(),
    attemptId: z.string().exactOptional(),
    previousRunId: z.string().exactOptional(),
    previousInstanceId: z.string().exactOptional(),
    previousProviderThreadId: z.string().exactOptional(),
    instanceId: z.string().exactOptional(),
    providerThreadId: z.string().exactOptional(),
    materialMode: z.enum(CONTINUITY_MATERIAL_MODES).exactOptional(),
    sessionReused: z.boolean().exactOptional(),
    coveredThroughInputId: z.string().nullable().exactOptional(),
    gapSummary: z.string().exactOptional(),
  }),
  z.object({
    markerKind: z.literal("context_compaction"),
    instanceId: z.string(),
    providerThreadId: z.string(),
    runId: z.string().exactOptional(),
    attemptId: z.string().exactOptional(),
    compactionId: z.string().exactOptional(),
    phase: z.enum(COMPACTION_EVENT_PHASES),
    capability: z.enum(COMPACTION_OBSERVATION_CAPABILITIES),
    summary: z.string().exactOptional(),
    errorMessage: z.string().exactOptional(),
  }),
  z.object({ markerKind: z.literal("delegation_requested"), inputId: z.string(), target: modelSelectionSchema }),
  z.object({ markerKind: z.literal("delegation_rejected"), parentRunId: z.string(), requestKey: z.string().exactOptional(), presetId: z.string().exactOptional(), target: modelSelectionSchema, errorCode: z.string(), errorMessage: z.string().exactOptional() }),
  // Legacy v14 markers retained solely for read-decoding historical thread_events; never written in v15+.
  z.object({ markerKind: z.literal("execution_mentions_attached"), inputId: z.string(), mentions: z.array(executionMentionMarkerEntrySchema) }),
  z.object({ markerKind: z.literal("prompt_fragments_recorded"), inputId: z.string(), fragments: promptFragmentsSchema }),
  z.object({
    markerKind: z.literal("main_preset_applied"),
    inputId: z.string(),
    preset: presetSourceVersionSchema,
    skills: z.array(presetSkillRefSchema).exactOptional(),
    refs: z.array(z.string().regex(/\S/)).exactOptional(),
    prompt: z.string().exactOptional(),
  }),
  z.object({
    markerKind: z.literal("delegation_adoption"),
    delegationId: z.string(),
    inputId: z.string(),
    runId: z.string().nullable(),
    presetSource: presetSourceVersionSchema.exactOptional(),
    presetPrompt: z.string().exactOptional(),
    skills: z.array(z.object({
      name: z.string().regex(/\S/),
      source: z.enum(["explicit", "preset", "prompt"]),
      scope: z.string().exactOptional(),
      path: z.string().exactOptional(),
    })).exactOptional(),
    refs: z.array(z.string().regex(/\S/)).exactOptional(),
    requestedTarget: modelSelectionSchema,
    requestedRuntimeMode: z.enum(RUNTIME_MODES),
    cwd: z.string(),
    reselectionReason: z.string().exactOptional(),
  }),
  z.object({
    markerKind: z.literal("delegation_adoption_settled"),
    delegationId: z.string(),
    runId: z.string().nullable(),
    attemptId: z.string().nullable(),
    adoption: executionAdoptionRecordSchema,
  }),
]);
export const livePlanSchema = z.array(z.object({
  step: z.string(), status: z.enum(["pending", "inProgress", "completed"]),
}));
export type LivePlan = DeepReadonly<z.infer<typeof livePlanSchema>>;

export const attemptPlanSnapshotSchema = z.object({
  runId: z.string(),
  attemptId: z.string(),
  revision: z.int().positive(),
  plan: livePlanSchema,
  updatedAt: timestamp,
});
export type AttemptPlanSnapshot = DeepReadonly<z.infer<typeof attemptPlanSnapshotSchema>>;

// Execution defaults belong to the child and remain available when its origin is hidden.
const branchDefaults = z.object({
  selection: modelSelectionSchema,
  policy: requestedPolicySchema,
});

const threadSnapshotSchema = z.object({
  pendingRequests: z.array(pendingRequestSchema),
  thread: threadSummarySchema,
  // Last per-Thread sequence in this read view; zero before any changes.
  throughSeq: sequence,
  executionOutcomes: threadExecutionOutcomesSchema.exactOptional(),
  inputs: z.array(threadInputSchema).exactOptional(),
  pendingForks: z.array(z.object({ runId: segmentId, targetId: z.uuid(), failed: z.boolean() })).exactOptional(),
  // Older Hosts may still send source messages. New branches link to the source instead.
  branchHistory: z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string() })),
    incomplete: z.boolean(),
  }).exactOptional(),
  branchDefaults: branchDefaults.exactOptional(),
  systemMarkers: z.array(z.object({ seq: sequence, marker })).exactOptional(),
  bindings: z.array(threadProviderBindingSchema),
  runs: z.array(runSchema),
  timelineByRun: z.record(z.string(), z.array(runTimelineEntrySchema)).exactOptional(),
  plansByAttempt: z.record(z.string(), attemptPlanSnapshotSchema).exactOptional(),
  requestDecisions: z.array(runtimeRequestDecisionRecordSchema).exactOptional(),
  requestReviews: z.array(runtimeRequestReviewSchema).exactOptional(),
  attempts: z.array(attemptSchema),
  delegations: delegationListResponseSchema.exactOptional(),
});

const TOOL_ACTION_KINDS = ["read", "edit", "command", "search", "web", "mcp", "other"] as const;
export type ToolActionKind = typeof TOOL_ACTION_KINDS[number];
const toolCallDetailSchema = z.object({
  errorSummary: z.string().exactOptional(),
  outputTruncated: z.boolean().exactOptional(),
  command: z.string().exactOptional(), output: z.string().exactOptional(), exitCode: z.int().exactOptional(),
  diff: z.string().exactOptional(), additions: sequence.exactOptional(), deletions: sequence.exactOptional(),
  files: z.array(z.object({
    path: z.string(),
    kind: z.enum(["add", "modify", "delete", "rename"]).exactOptional(),
    additions: sequence.exactOptional(), deletions: sequence.exactOptional(),
  })).exactOptional(),
  inputSummary: z.string().exactOptional(),
});
export const threadToolCallSchema = z.object({
  readRecovered: z.literal(true).exactOptional(),
  attemptId: z.string().exactOptional(),
  importBatch: z.string().exactOptional(),
  toolCallId: z.string(), providerTurnId: z.string(), name: z.string(),
  status: z.enum(["running", "completed", "failed", "declined"]),
  actionKind: z.enum(TOOL_ACTION_KINDS).exactOptional(), title: z.string().exactOptional(),
  target: z.string().exactOptional(), detail: toolCallDetailSchema.exactOptional(),
});
export type ThreadToolCall = DeepReadonly<z.infer<typeof threadToolCallSchema>>;

export const threadReasoningSchema = z.object({
  reasoningId: z.string(), providerTurnId: z.string(), text: z.string(), streaming: z.boolean(),
});
export const sessionNoticeSchema = z.object({
  noticeId: z.string(), level: z.enum(["info", "warning", "error"]),
  source: z.enum(["mcp", "runtime", "provider"]), title: z.string(), message: z.string(),
});
export type ThreadHistoryReasoning = DeepReadonly<z.infer<typeof threadReasoningSchema>>;
export type SessionNotice = DeepReadonly<z.infer<typeof sessionNoticeSchema>>;

const threadHistoryValueSchema = z.object({
  conflicts: z.array(z.object({
    messageId: z.string(), attemptId: z.string(), nativeId: z.string(), source: z.string(),
    reason: z.enum(["weak_identity", "version_mismatch"]),
  })).exactOptional(),
  threadId: z.string(),
  providerThreadId: z.string(),
  capturedAt: timestamp,
  title: z.string().nullable(),
  latestTurn: z.discriminatedUnion("status", [
    z.object({ providerTurnId: z.string(), status: z.enum(["running", "completed", "interrupted", "cancelled"]) }),
    z.object({ providerTurnId: z.string(), status: z.literal("failed"), error: errorInfoSchema }),
  ]).nullable(),
  reasonings: z.array(threadReasoningSchema).exactOptional(),
  gaps: z.array(z.object({
    attemptId: z.string(), providerTurnId: z.string(), reason: z.literal("record_missing"),
  })).exactOptional(),
  messages: z.array(threadHistoryMessageSchema),
  toolCalls: z.array(threadToolCallSchema),
  pendingRequests: z.array(pendingRequestSchema),
});

const threadHistoryEntrySchema = z.discriminatedUnion("status", [
  z.object({ binding: threadProviderBindingSchema, status: z.literal("available"), value: threadHistoryValueSchema }),
  z.object({
    binding: threadProviderBindingSchema, status: z.literal("unavailable"), message: z.string(),
    reason: z.enum(["read_failed", "store_unavailable"]).exactOptional(),
  }),
]);

export const importStatus = z.object({
  id: z.string(), state: z.enum(["pending", "reading", "paused", "completed", "failed", "rolled_back"]),
  issue: z.string().nullable(), imported: z.number().int(), conflicts: z.number().int(), external: z.boolean(),
});

export const threadSnapshotWithHistorySchema = threadSnapshotSchema.extend({
  citationVersion: z.literal(CITATION_VERSION).exactOptional(),
  lifecycleFence: z.literal(true).exactOptional(),
  renameFence: z.literal(true).exactOptional(),
  acceptedFollowUpInputId: z.string().min(1).exactOptional(),
  history: z.array(threadHistoryEntrySchema).nullable(),
  importBatches: z.array(importStatus.extend(threadProviderBindingSchema.shape)).exactOptional(),
  deferredProcess: z.array(z.string()).exactOptional(),
  runsOffset: sequence.exactOptional(),
  totalRuns: sequence.exactOptional(),
  outline: z.array(z.object({
    runId: z.string(), promptSummary: z.string(), answerSnippet: z.string(), createdAt: timestamp,
    steps: sequence, status: z.enum(["running", "completed"]),
  })).exactOptional(),
});

const sharedChanges = [
  z.object({ kind: z.literal("historyChanged"), executionRunId: z.string().exactOptional() }),
  z.object({ kind: z.literal("boardChanged") }),
  z.object({ kind: z.literal("proposalResponded"), response: proposalResponseRecordSchema }),
  z.object({ kind: z.literal("threadUpdated"), thread: threadSummarySchema }),
  z.object({ kind: z.literal("timelineItemRecorded"), runId: z.string(), item: runTimelineEntrySchema }),
  z.object({ kind: z.literal("planUpdated"), runId: z.string(), attemptId: z.string(), revision: z.int().positive(), plan: livePlanSchema }),
  z.object({ kind: z.literal("requestDecided"), decision: runtimeRequestDecisionRecordSchema }),
  z.object({ kind: z.literal("systemMarkerRecorded"), marker }),
  z.object({ kind: z.literal("bindingUpdated"), binding: threadProviderBindingSchema }),
  z.object({ kind: z.literal("runUpdated"), run: runSchema }),
  z.object({ kind: z.literal("attemptUpdated"), attempt: attemptSchema }),
  z.object({ kind: z.literal("delegationUpdated"), delegation: delegationSummarySchema }),
] as const;
export const threadChangeSchema = z.discriminatedUnion("kind", [...sharedChanges, z.object({ kind: z.literal("inputUpdated"), input: inputState })]);
const threadChangeEntrySchema = z.object({
  threadId: z.string(),
  seq: sequence,
  at: timestamp,
  change: threadChangeSchema,
});
export const threadChangesPageSchema = z.discriminatedUnion("resyncRequired", [
  z.object({ resyncRequired: z.literal(true) }),
  z.object({
    resyncRequired: z.literal(false),
    events: z.array(threadChangeEntrySchema),
    // Pass as afterSeq for the next page; unchanged on an empty page.
    nextAfterSeq: sequence,
  }),
]);

export type ThreadProviderBinding = DeepReadonly<z.infer<typeof threadProviderBindingSchema>>;
export type ThreadSummary = DeepReadonly<z.infer<typeof threadSummarySchema>>;
export type ThreadSnapshot = DeepReadonly<z.infer<typeof threadSnapshotSchema>>;
export type ThreadHistoryMessage = DeepReadonly<z.infer<typeof threadHistoryMessageSchema>>;
export type ThreadHistoryEntry = DeepReadonly<z.infer<typeof threadHistoryEntrySchema>>;
export type ThreadSnapshotWithHistory = DeepReadonly<z.infer<typeof threadSnapshotWithHistorySchema>>;
export type ThreadChange = DeepReadonly<z.infer<typeof threadChangeSchema>>;
export type ThreadChangeEntry = DeepReadonly<z.infer<typeof threadChangeEntrySchema>>;
export type ThreadChangesPage = DeepReadonly<z.infer<typeof threadChangesPageSchema>>;

export const streamChangeEntrySchema = threadChangeEntrySchema.extend({
  change: z.union([z.object({ kind: z.literal("inputUpdated"), input: threadInputSchema }),
    ...sharedChanges]),
});
