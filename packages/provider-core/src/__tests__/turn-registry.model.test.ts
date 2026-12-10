import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Effect, Exit } from "effect";
import type { AttemptId, ProviderThreadId, ProviderTurnId, RunId, ThreadId } from "@workloom/contracts";
import { makeTurnRegistry, type TurnRegistry } from "../session/turn-registry.ts";
import type { ProviderTurnRef } from "../session/session-types.ts";
import { ProviderSessionError } from "../host/errors.ts";

type Ticket = Awaited<ReturnType<typeof extractTicketType>>;
// Helper type alias purely for type inference without importing unexported interface
async function extractTicketType() {
  return Effect.runSync(
    makeTurnRegistry("conflict").beginStart({
      providerThreadId: "t" as ProviderThreadId,
      threadId: "app-t" as ThreadId,
      runId: "r-0" as RunId,
      attemptId: "a-0" as AttemptId,
    }),
  );
}

const THREADS = ["th-1", "th-2", "th-3", "a\0b"] as const;
const TURNS = ["turn-1", "turn-2", "turn-3", "b\0c"] as const;
const keyOf = (t: string, u: string) => JSON.stringify([t, u]);
const refEqual = (a: ProviderTurnRef | undefined, b: ProviderTurnRef | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.threadId === b.threadId &&
    a.providerThreadId === b.providerThreadId &&
    a.runId === b.runId &&
    a.attemptId === b.attemptId &&
    a.providerTurnId === b.providerTurnId);

interface PendingEntry {
  readonly ticketId: number;
  readonly ticket: Ticket;
  readonly context: Omit<ProviderTurnRef, "providerTurnId">;
  claimed?: ProviderTurnId;
}

interface Model {
  executedCommands: number;
  nextTicketId: number;
  readonly violations: string[];
  readonly pending: Map<string, PendingEntry>;
  readonly active: Map<string, ProviderTurnRef>;
  readonly terminated: Set<string>;
  readonly allTickets: Array<{
    readonly ticketId: number;
    readonly threadId: ProviderThreadId;
    readonly ticket: Ticket;
    cancelled: boolean;
  }>;
}

function modelResolveSync(model: Model, threadId: ProviderThreadId, turnId: ProviderTurnId): ProviderTurnRef | undefined {
  const key = keyOf(threadId, turnId);
  if (model.terminated.has(key)) return undefined;
  const existing = model.active.get(key);
  if (existing !== undefined) return existing;
  const pending = model.pending.get(threadId);
  if (pending === undefined || pending.claimed !== undefined) return undefined;
  const resolved: ProviderTurnRef = { ...pending.context, providerTurnId: turnId };
  pending.claimed = turnId;
  model.active.set(key, resolved);
  return resolved;
}

class BeginStartCommand implements fc.Command<Model, TurnRegistry> {
  readonly threadIdx: number;
  readonly seq: number;
  constructor(threadIdx: number, seq: number) {
    this.threadIdx = threadIdx;
    this.seq = seq;
  }
  check() {
    return true;
  }
  run(model: Model, real: TurnRegistry) {
    model.executedCommands++;
    const providerThreadId = THREADS[this.threadIdx]! as ProviderThreadId;
    const context: Omit<ProviderTurnRef, "providerTurnId"> = {
      providerThreadId,
      threadId: `app-${providerThreadId}-${this.seq}` as ThreadId,
      runId: `run-${this.seq}` as RunId,
      attemptId: `att-${this.seq}` as AttemptId,
    };
    const exit = Effect.runSync(Effect.exit(real.beginStart(context)));
    if (model.pending.has(providerThreadId)) {
      if (!Exit.isFailure(exit)) {
        model.violations.push(`Expected conflict on beginStart(${providerThreadId})`);
        return;
      }
      const squashed = exit.cause.reasons[0];
      if (!squashed || !("error" in squashed) || !(squashed.error instanceof ProviderSessionError)) {
        model.violations.push(`Expected ProviderSessionError on conflict for ${providerThreadId}`);
      }
    } else {
      if (!Exit.isSuccess(exit)) {
        model.violations.push(`Unexpected beginStart failure for ${providerThreadId}`);
        return;
      }
      const ticketId = model.nextTicketId++;
      const ticket = exit.value;
      model.pending.set(providerThreadId, { ticketId, ticket, context });
      model.allTickets.push({ ticketId, threadId: providerThreadId, ticket, cancelled: false });
    }
  }
  toString() {
    return `beginStart(${THREADS[this.threadIdx]}, #${this.seq})`;
  }
}

class ResolveCommand implements fc.Command<Model, TurnRegistry> {
  readonly threadIdx: number;
  readonly turnIdx: number;
  constructor(threadIdx: number, turnIdx: number) {
    this.threadIdx = threadIdx;
    this.turnIdx = turnIdx;
  }
  check() {
    return true;
  }
  run(model: Model, real: TurnRegistry) {
    model.executedCommands++;
    const threadId = THREADS[this.threadIdx]! as ProviderThreadId;
    const turnId = TURNS[this.turnIdx]! as ProviderTurnId;
    const actual = Effect.runSync(real.resolve(threadId, turnId));
    const expected = modelResolveSync(model, threadId, turnId);
    if (!refEqual(actual, expected)) {
      model.violations.push(`resolve(${threadId}, ${turnId}) mismatch: ${JSON.stringify({ actual, expected })}`);
    }
    if (actual !== undefined && actual.providerThreadId !== threadId) {
      model.violations.push(`CE-5 cross-thread leak: ${actual.providerThreadId} !== ${threadId}`);
    }
  }
  toString() {
    return `resolve(${THREADS[this.threadIdx]}, ${TURNS[this.turnIdx]})`;
  }
}

class CompleteStartCommand implements fc.Command<Model, TurnRegistry> {
  readonly ticketIndex: number;
  readonly turnIdx: number;
  constructor(ticketIndex: number, turnIdx: number) {
    this.ticketIndex = ticketIndex;
    this.turnIdx = turnIdx;
  }
  check(model: Readonly<Model>) {
    return model.allTickets.length > 0;
  }
  run(model: Model, real: TurnRegistry) {
    model.executedCommands++;
    const record = model.allTickets[this.ticketIndex % model.allTickets.length]!;
    const turnId = TURNS[this.turnIdx]! as ProviderTurnId;
    Effect.runSync(real.completeStart(record.ticket, turnId));

    const current = model.pending.get(record.threadId);
    let droppedClaim: ProviderTurnId | undefined;
    if (current !== undefined && current.ticketId === record.ticketId) {
      model.pending.delete(record.threadId);
      if (current.claimed !== undefined && current.claimed !== turnId) {
        droppedClaim = current.claimed;
        model.active.delete(keyOf(record.threadId, current.claimed));
      }
      const key = keyOf(record.threadId, turnId);
      if (!model.terminated.has(key)) {
        model.active.set(key, { ...current.context, providerTurnId: turnId });
      }
    }

    if (droppedClaim !== undefined && Effect.runSync(real.resolve(record.threadId, droppedClaim)) !== undefined) {
      model.violations.push(`Mis-bound pre-claim leaked after completeStart: ${record.threadId}/${droppedClaim}`);
    }

    if (record.cancelled) {
      const resolved = Effect.runSync(real.resolve(record.threadId, turnId));
      const modelActive = model.active.get(keyOf(record.threadId, turnId));
      if (!refEqual(resolved, modelActive)) {
        model.violations.push(`Cancelled ticket resurrected turn ${record.threadId}/${turnId}`);
      }
    }
  }
  toString() {
    return `completeStart(ticket#${this.ticketIndex}, ${TURNS[this.turnIdx]})`;
  }
}

class CancelStartCommand implements fc.Command<Model, TurnRegistry> {
  readonly ticketIndex: number;
  constructor(ticketIndex: number) {
    this.ticketIndex = ticketIndex;
  }
  check(model: Readonly<Model>) {
    return model.allTickets.length > 0;
  }
  run(model: Model, real: TurnRegistry) {
    model.executedCommands++;
    const record = model.allTickets[this.ticketIndex % model.allTickets.length]!;
    Effect.runSync(real.cancelStart(record.ticket));
    record.cancelled = true;

    const current = model.pending.get(record.threadId);
    let claimedTurn: ProviderTurnId | undefined;
    if (current !== undefined && current.ticketId === record.ticketId) {
      claimedTurn = current.claimed;
      if (claimedTurn !== undefined) {
        model.active.delete(keyOf(record.threadId, claimedTurn));
      }
      model.pending.delete(record.threadId);
    }

    if (claimedTurn !== undefined && Effect.runSync(real.resolve(record.threadId, claimedTurn)) !== undefined) {
      model.violations.push(`CE-4 cancel leak for ${record.threadId}/${claimedTurn}`);
    }
  }
  toString() {
    return `cancelStart(ticket#${this.ticketIndex})`;
  }
}

class FinishCommand implements fc.Command<Model, TurnRegistry> {
  readonly threadIdx: number;
  readonly turnIdx: number;
  constructor(threadIdx: number, turnIdx: number) {
    this.threadIdx = threadIdx;
    this.turnIdx = turnIdx;
  }
  check() {
    return true;
  }
  run(model: Model, real: TurnRegistry) {
    model.executedCommands++;
    const threadId = THREADS[this.threadIdx]! as ProviderThreadId;
    const turnId = TURNS[this.turnIdx]! as ProviderTurnId;
    const actual = Effect.runSync(real.finish(threadId, turnId));
    const expected = modelResolveSync(model, threadId, turnId);
    if (expected !== undefined) {
      const key = keyOf(threadId, turnId);
      model.active.delete(key);
      model.terminated.add(key);
    }
    if (!refEqual(actual, expected)) {
      model.violations.push(`finish(${threadId}, ${turnId}) mismatch`);
    }
    if (Effect.runSync(real.resolve(threadId, turnId)) !== undefined) {
      model.violations.push(`Terminated turn resurrected: ${threadId}/${turnId}`);
    }
  }
  toString() {
    return `finish(${THREADS[this.threadIdx]}, ${TURNS[this.turnIdx]})`;
  }
}

describe("P7: makeTurnRegistry stateful model test (fc.commands)", () => {
  it("matches the reference state machine under arbitrary interleaved multi-thread commands (zero cancel leak, zero double-claim, zero cross-thread leak, no resurrection)", () => {
    const allCommands = [
      fc.tuple(fc.nat({ max: THREADS.length - 1 }), fc.nat({ max: 1000 })).map(
        ([t, s]) => new BeginStartCommand(t, s),
      ),
      fc.tuple(fc.nat({ max: THREADS.length - 1 }), fc.nat({ max: TURNS.length - 1 })).map(
        ([t, u]) => new ResolveCommand(t, u),
      ),
      fc.tuple(fc.nat({ max: 20 }), fc.nat({ max: TURNS.length - 1 })).map(
        ([idx, u]) => new CompleteStartCommand(idx, u),
      ),
      fc.nat({ max: 20 }).map((idx) => new CancelStartCommand(idx)),
      fc.tuple(fc.nat({ max: THREADS.length - 1 }), fc.nat({ max: TURNS.length - 1 })).map(
        ([t, u]) => new FinishCommand(t, u),
      ),
    ];

    let totalExecuted = 0;
    const allViolations: string[] = [];
    fc.assert(
      fc.property(fc.commands(allCommands, { maxCommands: 60 }), (cmds) => {
        const model: Model = {
          executedCommands: 0,
          nextTicketId: 1,
          violations: [],
          pending: new Map(),
          active: new Map(),
          terminated: new Set(),
          allTickets: [],
        };
        fc.modelRun(() => ({ model, real: makeTurnRegistry("turn.conflict") }), cmds);
        totalExecuted += model.executedCommands;
        allViolations.push(...model.violations);
        return model.violations.length === 0;
      }),
      { seed: 28307, numRuns: 120 },
    );
    expect(allViolations).toStrictEqual([]);
    expect(totalExecuted).toBeGreaterThan(0);
  });
});
