import { type ProviderTurnRef, ProviderSessionError } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import type { ProviderTurnId, ProviderThreadId } from "@workloom/contracts";

const MAX_TERMINATED_TURN_IDS = 1024;

interface TurnStartTicket {
  readonly token: symbol;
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

export const makeTurnRegistry = (): TurnRegistry => {
  const turnsById = new Map<ProviderTurnId, ProviderTurnRef>();
  const pendingByThreadId = new Map<ProviderThreadId, TurnStartTicket>();
  // Bounded memory of finished turnIds prevents late turn/start RPC responses or duplicate terminal notifications from reactivating a turn.
  const terminatedTurnIds = new Set<ProviderTurnId>();

  const markTerminated = (providerTurnId: ProviderTurnId): void => {
    if (terminatedTurnIds.has(providerTurnId)) {
      return;
    }
    terminatedTurnIds.add(providerTurnId);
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
    if (terminatedTurnIds.has(providerTurnId)) {
      return undefined;
    }
    const existing = turnsById.get(providerTurnId);
    if (existing !== undefined) {
      return existing;
    }
    const pending = pendingByThreadId.get(providerThreadId);
    if (pending === undefined) {
      return undefined;
    }
    const resolved: ProviderTurnRef = {
      ...pending.context,
      providerTurnId,
    };
    turnsById.set(providerTurnId, resolved);
    return resolved;
  };

  const beginStart: TurnRegistry["beginStart"] = (context) =>
    Effect.suspend(() => {
      if (pendingByThreadId.has(context.providerThreadId)) {
        return Effect.fail(
          new ProviderSessionError({
            code: "codex.turn_start_conflict",
            dispatchDecision: "notSent",
            message: `A turn/start request is already in flight for provider thread '${context.providerThreadId}'`,
          }),
        );
      }
      const ticket: TurnStartTicket = {
        token: Symbol("turn-start"),
        context,
      };
      pendingByThreadId.set(context.providerThreadId, ticket);
      return Effect.succeed(ticket);
    });

  const completeStart: TurnRegistry["completeStart"] = (ticket, providerTurnId) =>
    Effect.sync(() => {
      const current = pendingByThreadId.get(ticket.context.providerThreadId);
      if (current?.token === ticket.token) {
        pendingByThreadId.delete(ticket.context.providerThreadId);
      }
      if (terminatedTurnIds.has(providerTurnId) || turnsById.has(providerTurnId)) {
        return;
      }
      turnsById.set(providerTurnId, {
        ...ticket.context,
        providerTurnId,
      });
    });

  const cancelStart: TurnRegistry["cancelStart"] = (ticket) =>
    Effect.sync(() => {
      const current = pendingByThreadId.get(ticket.context.providerThreadId);
      if (current?.token === ticket.token) {
        pendingByThreadId.delete(ticket.context.providerThreadId);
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
      turnsById.delete(providerTurnId);
      markTerminated(providerTurnId);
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
