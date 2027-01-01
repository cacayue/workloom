import type { ErrorInfo, ExecutionGoal, ExecutionObservation, RuntimeRequestDecisionRecord, ThreadToolCall } from "@workloom/contracts";
import type { UsageObservation } from "../../shared/ports/runtime-stores.ts";
import {
  RUNTIME_MODES, DELIVERY_MODES, INPUT_SOURCE_KINDS, INPUT_STATUSES, QUEUE_STATES, QUEUE_PAUSE_REASONS,
  ACTIVE_RUN_STATUSES, RUN_STATUSES, ATTEMPT_DISPATCH_KINDS, DISPATCH_LOSS_REASONS, NATIVE_TERMINAL_OUTCOMES, CANCEL_DELIVERIES,
} from "@workloom/contracts";
import type { BoardWrite, BoardBlock, AgentPreset, AttemptUsage, DelegationResultMeta, ExecutionAdoptionRecord, ExecutionMentionMarkerEntry, MainPresetInput, PresetSourceVersion, PromptFragment, ThreadBinding, ThreadInput, FirstExecutionContext } from "@workloom/contracts";
import { sql } from "drizzle-orm";
import { type AnySQLiteColumn, check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { DELEGATION_STATUSES, DELEGATION_CLEANUP_STATES, type FrozenDelegationAdoptionSnapshot } from "../../shared/ports/delegations.ts";
import type { HandoffInput, HandoffReceipt, HandoffReference } from "../../shared/ports/handoff.ts";

export const usageObservations = sqliteTable("usage_observations", {
  id: integer("id").primaryKey(),
  attemptId: text("attempt_id").notNull().references((): AnySQLiteColumn => attempts.id, { onDelete: "cascade" }),
  session: text("session").notNull(),
  turn: text("turn").notNull(),
  at: text("at").notNull(),
  kind: text("kind").$type<UsageObservation["kind"]>().notNull(),
  // Pre-identity observations keep null provenance; a generated id cannot prove native delivery.
  source: text("source").$type<UsageObservation["source"]>(),
  eventId: text("event_id"),
  scope: text("scope").$type<UsageObservation["scope"]>(),
  actualModel: text("actual_model"),
  reason: text("reason").$type<NonNullable<UsageObservation["reason"]>>(),
  baseline: text("baseline", { mode: "json" }).$type<UsageObservation["counters"]>(),
  last: text("last", { mode: "json" }).$type<UsageObservation["counters"]>(),
  counters: text("counters", { mode: "json" }).$type<UsageObservation["counters"]>(),
  usage: text("usage", { mode: "json" }).$type<AttemptUsage & Pick<UsageObservation, "sessionCost">>().notNull(),
}, t => [
  index("usage_by_attempt").on(t.attemptId, t.id),
  uniqueIndex("usage_delivery").on(t.attemptId, t.session, t.source, t.eventId),
]);

export const conversationArchiveIdentity = sqliteTable("conversation_archive_identity", {
  id: integer("id").primaryKey(),
  storeId: text("store_id").notNull(),
}, t => [check("single_archive", sql`${t.id} = 1`)]);

export const conversationImportBlocks = sqliteTable("conversation_import_blocks", {
  key: text("key").primaryKey(),
});

export const conversationImports = sqliteTable("conversation_imports", {
  id: text("id").primaryKey(),
  threadId: text("thread_id").notNull().references((): AnySQLiteColumn => threads.id, { onDelete: "cascade" }),
  instanceId: text("instance_id").notNull(),
  providerThreadId: text("provider_thread_id").notNull(),
  projectId: text("project_id"),
  external: integer("external", { mode: "boolean" }).notNull(),
  state: text("state", { enum: ["pending", "reading", "paused", "failed", "completed", "rolled_back"] }).notNull(),
  issue: text("issue"),
  imported: integer("imported").notNull().default(0),
  conflicts: integer("conflicts").notNull().default(0),
}, t => [index("conversation_import_thread").on(t.threadId, t.instanceId, t.providerThreadId)]);

// Explicitly selected external history has no local Attempt. It must never create execution or billing facts.
export const externalMessages = sqliteTable("external_messages", {
  batch: text("batch").notNull().references(() => conversationImports.id, { onDelete: "cascade" }),
  id: text("id").notNull(),
  turn: text("turn").notNull(),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  stage: text("stage", { enum: ["plan", "process", "answer", "unknown"] }).notNull(),
  complete: integer("complete", { mode: "boolean" }).notNull(),
  body: text("body").notNull(),
  capturedAt: text("captured_at").notNull(),
}, t => [primaryKey({ columns: [t.batch, t.id] })]);

export const conversationTools = sqliteTable("conversation_tools", {
  summary: text("summary", { mode: "json" }).$type<Pick<ThreadToolCall, "actionKind" | "title" | "detail" | "readRecovered">>(),
  importBatch: text("import_batch"),
  attemptId: text("attempt_id").notNull().references((): AnySQLiteColumn => attempts.id, { onDelete: "cascade" }),
  toolId: text("tool_id").notNull(),
  turn: text("turn").notNull(),
  name: text("name").notNull(),
  status: text("status", { enum: ["running", "completed", "failed", "declined"] }).notNull(),
}, t => [primaryKey({ columns: [t.attemptId, t.toolId] })]);

export const executionToolVersions = sqliteTable("execution_tool_versions", {
  attemptId: text("attempt_id").notNull(),
  toolId: text("tool_id").notNull(),
  recordedSeq: integer("recorded_seq").notNull(),
  turn: text("turn").notNull(),
  name: text("name").notNull(),
  status: text("status").$type<ThreadToolCall["status"]>().notNull(),
  summary: text("summary", { mode: "json" }).$type<Pick<ThreadToolCall, "actionKind" | "title" | "detail" | "readRecovered">>(),
  importBatch: text("import_batch"),
  captured: integer("captured").notNull(),
}, t => [
  primaryKey({ columns: [t.attemptId, t.toolId, t.recordedSeq] }),
  foreignKey({ columns: [t.attemptId, t.toolId], foreignColumns: [conversationTools.attemptId, conversationTools.toolId] }).onDelete("cascade"),
]);

export const executionOutcomeGoals = sqliteTable("execution_outcome_goals", {
  attemptId: text("attempt_id").notNull().references((): AnySQLiteColumn => attempts.id, { onDelete: "cascade" }),
  goalId: text("goal_id").notNull(),
  targetVersion: integer("target_version").notNull(),
  importBatch: text("import_batch").references(() => conversationImports.id, { onDelete: "cascade" }),
  recordedSeq: integer("recorded_seq").notNull(),
  payload: text("payload", { mode: "json" }).$type<ExecutionGoal>().notNull(),
}, t => [
  primaryKey({ columns: [t.goalId, t.targetVersion] }),
  index("execution_goals_attempt").on(t.attemptId, t.recordedSeq),
  index("execution_goals_import").on(t.importBatch),
]);

export const executionOutcomeEvidence = sqliteTable("execution_outcome_evidence", {
  evidenceId: text("evidence_id").primaryKey().notNull(),
  goalId: text("goal_id").notNull(),
  targetVersion: integer("target_version").notNull(),
  recordedSeq: integer("recorded_seq").notNull(),
  payload: text("payload", { mode: "json" }).$type<ExecutionObservation>().notNull(),
}, t => [
  foreignKey({ columns: [t.goalId, t.targetVersion], foreignColumns: [executionOutcomeGoals.goalId, executionOutcomeGoals.targetVersion] }).onDelete("cascade"),
  index("execution_evidence_goal").on(t.goalId, t.targetVersion, t.recordedSeq),
]);

export const executionJournalGuard = sqliteTable("execution_journal_guard", {
  id: integer("id").primaryKey(),
}, t => [check("execution_journal_single_writer", sql`${t.id}=1`)]);

export const conversationDeletions = sqliteTable("conversation_deletions", {
  threadId: text("thread_id").primaryKey(),
  state: text("state", { enum: ["cleaning", "deleted"] }).notNull(),
  at: text("at").notNull(),
});

export const conversationMessages = sqliteTable("conversation_messages", {
  importBatch: text("import_batch"),
  importedVersion: integer("imported_version"),
  orderSeq: integer("order_seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  threadId: text("thread_id").notNull().references((): AnySQLiteColumn => threads.id, { onDelete: "cascade" }),
  attemptId: text("attempt_id").notNull().references((): AnySQLiteColumn => attempts.id, { onDelete: "cascade" }),
  turn: text("turn").notNull(),
  nativeId: text("native_id").notNull(),
  kind: text("kind", { enum: ["plan", "process", "answer", "unknown"] }).notNull(),
  integrity: text("integrity", { enum: ["partial", "confirmed", "conflict"] }).notNull(),
  source: text("source", { enum: ["live", "weak-live", "import", "weak-import"] }).notNull(),
  version: integer("version").notNull(),
  body: text("body").notNull(),
  startedAt: text("started_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, t => [index("conversation_attempt").on(t.attemptId, t.startedAt, t.id),
  index("conversation_thread").on(t.threadId, t.startedAt, t.id)]);

export const projects = sqliteTable("projects", {
  id: text("id").notNull().primaryKey(),
  name: text("name").notNull(),
  workspaceRoot: text("workspace_root").notNull().unique(),
  repositoryIdentity: text("repository_identity"),
  directoryIdentity: text("directory_identity"),
  status: text("status", { enum: ["active", "archived"] }).notNull(),
}, () => [
  check("project_status", sql`status IN ('active', 'archived')`),
]);

export const worktreeSlots = sqliteTable("worktree_slots", {
  id: text("id").notNull().primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  checkoutPath: text("checkout_path").notNull(),
  readonly: integer("readonly", { mode: "boolean" }).notNull(),
}, (t) => [
  check("slot_readonly", sql`readonly IN (0, 1)`),
  uniqueIndex("slot_project_checkout").on(t.projectId, t.checkoutPath),
]);

export const threads = sqliteTable("threads", {
  id: text("id").notNull().primaryKey(),
  projectId: text("project_id"),
  worktreeId: text("worktree_id"),
  parentThreadId: text("parent_thread_id"),
  collaborationEnabled: integer("collaboration_enabled", { mode: "boolean" }).notNull().default(false),
  readOnly: integer("read_only", { mode: "boolean" }).notNull().default(false),
  title: text("title").notNull(),
  queueState: text("queue_state", { enum: QUEUE_STATES }).notNull().default("active"),
  queuePauseReason: text("queue_pause_reason", { enum: QUEUE_PAUSE_REASONS }),
  archivedAt: text("archived_at"),
  settledAt: text("settled_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  check("threads_key_present", sql`id IS NOT NULL`),
  check("thread_read_only", sql`read_only IN (0, 1)`),
  check("queue_flow", sql`queue_state IN ('active','paused') AND (queue_pause_reason IS NULL OR (queue_state = 'paused' AND queue_pause_reason IN ('user_stop','preflight_failed')))`),
  check("thread_scope", sql`project_id IS NOT NULL OR worktree_id IS NULL`),
  index("threads_visible_list").on(sql`updated_at DESC`, sql`id DESC`).where(sql`archived_at IS NULL`),
  index("threads_list").on(t.settledAt, sql`updated_at DESC`, sql`id DESC`),
  index("threads_parent").on(t.parentThreadId).where(sql`parent_thread_id IS NOT NULL`),
]);

export const threadProviderBindings = sqliteTable("thread_provider_bindings", {
  threadId: text("thread_id").notNull().references(() => threads.id),
  instanceId: text("instance_id").notNull(),
  providerThreadId: text("provider_thread_id").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.threadId, t.instanceId] }),
]);

export const threadInputs = sqliteTable("thread_inputs", {
  retryOfInputId: text("retry_of_input_id"),
  id: text("id").primaryKey().notNull(),
  threadId: text("thread_id").notNull().references(() => threads.id),
  sourceKind: text("source_kind", { enum: INPUT_SOURCE_KINDS }).notNull(),
  continuationJson: text("continuation_json", { mode: "json" }).$type<NonNullable<ThreadInput["continuation"]>>(),
  delegationId: text("delegation_id"),
  delegationMetaJson: text("delegation_meta_json", { mode: "json" }).$type<DelegationResultMeta[]>(),
  deliveryMode: text("delivery_mode", { enum: DELIVERY_MODES }).notNull(),
  status: text("status", { enum: INPUT_STATUSES }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  position: integer("position").notNull(),
  prompt: text("prompt").notNull(),
  selectionJson: text("selection_json", { mode: "json" }).$type<ThreadInput["selection"]>(),
  policyJson: text("policy_json", { mode: "json" }).$type<ThreadInput["policy"]>(),
  referencesJson: text("references_json", { mode: "json" }).$type<NonNullable<ThreadInput["references"]>>(),
  promptFragmentsJson: text("prompt_fragments_json", { mode: "json" }).$type<readonly PromptFragment[]>(),
  executionMentionsJson: text("execution_mentions_json", { mode: "json" }).$type<readonly ExecutionMentionMarkerEntry[]>(),
  mainPresetJson: text("main_preset_json", { mode: "json" }).$type<MainPresetInput>(),
  attachmentsJson: text("attachments_json", { mode: "json" }).$type<ThreadInput["attachments"]>().notNull(),
  targetRunId: text("target_run_id").references((): AnySQLiteColumn => runs.id),
  expectedBindingJson: text("expected_binding_json", { mode: "json" }).$type<(ThreadBinding & { readonly checkoutRoot?: string }) | null>(),
  lastPreflightErrorJson: text("last_preflight_error_json", { mode: "json" }).$type<ThreadInput["lastPreflightError"]>(),
}, t => [
  index("thread_input_queue").on(t.threadId, t.status, t.position, t.createdAt, t.id),
  index("queued_delegation_results").on(t.threadId, t.position).where(sql`source_kind = 'delegation_result' AND status = 'queued'`),
  check("input_status", sql`status IN ('queued','dispatched','cancelled')`),
  check("input_mode", sql`delivery_mode IN ('auto','steer','queue')`),
  check("input_source", sql`(source_kind = 'user' AND continuation_json IS NULL AND delegation_id IS NULL AND delegation_meta_json IS NULL) OR (source_kind = 'continuation' AND continuation_json IS NOT NULL AND delegation_id IS NULL AND delegation_meta_json IS NULL) OR (source_kind = 'delegation_result' AND continuation_json IS NULL AND delegation_id IS NOT NULL AND delegation_meta_json IS NOT NULL AND delivery_mode = 'queue')`),
]);

const activeRun = sql`status IN (${sql.join(ACTIVE_RUN_STATUSES.map(status => sql`${status}`), sql`, `)})`.inlineParams();

export const runs = sqliteTable("runs", {
  sharedCheckout: integer("shared_checkout", { mode: "boolean" }).notNull().default(false),
  rewoundAt: text("rewound_at"),
  inputId: text("input_id").notNull().references(() => threadInputs.id),
  id: text("id").notNull().primaryKey(),
  threadId: text("thread_id").notNull().references(() => threads.id),
  status: text("status", { enum: RUN_STATUSES }).notNull(),
  firstContextJson: text("first_context_json", { mode: "json" }).$type<FirstExecutionContext>().notNull(),
  continuationRuntimeMode: text("continuation_runtime_mode", { enum: ["approval-required", "blocked"] }),
  createdAt: text("created_at").notNull(),
  startedAt: text("started_at"),
  finishedAt: text("finished_at"),
  resultJson: text("result_json"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  errorParamsJson: text("error_params_json", { mode: "json" }).$type<NonNullable<ErrorInfo["params"]>>(),
  awaitingRequest: integer("awaiting_request", { mode: "boolean" }).notNull().default(false),
}, (t) => [
  check("runs_key_present", sql`id IS NOT NULL`),
  check("run_status", sql`status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')`),
  check("run_started", sql`(status = 'queued' AND started_at IS NULL) OR (status IN ('running', 'succeeded') AND started_at IS NOT NULL) OR status IN ('failed', 'cancelled')`),
  check("run_finished", sql`(${activeRun}) = (finished_at IS NULL)`),
  check("run_result", sql`result_json IS NULL OR status = 'succeeded'`),
  check("run_error", sql`(status = 'failed' AND error_message IS NOT NULL) OR (status != 'failed' AND error_code IS NULL AND error_message IS NULL)`),
  check("run_awaiting_request", sql`awaiting_request IN (0, 1) AND (${activeRun} OR awaiting_request = 0)`),
  index("runs_thread_created").on(t.threadId, t.createdAt, t.id),
  uniqueIndex("runs_active_thread").on(t.threadId).where(activeRun),
]);

export const commandReceipts = sqliteTable("command_receipts", {
  scope: text("scope").notNull(),
  commandId: text("command_id").notNull(),
  threadId: text("thread_id").notNull().references(() => threads.id),
  inputId: text("input_id").notNull().references(() => threadInputs.id),
  payloadHash: text("payload_hash").notNull(),
  runId: text("run_id").references(() => runs.id),
  createdAt: text("created_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.scope, t.commandId] }),
]);

// These two commands need receipts before an input or a Run may exist.
export const recoveryCommandReceipts = sqliteTable("recovery_command_receipts", {
  scope: text("scope").notNull(),
  commandId: text("command_id").notNull(),
  threadId: text("thread_id"),
  payload: text("payload"),
  result: text("result", { mode: "json" }),
}, t => [
  primaryKey({ columns: [t.scope, t.commandId] }),
  index("recovery_command_owner").on(t.threadId),
]);

export const attempts = sqliteTable("attempts", {
  id: text("id").notNull().primaryKey(),
  runId: text("run_id").notNull().references(() => runs.id),
  instanceId: text("instance_id").notNull(),
  dispatchedAt: text("dispatched_at").notNull(),
  dispatchKind: text("dispatch_kind", { enum: ATTEMPT_DISPATCH_KINDS }).notNull(),
  dispatchDecidedAt: text("dispatch_decided_at"),
  dispatchErrorCode: text("dispatch_error_code"),
  dispatchErrorMessage: text("dispatch_error_message"),
  dispatchErrorParamsJson: text("dispatch_error_params_json", { mode: "json" }).$type<NonNullable<ErrorInfo["params"]>>(),
  lossReason: text("loss_reason", { enum: DISPATCH_LOSS_REASONS }),
  lostAt: text("lost_at"),
  providerThreadId: text("provider_thread_id").notNull(),
  providerSessionId: text("provider_session_id").notNull(),
  correlationKey: text("correlation_key"),
  providerTurnId: text("provider_turn_id"),
  nativeStartedAt: text("native_started_at"),
  nativeOutcome: text("native_outcome", { enum: NATIVE_TERMINAL_OUTCOMES }),
  nativeTerminalObservedAt: text("native_terminal_observed_at"),
  nativeEndedAt: text("native_ended_at"),
  nativeErrorCode: text("native_error_code"),
  nativeErrorMessage: text("native_error_message"),
  cancelRequestedAt: text("cancel_requested_at"),
  cancelDelivery: text("cancel_delivery", { enum: CANCEL_DELIVERIES }),
  usageJson: text("usage_json", { mode: "json" }).$type<AttemptUsage>(),
}, (t) => [
  check("attempts_key_present", sql`id IS NOT NULL`),
  index("attempts_run_dispatched").on(t.runId, t.dispatchedAt, t.id),
  check("dispatch_kind_valid", sql`dispatch_kind IN ('possiblyDelivered', 'notSent', 'rejected')`),
  check("loss_reason_valid", sql`loss_reason IN ('ackLost', 'streamLost', 'hostRestart')`),
  check("loss_pair", sql`(loss_reason IS NULL) = (lost_at IS NULL)`),
  check("cancel_evidence", sql`(cancel_requested_at IS NULL) = (cancel_delivery IS NULL) AND cancel_delivery IN ('pending', 'acknowledged', 'rejected', 'unconfirmed')`),
  check("dispatch_evidence", sql`(dispatch_kind = 'possiblyDelivered' AND dispatch_decided_at IS NULL AND dispatch_error_code IS NULL AND dispatch_error_message IS NULL) OR (dispatch_kind IN ('notSent', 'rejected') AND dispatch_decided_at IS NOT NULL AND dispatch_error_message IS NOT NULL AND lost_at IS NULL AND provider_turn_id IS NULL)`),
  check("native_turn", sql`provider_turn_id IS NOT NULL OR (native_started_at IS NULL AND native_outcome IS NULL)`),
  check("native_outcome_valid", sql`native_outcome IN ('completed', 'failed', 'cancelled', 'interrupted')`),
  check("terminal_pair", sql`(native_outcome IS NULL) = (native_terminal_observed_at IS NULL)`),
  check("native_end", sql`native_ended_at IS NULL OR native_outcome IS NOT NULL`),
  check("native_error", sql`(native_error_code IS NULL AND native_error_message IS NULL) OR (native_outcome IS 'failed' AND native_error_message IS NOT NULL)`),
]);

// Attempt owns the immutable Run, thread and Provider session. Only a definite refusal releases the key.
export const forkIntents = sqliteTable("fork_intents", {
  targetId: text("target_id").primaryKey().notNull(),
  sourceId: text("source_id").notNull(),
  runId: text("run_id").notNull(),
  attemptId: text("attempt_id").notNull().references(() => attempts.id, { onDelete: "cascade" }),
  instanceId: text("instance_id").notNull(),
  driver: text("driver").notNull(),
  providerThreadId: text("provider_thread_id").notNull(),
  turnId: text("turn_id").notNull(),
  maxEventRowId: integer("max_event_row_id").notNull(),
  failure: text("failure", { enum: ["notSent", "rejected", "unsupported"] }),
  nativeId: text("native_id"),
  recordedAt: text("recorded_at"),
}, t => [index("fork_source").on(t.sourceId, t.runId)]);

export const requestAnswers = sqliteTable("request_answers", {
  id: integer("id").primaryKey(),
  attemptId: text("attempt_id").notNull().references(() => attempts.id, { onDelete: "cascade" }),
  requestId: text("request_id").notNull(),
  kind: text("kind", { enum: ["approval", "user_input"] }).notNull(),
  parentRunId: text("parent_run_id"),
  startedAt: text("started_at").notNull(),
  state: text("state", { enum: ["unconfirmed", "auditPending", "recorded", "notSent", "rejected"] }).notNull(),
  pendingAudit: text("pending_audit", { mode: "json" }).$type<RuntimeRequestDecisionRecord>(),
}, t => [
  uniqueIndex("request_answer_claim").on(t.attemptId, t.requestId).where(sql`state NOT IN ('notSent', 'rejected')`),
  index("request_answer_recovery").on(t.state, t.attemptId).where(sql`state IN ('unconfirmed', 'auditPending')`),
  check("request_answer_actor", sql`kind = 'user_input' OR (kind = 'approval' AND parent_run_id IS NULL)`),
  check("request_answer_state", sql`state IN ('unconfirmed', 'auditPending', 'recorded', 'notSent', 'rejected') AND (state = 'auditPending') = (pending_audit IS NOT NULL)`),
]);

export const threadClocks = sqliteTable("thread_clocks", {
  threadId: text("thread_id").primaryKey().references(() => threads.id, { onDelete: "cascade" }),
  highWater: integer("high_water").notNull(),
});

export const continuityAnchors = sqliteTable("continuity_anchors", {
  threadId: text("thread_id").notNull().references(() => threads.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  subjectId: text("subject_id").notNull(),
  version: integer("version").notNull(),
  firstSeq: integer("first_seq"),
  lastSeq: integer("last_seq").notNull(),
  steerSeq: integer("steer_seq"),
}, t => [primaryKey({ columns: [t.threadId, t.kind, t.subjectId] })]);

export const continuityFacts = sqliteTable("continuity_facts", {
  threadId: text("thread_id").notNull().references(() => threads.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  version: integer("version").notNull(),
  createdAt: text("created_at").notNull(),
  basisJson: text("basis_json").notNull(),
}, t => [primaryKey({ columns: [t.threadId, t.seq] })]);

export const threadEvents = sqliteTable("thread_events", {
  threadId: text("thread_id").notNull().references(() => threads.id),
  seq: integer("seq").notNull(),
  eventType: text("event_type").notNull(),
  runId: text("run_id").references(() => runs.id),
  attemptId: text("attempt_id").references(() => attempts.id),
  payloadJson: text("payload_json").notNull(),
  createdAt: text("created_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.threadId, t.seq] }),
]);

export const delegations = sqliteTable("delegations", {
  historyVersion: integer("history_version"),
  id: text("id").notNull().primaryKey(),
  parentThreadId: text("parent_thread_id").notNull().references(() => threads.id),
  parentRunId: text("parent_run_id").notNull().references(() => runs.id),
  shortHandle: text("short_handle").notNull(),
  requestKey: text("request_key").notNull(),
  payloadHash: text("payload_hash").notNull(),
  depth: integer("depth").notNull(),
  role: text("role"),
  title: text("title"),
  requestedTargetJson: text("requested_target_json").notNull(),
  actualTargetJson: text("actual_target_json"),
  presetSourceJson: text("preset_source_json", { mode: "json" }).$type<PresetSourceVersion>(),
  adoptionSnapshotJson: text("adoption_snapshot_json", { mode: "json" }).$type<FrozenDelegationAdoptionSnapshot>(),
  adoptionSettledJson: text("adoption_settled_json", { mode: "json" }).$type<ExecutionAdoptionRecord>(),
  followUpInputId: text("follow_up_input_id").references(() => threadInputs.id),
  runtimeMode: text("runtime_mode", { enum: RUNTIME_MODES }).notNull().default("read-only"),
  childThreadId: text("child_thread_id").notNull().references(() => threads.id),
  boundRunId: text("bound_run_id").references(() => runs.id),
  boundAttemptId: text("bound_attempt_id").references(() => attempts.id),
  status: text("status", { enum: DELEGATION_STATUSES }).notNull(),
  resultBody: text("result_body"),
  readByRunId: text("read_by_run_id").references(() => runs.id),
  resultRefJson: text("result_ref_json"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  cancelRequestedAt: text("cancel_requested_at"),
  cleanupState: text("cleanup_state", { enum: DELEGATION_CLEANUP_STATES }).notNull().default("none"),
  notifiedInputId: text("notified_input_id").references(() => threadInputs.id),
  readAt: text("read_at"),
  consumedByRunId: text("consumed_by_run_id").references(() => runs.id),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  settledAt: text("settled_at"),
}, (t) => [
  uniqueIndex("delegations_parent_handle").on(t.parentThreadId, t.shortHandle),
  uniqueIndex("delegations_parent_request").on(t.parentThreadId, t.requestKey),
  uniqueIndex("delegations_follow_up_input").on(t.followUpInputId),
  index("delegations_child_thread").on(t.childThreadId),
  index("delegations_parent_status").on(t.parentThreadId, t.status),
  check("delegation_depth", sql`depth = 1`),
  check("delegation_status", sql`status IN ('queued','starting','running','blocked','recovering','awaiting_restart_continuation','completed','failed','child_exited','interrupted','cancelled')`),
  check("delegation_cleanup_state", sql`cleanup_state IN ('none','pending','done')`),
]);

export const delegationHistory = sqliteTable("delegation_history", {
  parentAttemptId: text("parent_attempt_id"),
  readKey: text("read_key"),
  version: integer("version").notNull().default(1),
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  delegationId: text("delegation_id").notNull().references(() => delegations.id, { onDelete: "cascade" }),
  boundRunId: text("bound_run_id"),
  boundAttemptId: text("bound_attempt_id"),
  kind: text("kind", { enum: ["read", "consume", "question", "result"] }).notNull(),
  at: text("at").notNull(),
  parentRunId: text("parent_run_id"),
  inputId: text("input_id"),
  claimedAt: text("claimed_at"),
  endedAt: text("ended_at"),
  reason: text("reason", { enum: ["consumed", "transferred", "cancelled", "invalidated"] }),
}, t => [
  uniqueIndex("delegation_history_replay").on(t.delegationId, t.readKey),
  index("delegation_history_result").on(t.delegationId, t.seq),
  index("delegation_history_batch").on(t.inputId, t.endedAt),
]);

export const delegationAuditEvents = sqliteTable("delegation_audit_events", {
  id: text("id").notNull().primaryKey(),
  delegationId: text("delegation_id").notNull().references(() => delegations.id),
  eventKind: text("event_kind").notNull(),
  runId: text("run_id"),
  attemptId: text("attempt_id"),
  payloadJson: text("payload_json").notNull(),
  createdAt: text("created_at").notNull(),
}, (t) => [
  index("delegation_audit_by_delegation").on(t.delegationId, t.createdAt, t.id),
]);

export const agentPresets = sqliteTable("agent_presets", {
  runtimeMode: text("runtime_mode", { enum: RUNTIME_MODES }),
  runtimeModeReselectionRequired: integer("runtime_mode_reselection_required", { mode: "boolean" }).notNull().default(false),
  id: text("id").notNull().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  instanceId: text("instance_id").notNull(),
  model: text("model").notNull(),
  optionsJson: text("options_json", { mode: "json" }).$type<AgentPreset["selection"]["options"]>(),
  skillsJson: text("skills_json", { mode: "json" }).$type<AgentPreset["skills"]>(),
  prompt: text("prompt"),
  refsJson: text("refs_json", { mode: "json" }).$type<AgentPreset["refs"]>(),
  projectId: text("project_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  check("agent_presets_key_present", sql`id IS NOT NULL AND length(id) > 0`),
  check("agent_presets_name_nonblank", sql`length(trim(name, ' ' || char(9) || char(10) || char(13))) > 0`),
  check("agent_presets_instance_nonblank", sql`length(trim(instance_id, ' ' || char(9) || char(10) || char(13))) > 0`),
  check("agent_presets_model_nonblank", sql`length(trim(model, ' ' || char(9) || char(10) || char(13))) > 0`),
  index("agent_presets_project_name").on(t.projectId, t.name, t.id),
]);

export const crews = sqliteTable("crews", {
  id: text("id").notNull().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  presetIdsJson: text("preset_ids_json", { mode: "json" }).$type<string[]>().notNull(),
  projectId: text("project_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  check("crews_key_present", sql`id IS NOT NULL AND length(id) > 0`),
  check("crews_name_nonblank", sql`length(trim(name, ' ' || char(9) || char(10) || char(13))) > 0`),
  index("crews_project_name").on(t.projectId, t.name, t.id),
]);

// One append-only ledger per root. The unique request and block keys fence replays and stale writes.
export const boardRevisions = sqliteTable("board_revisions", {
  rootId: text("root_id").notNull().references(() => threads.id, { onDelete: "cascade" }),
  cursor: integer("cursor").notNull(),
  blockId: text("block_id").notNull(),
  revision: integer("revision").notNull(),
  authorThreadId: text("author_thread_id").notNull(),
  requestKey: text("request_key").notNull(),
  request: text("request", { mode: "json" }).$type<BoardWrite>().notNull(),
  block: text("block", { mode: "json" }).$type<BoardBlock>().notNull(),
}, t => [
  primaryKey({ columns: [t.rootId, t.cursor] }),
  uniqueIndex("board_revision").on(t.rootId, t.blockId, t.revision),
  uniqueIndex("board_request").on(t.rootId, t.authorThreadId, t.requestKey),
  check("board_version_positive", sql`cursor > 0 AND revision > 0`),
]);

// A membership change advances the Board cursor without writing a block revision.
export const boardAccessCursors = sqliteTable("board_access_cursors", {
  rootId: text("root_id").notNull().primaryKey().references(() => threads.id, { onDelete: "cascade" }),
  cursor: integer("cursor").notNull(),
}, () => [check("board_access_cursor_positive", sql`cursor > 0`)]);

export const conversationInsightSamples = sqliteTable("conversation_insight_samples", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  threadId: text("thread_id").notNull().references(() => threads.id, { onDelete: "cascade" }),
  instanceId: text("instance_id").notNull(),
  sourceKey: text("source_key").notNull(),
  generation: text("generation").notNull(),
  sourceSeq: integer("source_seq").notNull(),
  kind: text("kind", { enum: ["usage", "window", "compaction"] }).notNull(),
  receivedAt: integer("received_at").notNull(),
  payload: text("payload").notNull(),
}, t => [
  uniqueIndex("conversation_insight_source").on(t.threadId, t.instanceId, t.sourceKey),
  index("conversation_insight_thread_seq").on(t.threadId, t.seq),
  index("conversation_insight_window").on(t.threadId, t.kind, t.seq),
  index("conversation_insight_generation").on(t.threadId, t.generation, t.kind, t.sourceSeq),
  index("conversation_insight_retention").on(t.receivedAt),
]);

export const conversationInsightGaps = sqliteTable("conversation_insight_gaps", {
  threadId: text("thread_id").primaryKey().references(() => threads.id, { onDelete: "cascade" }),
  loss: integer("loss", { mode: "boolean" }).notNull().default(false),
  pruned: integer("pruned", { mode: "boolean" }).notNull().default(false),
});

export const conversationHandoffs = sqliteTable("conversation_handoffs", {
  id: text("id").primaryKey().notNull(),
  sourceAttemptId: text("source_attempt_id").notNull().references(() => attempts.id, { onDelete: "cascade" }),
  targetAttemptId: text("target_attempt_id").notNull().references(() => attempts.id, { onDelete: "cascade" }),
  mode: text("mode", { enum: ["summary", "delta"] }).notNull(),
  at: text("at").notNull(),
  result: text("result", { enum: ["sent", "failed", "unknown"] }).notNull(),
  failureReason: text("failure_reason").$type<HandoffInput["failureReason"]>(),
  sources: text("sources", { mode: "json" }).$type<readonly HandoffReference[]>().notNull(),
  receipts: text("receipts", { mode: "json" }).$type<readonly HandoffReceipt[]>().notNull(),
}, t => [
  index("conversation_handoff_source").on(t.sourceAttemptId),
  index("conversation_handoff_target").on(t.targetAttemptId, t.at, t.id),
]);
