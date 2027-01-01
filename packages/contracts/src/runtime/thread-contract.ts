import { CITATION_VERSION } from "./citation.ts";
import { confirmGitRefVerificationSchema, gitRefVerificationResultSchema, gitRefVerificationTargetSchema,
  type GitRefVerificationResult, type GitRefVerificationTarget } from "./execution-outcomes.ts";
import { threadExecutionOutcomesSchema, type ThreadExecutionOutcomes } from "./execution-outcomes.ts";
import { recoveryCommandKeySchema } from "./recovery-command.ts";
import { jobViewSchema, jobControlSchema, type JobView } from "./background-jobs.ts";
import {
  boardQuoteSchema,
  boardSourceQuerySchema,
  boardViewSchema,
  proposalResponseBodySchema,
  proposalResponseRecordSchema,
  type BoardQuote,
  type BoardView,
  type ProposalResponseRecord,
} from "./working-board.ts";
import {
  cancelDelegationResultSchema,
  delegationListResponseSchema,
  delegationResultDispositionRecordSchema,
  delegationResultViewSchema,
  interruptDelegationBodySchema,
  interruptDelegationResultSchema,
  recordDelegationDispositionBodySchema,
  registerDelegationDeliverablesBodySchema,
  registerDelegationDeliverablesResultSchema,
  type CancelDelegationResult,
  type DelegationListResponse,
  type DelegationResultDispositionRecord,
  type DelegationResultView,
  type InterruptDelegationResult,
  type RegisterDelegationDeliverablesResult,
} from "./delegation.ts";
import {
  memberAccessResponseSchema,
  memberDetailResponseSchema,
  memberDirectoryResponseSchema,
  memberReuseEligibilitySchema,
  type MemberAccessResponse,
  type MemberDetailResponse,
  type MemberDirectoryResponse,
  type MemberReuseEligibility,
} from "./member-projection.ts";
import { executionMentionsSchema } from "./execution-presets.ts";
import { promptFragmentsSchema, validatePromptFragmentsConsistency } from "./prompt-fragments.ts";
import { targetResolutionInputSchema, targetResolutionResultSchema, type TargetResolutionResult } from "./target-resolution.ts";
import { threadReferencesSchema, threadReferenceResultSchema } from "./thread-reference.ts";
import { diffQuerySchema, diffSummaryResultSchema, diffPatchResponseSchema } from "../workspace/git-diff.ts";
import { hasMessageContent, attachmentListSchema, queuePauseReasonSchema, queueStateSchema } from "./thread-input.ts";
import { respondRuntimeRequestBodySchema, runtimeRequestDecisionRecordSchema } from "./runtime-request.ts";
import { oc, type ContractProcedure } from "@orpc/contract";
import { z } from "zod";
import { errorEnvelopeSchema, type ErrorEnvelope } from "../shared/error.ts";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { memberFollowUpPolicyRequestSchema, memberFollowUpPolicySchema, memberFollowUpReceiptSchema, type MemberFollowUpPolicy, type MemberFollowUpReceipt } from "./member-follow-up.ts";
import { requestedPolicySchema, acceptSendResultSchema, commandReceiptSchema, sendCommandBodySchema, type AcceptSendResult } from "./send-command.ts";
import {
  threadSegmentSchema, threadSegmentQuerySchema, type ThreadSegment,
  threadChangesPageSchema,
  importStatus,
  threadSnapshotWithHistorySchema,
  threadSummarySchema,
  type ThreadChangesPage,
  type ThreadSnapshotWithHistory,
  type ThreadSummary,
} from "./thread-read.ts";

const errors = {
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  NOT_FOUND: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
};
const conflictErrors = {
  ...errors,
  CONFLICT: { data: errorEnvelopeSchema },
};
type ThreadErrors = Record<keyof typeof errors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ConflictErrors = Record<keyof typeof conflictErrors, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }>;
type ThreadProcedure<I, O, E extends Record<string, { data: z.ZodType<ErrorEnvelope, ErrorEnvelope> }> = ThreadErrors> =
  ContractProcedure<z.ZodType<DeepReadonly<I>, DeepReadonly<I>>, z.ZodType<O, O>, E, Record<never, never>>;

// Query values stay in their URL form; the transport applies numeric conversion and defaults after validation.
const decimal = (min: number, max: number) => z.string().regex(/^\d+$/)
  .refine((value) => Number(value) >= min && Number(value) <= max);
const limit = decimal(1, 500).exactOptional();
const threadId = z.string().min(1);
const params = z.object({ threadId });
const nonBlank = z.string().regex(/\S/);
const jobInput = z.object({ params, body: jobControlSchema });
const boardInput = z.object({ params });
const boardSourceInput = z.object({ params, body: boardSourceQuerySchema });
const respondProposalInput = z.object({ params: params.extend({ blockId: nonBlank }), body: proposalResponseBodySchema });

const diffInput = z.object({ params, query: diffQuerySchema });
const listInput = z.object({ query: z.object({
  settled: z.enum(["true", "false"]).exactOptional(),
  limit,
  afterUpdatedAt: z.iso.datetime({ offset: true }).exactOptional(),
  afterId: threadId.exactOptional(),
}).refine(query => (query.afterUpdatedAt === undefined) === (query.afterId === undefined), "Provide both cursor fields") });
const threadBindingBodySchema = z.union([
  z.object({ projectId: z.string().min(1), worktreeId: z.string().min(1).nullable() }),
  z.object({ projectId: z.null(), worktreeId: z.null() }),
]);
const launchThreadBodySchema = z.strictObject({
  commandId: nonBlank,
  threadId: nonBlank,
  binding: z.union([
    z.object({ projectId: z.string().min(1), worktreeId: z.string().min(1).nullable(),
      isolateWorktree: z.object({ baseBranch: z.string().min(1) }).exactOptional() }).refine(b => !b.isolateWorktree || b.worktreeId === null),
    z.object({ projectId: z.null(), worktreeId: z.null(), isolateWorktree: z.never().exactOptional() }),
  ]),
  prompt: z.string(),
  promptFragments: promptFragmentsSchema.exactOptional(),
  references: threadReferencesSchema.exactOptional(),
  executionMentions: executionMentionsSchema.exactOptional(),
  mainPresetId: nonBlank.exactOptional(),
  attachments: attachmentListSchema.exactOptional(),
  policy: requestedPolicySchema.exactOptional(),
  selection: modelSelectionSchema.exactOptional(),
  collaborationEnabled: z.boolean().exactOptional(),
}).refine(hasMessageContent).superRefine((body, ctx) => {
  const issue = validatePromptFragmentsConsistency({
    prompt: body.prompt,
    promptFragments: body.promptFragments,
    references: body.references,
    executionMentions: body.executionMentions,
    checkReferences: body.references !== undefined,
    checkExecutionMentions: body.executionMentions !== undefined,
  });
  if (issue) ctx.addIssue({ code: "custom", path: ["promptFragments"], message: issue });
});
const launchInput = z.object({ body: launchThreadBodySchema });
const launchResult = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted"), receipt: commandReceiptSchema, thread: threadSummarySchema }),
  z.object({ kind: z.literal("commandConflict") }),
]);
export type ThreadBinding = DeepReadonly<z.infer<typeof threadBindingBodySchema>>;
export type LaunchThreadBody = DeepReadonly<z.infer<typeof launchThreadBodySchema>>;
export type LaunchThreadResult = DeepReadonly<z.infer<typeof launchResult>>;
const snapshotInput = z.object({ params, query: z.object({
  citationVersion: z.literal("1").exactOptional(),
  includeInputs: z.literal("false").exactOptional(),
  followUpCommandId: nonBlank.exactOptional(),
  details: z.literal("true").exactOptional(),
  runsLimit: limit,
  runsOffset: decimal(0, Number.MAX_SAFE_INTEGER).exactOptional(),
  includeHistory: z.enum(["true", "false"]).exactOptional(),
}) });
const gitVerificationScope = params.extend({ runId: nonBlank, attemptId: nonBlank });
const gitVerificationPreview = z.object({ params: gitVerificationScope });
const gitVerificationInput = gitVerificationPreview.extend({ body: confirmGitRefVerificationSchema });
const gitVerificationPath = "/api/threads/{threadId}/runs/{runId}/attempts/{attemptId}/git-ref-verification";
const executionOutcomesInput = z.object({ params: params.extend({ runId: nonBlank }) });
const changesInput = z.object({ params, query: z.object({
  afterSeq: decimal(0, Number.MAX_SAFE_INTEGER).exactOptional(),
  limit,
}) });
const rewindInput = z.object({ params: params.extend({ runId: nonBlank }), body: z.object({
  throughSeq: z.int().nonnegative(), mode: z.enum(["preview", "unsent", "conversation", "files"]),
  files: z.array(z.string()).exactOptional(),
}) });
const rewindResult = z.object({ kind: z.enum(["blocked", "ready", "done", "files_failed"]), files: z.array(z.string()), conflict: z.boolean() });
const forkInput = z.object({ params: params.extend({ runId: nonBlank }), body: z.object({ targetThreadId: z.uuid() }) });
const forkResult = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("created"), thread: threadSummarySchema }),
  z.object({ kind: z.literal("blocked"), reason: z.enum(["unsupported", "no_terminal_turn", "unknown", "notSent", "rejected"]) }),
]);
const referenceInput = z.object({ params, query: z.object({ sourceId: threadId, inputId: nonBlank.exactOptional(), preview: z.literal("true").exactOptional() }) });
const sendInput = z.object({
  params,
  // Admission intent is not part of the frozen command or its receipt fingerprint.
  query: z.object({ intent: z.literal("retry").exactOptional() }).exactOptional(),
  body: sendCommandBodySchema,
});

const respondInput = z.object({ params: params.extend({ requestId: nonBlank }), body: respondRuntimeRequestBodySchema });
const respondResult = z.object({
  status: z.literal("resolved"),
  decision: runtimeRequestDecisionRecordSchema.exactOptional(),
});

const isolationBindingBodySchema = z.strictObject({
  projectId: nonBlank,
  worktreeId: nonBlank.nullable(),
  isolateWorktree: z.strictObject({ baseBranch: nonBlank.exactOptional(), newWorktreeId: z.uuid().exactOptional() }),
}).refine(body => body.worktreeId === null ||
  (body.isolateWorktree.baseBranch === undefined && body.isolateWorktree.newWorktreeId === undefined));
const bindingInput = z.object({ params, body: z.union([
  isolationBindingBodySchema,
  ...threadBindingBodySchema.options.map(schema => schema.extend({
    expectedBinding: threadBindingBodySchema.exactOptional(),
  }).strict()),
]) });
export type SetThreadBindingBody = DeepReadonly<z.infer<typeof bindingInput>["body"]>;
const lifecycleQuery = z.object({ expectedThroughSeq: decimal(0, Number.MAX_SAFE_INTEGER).exactOptional() }).exactOptional();
const renameInput = z.object({ params, query: lifecycleQuery, body: z.object({
  title: z.string().refine(value => {
    const title = value.trim();
    return title.length > 0 && [...title].length <= 80;
  }),
}) });
// oRPC's detailed decoder represents an absent HTTP body as undefined.
const importInput = z.object({ params, body: z.strictObject({
  action: z.enum(["start", "external", "pause", "resume", "rollback", "status"]),
  instanceId: z.string().min(1), providerThreadId: z.string().min(1),
  batchId: z.string().min(1).exactOptional(),
}) });
export type HistoryImportCommand = z.infer<typeof importInput>["body"];
export type HistoryImportStatus = z.infer<typeof importStatus>;
const lifecycleInput = z.object({
  params, body: z.undefined().exactOptional(),
  query: lifecycleQuery,
});
export const queueActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("edit"),
    citationVersion: z.literal(CITATION_VERSION).exactOptional(),
    // Omitted fields retain their queued values; an empty attachments list clears attachments.
    prompt: sendCommandBodySchema.shape.prompt.exactOptional(),
    promptFragments: sendCommandBodySchema.shape.promptFragments,
    selection: sendCommandBodySchema.shape.selection,
    policy: sendCommandBodySchema.shape.policy,
    attachments: sendCommandBodySchema.shape.attachments,
    references: sendCommandBodySchema.shape.references,
    executionMentions: sendCommandBodySchema.shape.executionMentions,
  }),
  z.object({ kind: z.literal("reorder"), position: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("cancel") }),
  z.object({ kind: z.literal("retry") }),
  z.object({
    kind: z.literal("promote_to_steer"),
    expected: z.object({ runId: nonBlank, updatedAt: z.iso.datetime({ offset: true }) }).exactOptional(),
  }),
]).superRefine((action, ctx) => {
  if (action.kind !== "edit" || action.promptFragments === undefined) return;
  const issue = validatePromptFragmentsConsistency({
    prompt: action.prompt,
    promptFragments: action.promptFragments,
    references: action.references,
    executionMentions: action.executionMentions,
    checkReferences: action.references !== undefined,
    checkExecutionMentions: action.executionMentions !== undefined,
  });
  if (issue) ctx.addIssue({ code: "custom", path: ["promptFragments"], message: issue });
});
export type QueueAction = DeepReadonly<z.infer<typeof queueActionSchema>>;
const resumeQueueSnapshot = {
  pauseReason: queuePauseReasonSchema, pendingInputIds: z.array(nonBlank), throughSeq: z.int().nonnegative(),
};
const resumeTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("manual_resume"), sourceRunId: nonBlank, binding: threadBindingBodySchema }),
  z.strictObject({
    kind: z.literal("paused_queue"), binding: threadBindingBodySchema, heldRunId: nonBlank.nullable(), ...resumeQueueSnapshot,
  }),
  z.strictObject({
    kind: z.literal("original_run"), sourceRunId: nonBlank, binding: threadBindingBodySchema,
    queueState: queueStateSchema, ...resumeQueueSnapshot,
  }),
]);
export type ResumeTarget = DeepReadonly<z.infer<typeof resumeTargetSchema>>;
const resumeInput = z.object({ params, body: z.object({
  commandId: z.union([nonBlank, recoveryCommandKeySchema]),
  expectedTarget: resumeTargetSchema.exactOptional(),
}) });
export const resumeResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("resumed_queue"), inputId: nonBlank }),
  z.object({ kind: z.literal("manual_resume"), inputId: nonBlank }),
  z.object({ kind: z.literal("original_run"), inputId: nonBlank, sourceRunId: nonBlank.exactOptional() }),
  z.object({
    kind: z.literal("blocked"),
    reason: z.enum(["settled", "busy", "pending_request", "queue_active", "no_interrupted_run", "target_changed",
      "outcome_unknown", "replay_unavailable"]),
    message: z.string().exactOptional(),
  }),
  z.object({ kind: z.literal("commandConflict") }),
]);
export type ResumeResult = DeepReadonly<z.infer<typeof resumeResultSchema>>;
const queueInput = z.object({ params: params.extend({ inputId: nonBlank }), body: queueActionSchema });
const queueResult = z.object({ inputId: nonBlank });
const cancelInput = z.object({ params: params.extend({ runId: z.string().min(1) }), body: z.undefined().exactOptional() });
const cancelResult = z.object({ runId: z.string(), status: z.enum(["requested", "cancelled"]) });
export type CancelRunResult = DeepReadonly<z.infer<typeof cancelResult>>;
export const followUpBodySchema = z.strictObject({
  expectedRuntimeMode: requestedPolicySchema.shape.runtimeMode,
  runtimeMode: requestedPolicySchema.shape.runtimeMode,
  childThreadId: nonBlank, commandId: nonBlank, prompt: nonBlank,
  references: threadReferencesSchema.exactOptional(),
  deliveryMode: z.enum(["queue", "steer"]).exactOptional(),
  expectedRunId: nonBlank.exactOptional(),
  selection: modelSelectionSchema.exactOptional(),
}).refine(body => body.expectedRunId === undefined || body.deliveryMode === "steer", {
  path: ["expectedRunId"], message: "Only steer can target a specific Run",
});
export type FollowUpBody = DeepReadonly<z.infer<typeof followUpBodySchema>>;
const followUpInput = z.object({ params, body: followUpBodySchema });
const followUpMemberParams = params.extend({ childThreadId: nonBlank });
const followUpPolicyInput = z.object({ params: followUpMemberParams, body: memberFollowUpPolicyRequestSchema });
const followUpReceiptInput = z.object({ params: followUpMemberParams.extend({ commandId: nonBlank }) });
const segmentInput = z.object({ params, body: threadSegmentQuerySchema });
const listDelegationsInput = z.object({ params, query: z.object({ includeTerminal: z.enum(["true", "false"]).exactOptional() }).exactOptional() });
const listMembersInput = z.object({
  params,
  query: z.object({
    includeTerminal: z.enum(["true", "false"]).exactOptional(),
    childThreadId: nonBlank.exactOptional(),
    accessOnly: z.literal("true").exactOptional(),
  }).exactOptional(),
});
const memberParams = params.extend({ childThreadId: nonBlank });
const memberInput = z.object({ params: memberParams });
const readMemberAccessInput = memberInput.extend({
  query: z.object({ delegationId: nonBlank.exactOptional() }).exactOptional(),
});
const resolveTargetBodySchema = targetResolutionInputSchema.omit({ preset: true }).extend({
  projectId: nonBlank.nullable().exactOptional(),
});
export type ResolveTargetBody = DeepReadonly<z.infer<typeof resolveTargetBodySchema>>;
const resolveTargetInput = z.object({
  body: resolveTargetBodySchema,
});
const delegationParams = params.extend({ delegationId: nonBlank });
const readDelegationResultInput = z.object({ params: delegationParams, query: z.object({ boundRunId: nonBlank.exactOptional() }).exactOptional() });
const cancelDelegationInput = z.object({ params: delegationParams, body: z.undefined().exactOptional() });
const interruptDelegationInput = z.object({ params: delegationParams, body: interruptDelegationBodySchema });
const recordDelegationDispositionInput = z.object({ params: delegationParams, body: recordDelegationDispositionBodySchema });
const registerDelegationDeliverablesInput = z.object({ params: delegationParams, body: registerDelegationDeliverablesBodySchema });

const threadProcedure = oc.errors(errors).route({ inputStructure: "detailed" });

const conflictProcedure = oc.errors(conflictErrors).route({ inputStructure: "detailed" });

export const threadsContract: {
  readonly gitDiffSummary: ThreadProcedure<z.infer<typeof diffInput>, z.infer<typeof diffSummaryResultSchema>>;
  readonly gitDiffPatch: ThreadProcedure<z.infer<typeof diffInput>, z.infer<typeof diffPatchResponseSchema>>;
  readonly list: ThreadProcedure<z.infer<typeof listInput>, readonly ThreadSummary[]>;
  readonly rewind: ThreadProcedure<z.infer<typeof rewindInput>, z.infer<typeof rewindResult>, ConflictErrors>;
  readonly forkFromRun: ThreadProcedure<z.infer<typeof forkInput>, DeepReadonly<z.infer<typeof forkResult>>, ConflictErrors>;
  readonly launch: ThreadProcedure<z.infer<typeof launchInput>, LaunchThreadResult, ConflictErrors>;
  readonly historyImport: ThreadProcedure<z.infer<typeof importInput>, HistoryImportStatus, ConflictErrors>;
  readonly snapshot: ThreadProcedure<z.infer<typeof snapshotInput>, ThreadSnapshotWithHistory>;
  readonly previewGitRefVerification: ThreadProcedure<z.infer<typeof gitVerificationPreview>, GitRefVerificationTarget, ConflictErrors>;
  readonly verifyGitRef: ThreadProcedure<z.infer<typeof gitVerificationInput>, GitRefVerificationResult, ConflictErrors>;
  readonly executionOutcomes: ThreadProcedure<z.infer<typeof executionOutcomesInput>, ThreadExecutionOutcomes>;
  readonly changes: ThreadProcedure<z.infer<typeof changesInput>, ThreadChangesPage>;
  readonly reference: ThreadProcedure<z.infer<typeof referenceInput>, z.infer<typeof threadReferenceResultSchema>>;
  readonly send: ThreadProcedure<z.infer<typeof sendInput>, AcceptSendResult, ConflictErrors>;
  readonly respondRequest: ThreadProcedure<z.infer<typeof respondInput>, z.infer<typeof respondResult>, ConflictErrors>;
  readonly setBinding: ThreadProcedure<z.infer<typeof bindingInput>, ThreadSummary, ConflictErrors>;
  readonly rename: ThreadProcedure<z.infer<typeof renameInput>, ThreadSummary, ConflictErrors>;
  readonly deleteThread: ThreadProcedure<z.infer<typeof lifecycleInput>, { threadId: string }, ConflictErrors>;
  readonly archive: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary, ConflictErrors>;
  readonly restore: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary, ConflictErrors>;
  readonly settle: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary, ConflictErrors>;
  readonly unsettle: ThreadProcedure<z.infer<typeof lifecycleInput>, ThreadSummary, ConflictErrors>;
  readonly resumeThread: ThreadProcedure<z.infer<typeof resumeInput>, ResumeResult, ConflictErrors>;
  readonly queueAction: ThreadProcedure<z.infer<typeof queueInput>, z.infer<typeof queueResult>, ConflictErrors>;
  readonly cancelRun: ThreadProcedure<z.infer<typeof cancelInput>, CancelRunResult, ConflictErrors>;
  readonly previewMemberFollowUpPolicy: ThreadProcedure<z.infer<typeof followUpPolicyInput>, MemberFollowUpPolicy>;
  readonly readMemberFollowUpReceipt: ThreadProcedure<z.infer<typeof followUpReceiptInput>, MemberFollowUpReceipt>;
  readonly sendFollowUp: ThreadProcedure<z.infer<typeof followUpInput>, AcceptSendResult, ConflictErrors>;
  readonly readThreadSegment: ThreadProcedure<z.infer<typeof segmentInput>, ThreadSegment>;
  readonly boardSource: ThreadProcedure<z.infer<typeof boardSourceInput>, BoardQuote>;
  readonly jobs: ThreadProcedure<z.infer<typeof boardInput>, JobView>;
  readonly controlJob: ThreadProcedure<z.infer<typeof jobInput>, JobView, ConflictErrors>;
  readonly board: ThreadProcedure<z.infer<typeof boardInput>, BoardView>;
  readonly respondProposal: ThreadProcedure<z.infer<typeof respondProposalInput>, ProposalResponseRecord, ConflictErrors>;
  readonly listDelegations: ThreadProcedure<z.infer<typeof listDelegationsInput>, DelegationListResponse>;
  readonly listMembers: ThreadProcedure<z.infer<typeof listMembersInput>, MemberDirectoryResponse>;
  readonly readMemberDetail: ThreadProcedure<z.infer<typeof memberInput>, MemberDetailResponse>;
  readonly readMemberAccess: ThreadProcedure<z.infer<typeof readMemberAccessInput>, MemberAccessResponse>;
  readonly checkMemberReuse: ThreadProcedure<z.infer<typeof memberInput>, MemberReuseEligibility>;
  readonly readDelegationResult: ThreadProcedure<z.infer<typeof readDelegationResultInput>, DelegationResultView>;
  readonly cancelDelegation: ThreadProcedure<z.infer<typeof cancelDelegationInput>, CancelDelegationResult, ConflictErrors>;
  readonly interruptDelegation: ThreadProcedure<z.infer<typeof interruptDelegationInput>, InterruptDelegationResult, ConflictErrors>;
  readonly recordDelegationDisposition: ThreadProcedure<z.infer<typeof recordDelegationDispositionInput>, DelegationResultDispositionRecord, ConflictErrors>;
  readonly registerDelegationDeliverables: ThreadProcedure<z.infer<typeof registerDelegationDeliverablesInput>, RegisterDelegationDeliverablesResult, ConflictErrors>;
  readonly resolveTarget: ThreadProcedure<z.infer<typeof resolveTargetInput>, TargetResolutionResult, ConflictErrors>;
} = {
  gitDiffSummary: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/diff/summary" }).input(diffInput).output(diffSummaryResultSchema),
  gitDiffPatch: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/diff/patch" }).input(diffInput).output(diffPatchResponseSchema),
  list: threadProcedure.route({ method: "GET", path: "/api/threads" }).input(listInput).output(z.array(threadSummarySchema)),
  rewind: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/runs/{runId}/rewind" }).input(rewindInput).output(rewindResult),
  forkFromRun: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/runs/{runId}/fork" }).input(forkInput).output(forkResult),
  launch: conflictProcedure.route({ method: "POST", path: "/api/threads/launch" }).input(launchInput).output(launchResult),
  historyImport: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/history-import" }).input(importInput).output(importStatus),
  snapshot: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}" }).input(snapshotInput).output(threadSnapshotWithHistorySchema),
  previewGitRefVerification: conflictProcedure.route({ method: "GET", path: gitVerificationPath })
    .input(gitVerificationPreview).output(gitRefVerificationTargetSchema),
  verifyGitRef: conflictProcedure.route({ method: "POST", path: gitVerificationPath })
    .input(gitVerificationInput).output(gitRefVerificationResultSchema),
  executionOutcomes: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/runs/{runId}/execution-outcomes" })
    .input(executionOutcomesInput).output(threadExecutionOutcomesSchema),
  changes: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/changes" }).input(changesInput).output(threadChangesPageSchema),
  reference: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/reference" }).input(referenceInput).output(threadReferenceResultSchema),
  send: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/send" }).input(sendInput).output(acceptSendResultSchema),
  respondRequest: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/requests/{requestId}/respond" }).input(respondInput).output(respondResult),
  setBinding: conflictProcedure.route({ method: "PATCH", path: "/api/threads/{threadId}/binding" }).input(bindingInput).output(threadSummarySchema),
  rename: conflictProcedure.route({ method: "PATCH", path: "/api/threads/{threadId}/title" }).input(renameInput).output(threadSummarySchema),
  deleteThread: conflictProcedure.route({ method: "DELETE", path: "/api/threads/{threadId}" })
    .input(lifecycleInput).output(z.object({ threadId: z.string() })),
  archive: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/archive" }).input(lifecycleInput).output(threadSummarySchema),
  restore: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/restore" }).input(lifecycleInput).output(threadSummarySchema),
  settle: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/settle" }).input(lifecycleInput).output(threadSummarySchema),
  unsettle: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/unsettle" }).input(lifecycleInput).output(threadSummarySchema),
  resumeThread: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/resume" }).input(resumeInput).output(resumeResultSchema),
  queueAction: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/inputs/{inputId}" }).input(queueInput).output(queueResult),
  cancelRun: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/runs/{runId}/cancel" }).input(cancelInput).output(cancelResult),
  previewMemberFollowUpPolicy: threadProcedure.route({ method: "POST", path: "/api/threads/{threadId}/members/{childThreadId}/follow-up-policy" }).input(followUpPolicyInput).output(memberFollowUpPolicySchema),
  readMemberFollowUpReceipt: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/members/{childThreadId}/follow-up-receipts/{commandId}" }).input(followUpReceiptInput).output(memberFollowUpReceiptSchema),
  sendFollowUp: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/follow-up" }).input(followUpInput).output(acceptSendResultSchema),
  readThreadSegment: threadProcedure.route({ method: "POST", path: "/api/threads/{threadId}/segment" }).input(segmentInput).output(threadSegmentSchema),
  boardSource: threadProcedure.route({ method: "POST", path: "/api/threads/{threadId}/board/source" }).input(boardSourceInput).output(boardQuoteSchema),
  jobs: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/jobs" }).input(boardInput).output(jobViewSchema),
  controlJob: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/jobs" }).input(jobInput).output(jobViewSchema),
  board: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/board" }).input(boardInput).output(boardViewSchema),
  respondProposal: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/board/proposals/{blockId}/respond" }).input(respondProposalInput).output(proposalResponseRecordSchema),
  listDelegations: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/delegations" }).input(listDelegationsInput).output(delegationListResponseSchema),
  listMembers: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/members" }).input(listMembersInput).output(memberDirectoryResponseSchema),
  readMemberDetail: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/members/{childThreadId}" }).input(memberInput).output(memberDetailResponseSchema),
  readMemberAccess: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/members/{childThreadId}/access" }).input(readMemberAccessInput).output(memberAccessResponseSchema),
  checkMemberReuse: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/members/{childThreadId}/reuse" }).input(memberInput).output(memberReuseEligibilitySchema),
  readDelegationResult: threadProcedure.route({ method: "GET", path: "/api/threads/{threadId}/delegations/{delegationId}/result" }).input(readDelegationResultInput).output(delegationResultViewSchema),
  cancelDelegation: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/delegations/{delegationId}/cancel" }).input(cancelDelegationInput).output(cancelDelegationResultSchema),
  interruptDelegation: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/delegations/{delegationId}/interrupt" }).input(interruptDelegationInput).output(interruptDelegationResultSchema),
  recordDelegationDisposition: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/delegations/{delegationId}/disposition" }).input(recordDelegationDispositionInput).output(delegationResultDispositionRecordSchema),
  registerDelegationDeliverables: conflictProcedure.route({ method: "POST", path: "/api/threads/{threadId}/delegations/{delegationId}/deliverables" }).input(registerDelegationDeliverablesInput).output(registerDelegationDeliverablesResultSchema),
  resolveTarget: conflictProcedure.route({ method: "POST", path: "/api/presets/resolve-target" }).input(resolveTargetInput).output(targetResolutionResultSchema),
};
