import { attemptUsageSchema } from "@workloom/contracts";
import type { UsageCounters } from "@workloom/provider-core";
import { and, eq, isNull } from "drizzle-orm";
import type { RuntimeExecutionStore } from "../../shared/ports/runtime-stores.ts";
import type { WriteTxDb } from "../sqlite.ts";
import { attempts, conversationDeletions, runs, usageObservations } from "./schema.ts";

type Input = Parameters<NonNullable<RuntimeExecutionStore["recordAttemptUsage"]>>[0];

// Do not serialize protocol objects: counters can come from the same payload as private fields.
function visibleCounts(value: UsageCounters | null | undefined): UsageCounters | null {
  if (!value) return null;
  const { input, output, cached, cacheWrite, total, reasoning, costUsd } = value;
  return { input, output, cached, cacheWrite, total, reasoning, ...(costUsd !== undefined && { costUsd }) };
}

export function recordAttemptUsage(tx: WriteTxDb, input: Input) {
  const { runId, attemptId, observation } = input;
  const owner = tx.select({ session: attempts.providerSessionId, turn: attempts.providerTurnId })
    .from(attempts).innerJoin(runs, eq(attempts.runId, runs.id))
    .leftJoin(conversationDeletions, eq(runs.threadId, conversationDeletions.threadId))
    .where(and(eq(attempts.id, attemptId), eq(runs.id, runId), isNull(conversationDeletions.threadId))).get();
  if (!owner) return;
  const usage = attemptUsageSchema.parse(input.usage);
  if (observation) {
    const { session, turn, at, kind, scope, source, eventId, actualModel, reason } = observation;
    if (owner.session !== session || (owner.turn !== null && owner.turn !== turn)) return;
    const cost = observation.sessionCost;
    const sessionCost = kind === "session_cost" && source === "acp_session" && scope === "session" &&
      cost && /^[A-Z]{3}$/.test(cost.currency) && Number.isFinite(cost.amount)
      ? { amount: cost.amount, currency: cost.currency } : undefined;
    const inserted = tx.insert(usageObservations).values({
      attemptId, session, turn, at, kind, scope, source, eventId, actualModel, reason: reason ?? null,
      usage: sessionCost ? { ...usage, sessionCost } : usage,
      counters: visibleCounts(observation.counters), baseline: visibleCounts(observation.baseline), last: visibleCounts(observation.last),
    }).onConflictDoNothing().returning({ id: usageObservations.id }).get();
    // Replaying an older observation must not roll back the latest compatibility summary.
    if (!inserted || kind === "model" || source === "pi_response" || usage.status === "unknown") return;
  }
  tx.update(attempts).set({ usageJson: usage }).where(eq(attempts.id, attemptId)).run();
}
