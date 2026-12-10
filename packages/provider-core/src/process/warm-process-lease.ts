import { Effect, Exit, Fiber, Scope } from "effect";

export interface WarmProcessKey {
  instanceId: string;
  cwd: string;
  policyHash: string;
}

export function makeWarmProcessLease<A, E>(open: (key: WarmProcessKey) => Effect.Effect<A, E, Scope.Scope>, options: {
  disabled: boolean; idleMs: number; healthy: (value: A) => boolean;
}) {
  return Effect.gen(function* () {
    const owner = yield* Effect.scope;
    type Entry = { value: A; scope: Scope.Closeable; timer?: Fiber.Fiber<void> };
    const idle = new Map<string, Entry>();
    return (key: WarmProcessKey) => Effect.gen(function* () {
      const id = JSON.stringify([key.instanceId, key.cwd, key.policyHash]);
      let reusable = !options.disabled;
      const entry = yield* Effect.acquireRelease(Effect.uninterruptibleMask(restore => Effect.gen(function* () {
        const existing = idle.get(id);
        if (existing) {
          idle.delete(id);
          if (existing.timer) yield* Fiber.interrupt(existing.timer);
          if (options.healthy(existing.value)) return existing;
          yield* Scope.close(existing.scope, Exit.void);
        }
        const scope = yield* Scope.fork(owner);
        const value = yield* restore(open(key).pipe(Scope.provide(scope))).pipe( Effect.onExit(exit =>
          Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void));
        return { value, scope } as Entry;
      })), (item, exit) => Effect.gen(function* () {
        if (owner.state._tag === "Closed" || !reusable || Exit.isFailure(exit) || !options.healthy(item.value) || idle.has(id)) {
          return yield* Scope.close(item.scope, exit);
        }
        idle.set(id, item);
        item.timer = yield* Effect.sleep(options.idleMs).pipe(Effect.andThen(Effect.suspend(() => {
          if (idle.get(id) !== item) return Effect.void;
          idle.delete(id);
          return Scope.close(item.scope, Exit.void);
        })), Effect.forkIn(owner));
      }));
      return { value: entry.value, retire: () => { reusable = false; } };
    });
  });
}
