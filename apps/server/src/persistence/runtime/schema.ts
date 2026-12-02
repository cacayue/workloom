import { TIMELINE_ITEM_KINDS, type FirstExecutionContext } from "@workloom/contracts";
import { sql } from "drizzle-orm";
import { type AnySQLiteColumn, check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").notNull().primaryKey(),
  name: text("name").notNull(),
  workspaceRoot: text("workspace_root").notNull().unique(),
  repositoryIdentity: text("repository_identity"),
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
  title: text("title").notNull(),
  settledAt: text("settled_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  check("threads_key_present", sql`id IS NOT NULL`),
  check("thread_scope", sql`project_id IS NOT NULL OR worktree_id IS NULL`),
  index("threads_list").on(t.settledAt, sql`updated_at DESC`, sql`id DESC`),
]);

export const threadProviderBindings = sqliteTable("thread_provider_bindings", {
  threadId: text("thread_id").notNull().references(() => threads.id),
  instanceId: text("instance_id").notNull(),
  providerThreadId: text("provider_thread_id").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.threadId, t.instanceId] }),
]);

export const runs = sqliteTable("runs", {
  restartContinuationOfRunId: text("restart_continuation_of_run_id").references((): AnySQLiteColumn => runs.id),
  id: text("id").notNull().primaryKey(),
  threadId: text("thread_id").notNull().references(() => threads.id),
  status: text("status", { enum: ["queued", "running", "succeeded", "failed", "cancelled"] }).notNull(),
  firstContextJson: text("first_context_json", { mode: "json" }).$type<FirstExecutionContext>().notNull(),
  createdAt: text("created_at").notNull(),
  startedAt: text("started_at"),
  finishedAt: text("finished_at"),
  resultJson: text("result_json"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
}, (t) => [
  check("runs_key_present", sql`id IS NOT NULL`),
  check("run_status", sql`status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')`),
  check("run_started", sql`(status = 'queued' AND started_at IS NULL) OR (status IN ('running', 'succeeded') AND started_at IS NOT NULL) OR status IN ('failed', 'cancelled')`),
  check("run_finished", sql`(status IN ('queued', 'running')) = (finished_at IS NULL)`),
  check("run_result", sql`result_json IS NULL OR status = 'succeeded'`),
  check("run_error", sql`(status = 'failed' AND error_message IS NOT NULL) OR (status != 'failed' AND error_code IS NULL AND error_message IS NULL)`),
  index("runs_thread_created").on(t.threadId, t.createdAt, t.id),
  uniqueIndex("runs_active_thread").on(t.threadId).where(sql`status IN ('queued', 'running')`),
]);

export const commandReceipts = sqliteTable("command_receipts", {
  scope: text("scope").notNull(),
  commandId: text("command_id").notNull(),
  threadId: text("thread_id").notNull().references(() => threads.id),
  payloadHash: text("payload_hash").notNull(),
  runId: text("run_id").notNull().references(() => runs.id),
  createdAt: text("created_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.scope, t.commandId] }),
]);

export const attempts = sqliteTable("attempts", {
  id: text("id").notNull().primaryKey(),
  runId: text("run_id").notNull().references(() => runs.id),
  instanceId: text("instance_id").notNull(),
  dispatchedAt: text("dispatched_at").notNull(),
  dispatchKind: text("dispatch_kind", { enum: ["possiblyDelivered", "notSent", "rejected"] }).notNull(),
  dispatchDecidedAt: text("dispatch_decided_at"),
  dispatchErrorCode: text("dispatch_error_code"),
  dispatchErrorMessage: text("dispatch_error_message"),
  lossReason: text("loss_reason", { enum: ["ackLost", "streamLost", "hostRestart"] }),
  lostAt: text("lost_at"),
  providerThreadId: text("provider_thread_id").notNull(),
  providerSessionId: text("provider_session_id").notNull(),
  correlationKey: text("correlation_key"),
  providerTurnId: text("provider_turn_id"),
  nativeStartedAt: text("native_started_at"),
  nativeOutcome: text("native_outcome", { enum: ["completed", "failed", "cancelled", "interrupted"] }),
  nativeTerminalObservedAt: text("native_terminal_observed_at"),
  nativeEndedAt: text("native_ended_at"),
  nativeErrorCode: text("native_error_code"),
  nativeErrorMessage: text("native_error_message"),
  releasedAt: text("released_at"),
  releasedBy: text("released_by"),
  cancelRequestedAt: text("cancel_requested_at"),
  cancelDelivery: text("cancel_delivery", { enum: ["pending", "acknowledged", "rejected", "unconfirmed"] }),
}, (t) => [
  check("attempts_key_present", sql`id IS NOT NULL`),
  index("attempts_run_dispatched").on(t.runId, t.dispatchedAt, t.id),
  check("dispatch_kind_valid", sql`dispatch_kind IN ('possiblyDelivered', 'notSent', 'rejected')`),
  check("loss_reason_valid", sql`loss_reason IN ('ackLost', 'streamLost', 'hostRestart')`),
  check("loss_pair", sql`(loss_reason IS NULL) = (lost_at IS NULL)`),
  check("cancel_evidence", sql`(cancel_requested_at IS NULL) = (cancel_delivery IS NULL) AND cancel_delivery IN ('pending', 'acknowledged', 'rejected', 'unconfirmed')`),
  check("release_pair", sql`(released_at IS NULL) = (released_by IS NULL)`),
  check("release_after_loss", sql`released_at IS NULL OR lost_at IS NOT NULL`),
  check("dispatch_evidence", sql`(dispatch_kind = 'possiblyDelivered' AND dispatch_decided_at IS NULL AND dispatch_error_code IS NULL AND dispatch_error_message IS NULL) OR (dispatch_kind IN ('notSent', 'rejected') AND dispatch_decided_at IS NOT NULL AND dispatch_error_message IS NOT NULL AND lost_at IS NULL AND provider_turn_id IS NULL)`),
  check("native_turn", sql`provider_turn_id IS NOT NULL OR (native_started_at IS NULL AND native_outcome IS NULL)`),
  check("native_outcome_valid", sql`native_outcome IN ('completed', 'failed', 'cancelled', 'interrupted')`),
  check("terminal_pair", sql`(native_outcome IS NULL) = (native_terminal_observed_at IS NULL)`),
  check("native_end", sql`native_ended_at IS NULL OR native_outcome IS NOT NULL`),
  check("native_error", sql`(native_error_code IS NULL AND native_error_message IS NULL) OR (native_outcome IS 'failed' AND native_error_message IS NOT NULL)`),
]);

export const outboxDispatches = sqliteTable("outbox_dispatches", {
  runId: text("run_id").notNull().primaryKey().references(() => runs.id),
  prompt: text("prompt").notNull(),
  status: text("status", { enum: ["pending", "claimed", "done", "cancelled"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [
  check("outbox_dispatches_key_present", sql`run_id IS NOT NULL`),
  check("outbox_status", sql`status IN ('pending', 'claimed', 'done', 'cancelled')`),
  index("outbox_status_created").on(t.status, t.createdAt, t.runId),
]);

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

export const runTimelineItems = sqliteTable("run_timeline_items", {
  runId: text("run_id").notNull().references(() => runs.id),
  seq: integer("seq").notNull(),
  kind: text("item_kind", { enum: TIMELINE_ITEM_KINDS }).notNull(),
  refId: text("item_ref_id").notNull(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
}, t => [
  primaryKey({ columns: [t.runId, t.seq] }),
  uniqueIndex("run_timeline_item_ref").on(t.runId, t.kind, t.refId),
  check("timeline_item_kind", sql`item_kind IN ('reasoning', 'tool_call', 'request', 'assistant_message')`),
]);
