import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { delegations } from "./schema.ts";

export const delegationHistory = sqliteTable("delegation_history", {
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
  index("delegation_history_result").on(t.delegationId, t.seq),
  index("delegation_history_batch").on(t.inputId, t.endedAt),
]);
