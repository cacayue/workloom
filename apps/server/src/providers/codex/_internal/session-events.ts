import type { IsoDateTime, ProviderSessionId } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import type { ProviderSessionError, ProviderSessionEventSubscription, ProviderSessionEvent } from "@workloom/provider-core";
import type * as Scope from "effect/Scope";
import * as Queue from "effect/Queue";
import type * as Cause from "effect/Cause";
import * as Stream from "effect/Stream";

export function nowIso(): IsoDateTime {
  return new Date().toISOString();
}

export interface SessionEvents {
  readonly subscribe: () => Effect.Effect<
    ProviderSessionEventSubscription,
    ProviderSessionError,
    Scope.Scope
  >;
  readonly publish: (event: ProviderSessionEvent) => Effect.Effect<void>;
  readonly close: () => Effect.Effect<void>;
  readonly fail: (error: ProviderSessionError) => Effect.Effect<void>;
}

export const makeSessionEvents = (
  providerSessionId: ProviderSessionId,
): Effect.Effect<SessionEvents> =>
  Effect.sync(() => {
    type EventQueue = Queue.Queue<
      ProviderSessionEvent,
      ProviderSessionError | Cause.Done<void>
    >;
    let readyEvent:
      | Extract<ProviderSessionEvent, { readonly type: "session.updated" }>
      | undefined;
    const notices = new Map<string, Extract<ProviderSessionEvent, { type: "session.notice" }>>();
    const subscribers = new Set<EventQueue>();
    let state: "open" | "closing" | "failed" = "open";
    let terminalError: ProviderSessionError | undefined;

    const publish: SessionEvents["publish"] = (event) =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        if (event.type === "session.updated" && event.status === "ready") {
          readyEvent = event;
        } else if (event.type === "session.notice") {
          notices.set(event.notice.noticeId, event);
        }
        if (subscribers.size === 0) {
          return Effect.void;
        }
        return Effect.forEach(
          [...subscribers],
          (queue) => Queue.offer(queue, event).pipe(Effect.ignore),
          { discard: true },
        );
      });

    const close: SessionEvents["close"] = () =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        state = "closing";
        const targets = [...subscribers];
        subscribers.clear();
        const closingEvent: ProviderSessionEvent = {
          type: "session.updated",
          providerSessionId,
          at: nowIso(),
          status: "closing",
        };
        return Effect.forEach(
          targets,
          (queue) =>
            Queue.offer(queue, closingEvent).pipe(
              Effect.andThen(Queue.end(queue)),
              Effect.ignore,
            ),
          { discard: true },
        );
      });

    const fail: SessionEvents["fail"] = (error) =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        state = "failed";
        terminalError = error;
        const targets = [...subscribers];
        subscribers.clear();
        return Effect.forEach(
          targets,
          (queue) => Queue.fail(queue, error).pipe(Effect.ignore),
          { discard: true },
        );
      });

    const subscribe: SessionEvents["subscribe"] = () =>
      Effect.acquireRelease(
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<
            ProviderSessionEvent,
            ProviderSessionError | Cause.Done<void>
          >();
          if (state === "failed" && terminalError !== undefined) {
            yield* Queue.fail(queue, terminalError).pipe(Effect.ignore);
            return queue;
          }
          if (state !== "open") {
            yield* Queue.end(queue).pipe(Effect.ignore);
            return queue;
          }
          subscribers.add(queue);
          const startupEvents: Array<ProviderSessionEvent> = [
            ...(readyEvent === undefined ? [] : [readyEvent]),
            ...notices.values(),
          ];
          if (startupEvents.length > 0) {
            yield* Queue.offerAll(queue, startupEvents);
          }
          return queue;
        }),
        (queue) =>
          Effect.sync(() => {
            subscribers.delete(queue);
          }).pipe(Effect.andThen(Queue.end(queue).pipe(Effect.ignore))),
      ).pipe(
        Effect.map(
          (queue): ProviderSessionEventSubscription => ({
            events: Stream.fromQueue(queue),
          }),
        ),
      );

    return {
      subscribe,
      publish,
      close,
      fail,
    };
  });
