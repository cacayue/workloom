import { Deferred, Effect, Option, type Duration } from "effect";

interface PendingRequest<M, E> {
  readonly deferred: Deferred.Deferred<unknown, E>;
  readonly method: M;
}

export interface RpcRequestTable<M, E> {
  readonly request: (method: M, send: (id: number) => Effect.Effect<void, E>, timeout: Duration.Input,
    timeoutError: (id: string) => E) => Effect.Effect<unknown, E>;
  readonly take: (id: string) => Effect.Effect<PendingRequest<M, E> | undefined>;
  readonly failAll: (error: E) => Effect.Effect<void>;
}

export function makeRpcRequestTable<M, E>(): Effect.Effect<RpcRequestTable<M, E>> {
  return Effect.sync(() => {
    const entries = new Map<string, PendingRequest<M, E>>();
    let next = 1;
    let closed = Option.none<E>();
    return {
      request: (method, send, timeout, timeoutError) => Effect.gen(function* () {
        const id = next++;
        const key = String(id);
        const deferred = yield* Deferred.make<unknown, E>();
        return yield* Effect.acquireUseRelease(
          Effect.suspend(() => {
            if (Option.isSome(closed)) return Effect.fail(closed.value);
            entries.set(key, { method, deferred });
            return Effect.void;
          }),
          () => send(id).pipe(Effect.andThen(Deferred.await(deferred)), Effect.timeoutOrElse({
            duration: timeout, orElse: () => Effect.fail(timeoutError(key)),
          })),
          () => Effect.sync(() => { entries.delete(key); }),
        );
      }),
      take: id => Effect.sync(() => {
        const entry = entries.get(id);
        entries.delete(id);
        return entry;
      }),
      failAll: error => Effect.suspend(() => {
        if (Option.isSome(closed)) return Effect.void;
        closed = Option.some(error);
        const pending = [...entries.values()];
        entries.clear();
        return Effect.forEach(pending, entry => Deferred.fail(entry.deferred, error), { discard: true });
      }),
    };
  });
}
