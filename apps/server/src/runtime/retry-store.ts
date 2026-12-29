import { Effect, Schedule } from "effect";

function isBusy(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  // Node SQLite exposes the extended SQLite result as errcode; Drizzle wraps it in cause.
  if ("errcode" in error && typeof error.errcode === "number" && [5, 6].includes(error.errcode & 255)) return true;
  return isBusy(error.cause);
}

/** Retry only the local operation, never a Provider request whose delivery may be unknown. */
export function storeOperation<T>(operation: () => T) {
  return Effect.try({ try: operation, catch: error => error }).pipe(
    Effect.retry({ while: isBusy, schedule: Schedule.spaced("250 millis") }), Effect.orDie,
  );
}
