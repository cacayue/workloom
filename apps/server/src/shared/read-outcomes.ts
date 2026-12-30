import { randomUUID } from "node:crypto";
import type { ExecutionGoal, ExecutionObservation, ExecutionScope, ThreadToolCall } from "@workloom/contracts";

// Adapters can distinguish exact inputs without adding provider arguments to the wire.
export const readCallKeys = new WeakMap<ThreadToolCall, string>();

type Target = { goal: ExecutionGoal; next: number; orders: Map<string, number>; awaitingRecovery: Map<string, number>; satisfiedOrder: number };

// Raw matching keys live only for one owned attempt or one ordered import batch.
export class ReadOutcomes {
  private readonly targets = new Map<string, Target>();

  prepare(scope: ExecutionScope, call: ThreadToolCall, at: string, verifiedOrder?: number) {
    if (call.actionKind !== "read" || !call.target || call.status === "declined") return;
    const key = JSON.stringify([scope.providerTurnId, call.name, readCallKeys.get(call) ?? call.target]);
    const target: Target = this.targets.get(key) ?? {
      goal: { scope, goalId: randomUUID(), kind: "structured_read", criterionVersion: 1, targetVersion: 1, label: "read_target" },
      next: 1,
      orders: new Map(),
      awaitingRecovery: new Map(),
      satisfiedOrder: 0,
    };
    const prior = target.orders.get(call.toolCallId);
    if (prior !== undefined && call.status === "running") return;
    const order = verifiedOrder ?? prior ?? target.next;
    const observation: ExecutionObservation = {
      goalId: target.goal.goalId, targetVersion: 1, evidenceId: randomUUID(),
      order: order * 2 - (call.status === "running" ? 1 : 0),
      source: scope.importBatch ? "ordered_import" : "host_read",
      verdict: call.status === "running" ? "retrying" : call.status === "completed" ? "satisfied" : "blocked",
      reason: call.status === "running" ? "retry_started" : call.status === "completed" ? "read_completed" : "read_failed",
      calls: [{ ...scope, toolCallId: call.toolCallId }], at,
    };
    // Native/live order and certified import order are unique per call. Only
    // unresolved failures are needed for the legacy flag; the outcome still
    // replays all durable evidence, including late observations.
    const satisfiedOrder = Math.max(target.satisfiedOrder, observation.order);
    const recovered = observation.verdict === "satisfied"
      ? [...target.awaitingRecovery].filter(([, failedAt]) => failedAt < satisfiedOrder).map(([id]) => id)
      : [];
    return { goal: target.goal, observation, recovered, committed: () => {
      if (observation.verdict === "blocked") target.awaitingRecovery.set(call.toolCallId, observation.order);
      if (observation.verdict === "satisfied") {
        target.satisfiedOrder = satisfiedOrder;
        for (const id of recovered) target.awaitingRecovery.delete(id);
      }
      this.targets.set(key, target);
      if (prior === undefined) target.next++;
      if (call.status === "running") target.orders.set(call.toolCallId, order);
      else target.orders.delete(call.toolCallId);
    } };
  }
}
