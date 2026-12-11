import type { ProviderTurnRef } from "./session-types.ts";
import { type DriverSessionErrorCode, ProviderSessionError } from "../host/errors.ts";
import * as Effect from "effect/Effect";
import type { ProviderTurnId, ProviderThreadId } from "@workloom/contracts";

const MAX_TERMINATED_TURN_IDS = 1024;

interface TurnStartTicket {
  claimed?: ProviderTurnId;
  readonly context: Omit<ProviderTurnRef, "providerTurnId">;
}

export interface TurnRegistry {
  readonly beginStart: (
    context: Omit<ProviderTurnRef, "providerTurnId">,
  ) => Effect.Effect<TurnStartTicket, ProviderSessionError>;
  readonly completeStart: (
    ticket: TurnStartTicket,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<void>;
  readonly cancelStart: (ticket: TurnStartTicket) => Effect.Effect<void>;
  readonly resolve: (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<ProviderTurnRef | undefined>;
  readonly finish: (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<ProviderTurnRef | undefined>;
}

export const makeTurnRegistry = (conflictCode: string): TurnRegistry => {
  const activeTurns = new Map<string, ProviderTurnRef>();
  const pendingByThreadId = new Map<ProviderThreadId, TurnStartTicket>();
  // Bounded memory of finished (threadId, turnId) pairs prevents late turn/start RPC responses or duplicate terminal notifications from reactivating a turn.
  const terminatedTurnIds = new Set<string>();

  const turnKey = (providerThreadId: ProviderThreadId, providerTurnId: ProviderTurnId): string =>
    JSON.stringify([providerThreadId, providerTurnId]);

  const markTerminated = (key: string): void => {
    if (terminatedTurnIds.has(key)) {
      return;
    }
    terminatedTurnIds.add(key);
    if (terminatedTurnIds.size > MAX_TERMINATED_TURN_IDS) {
      const oldest = terminatedTurnIds.values().next().value;
      if (oldest !== undefined) {
        terminatedTurnIds.delete(oldest);
      }
    }
  };

  const resolveSync = (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ): ProviderTurnRef | undefined => {
    const key = turnKey(providerThreadId, providerTurnId);
    if (terminatedTurnIds.has(key)) {
      return undefined;
    }
    const existing = activeTurns.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const pending = pendingByThreadId.get(providerThreadId);
    if (pending === undefined || pending.claimed !== undefined) {
      return undefined;
    }
    const resolved: ProviderTurnRef = {
      ...pending.context,
      providerTurnId,
    };
    pending.claimed = providerTurnId;
    activeTurns.set(key, resolved);
    return resolved;
  };

  const beginStart: TurnRegistry["beginStart"] = (context) =>
    Effect.suspend(() => {
      if (pendingByThreadId.has(context.providerThreadId)) {
        return Effect.fail(
          new ProviderSessionError({
            code: conflictCode,
            dispatchDecision: "notSent",
            message: `A turn/start request is already in flight for provider thread '${context.providerThreadId}'`,
          }),
        );
      }
      const ticket: TurnStartTicket = {
        context,
      };
      pendingByThreadId.set(context.providerThreadId, ticket);
      return Effect.succeed(ticket);
    });

  const completeStart: TurnRegistry["completeStart"] = (ticket, providerTurnId) =>
    Effect.sync(() => {
      const thread = ticket.context.providerThreadId;
      const current = pendingByThreadId.get(thread);
      if (current !== ticket) return;
      pendingByThreadId.delete(thread);
      if (ticket.claimed !== undefined && ticket.claimed !== providerTurnId) {
        activeTurns.delete(turnKey(thread, ticket.claimed));
      }
      const key = turnKey(thread, providerTurnId);
      if (terminatedTurnIds.has(key)) return;
      activeTurns.set(key, {
        ...ticket.context,
        providerTurnId,
      });
    });

  const cancelStart: TurnRegistry["cancelStart"] = (ticket) =>
    Effect.sync(() => {
      const thread = ticket.context.providerThreadId;
      const current = pendingByThreadId.get(thread);
      if (current === ticket) {
        if (ticket.claimed !== undefined) {
          activeTurns.delete(turnKey(thread, ticket.claimed));
        }
        pendingByThreadId.delete(thread);
      }
    });

  const resolve: TurnRegistry["resolve"] = (providerThreadId, providerTurnId) =>
    Effect.sync(() => resolveSync(providerThreadId, providerTurnId));

  const finish: TurnRegistry["finish"] = (providerThreadId, providerTurnId) =>
    Effect.sync(() => {
      const resolved = resolveSync(providerThreadId, providerTurnId);
      if (resolved === undefined) {
        return undefined;
      }
      const key = turnKey(providerThreadId, providerTurnId);
      activeTurns.delete(key);
      markTerminated(key);
      return resolved;
    });

  return {
    beginStart,
    completeStart,
    cancelStart,
    resolve,
    finish,
  };
};

export function makeDriverTurnRegistry(conflictCode: DriverSessionErrorCode): TurnRegistry {
  return makeTurnRegistry(conflictCode);
}
