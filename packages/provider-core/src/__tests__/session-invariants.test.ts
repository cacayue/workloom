import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Deferred, Effect, Fiber, Ref } from "effect";
import type {
  CustomModelSetting,
  ServerProvider,
  ServerProviderAuth,
  ServerProviderModel,
} from "@workloom/contracts";
import { makeManagedProviderSnapshot, mergeProviderModels } from "../snapshot/managed-snapshot.ts";

import { makeTurnRegistry } from "../session/turn-registry.ts";
import { TestClock } from "effect/testing";
import { makeRpcRequestTable } from "../process/rpc-request-table.ts";
import { canonicalizeSelectionOptions } from "../session/selection-options.ts";

const FC_OPTIONS = { seed: 28304, numRuns: 60 };

const slugArb = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,12}$/);
const nonEmptyNameArb = fc.stringMatching(/^[A-Za-z0-9 _-]{1,20}$/);

const capabilitiesArb = fc.record({
  optionDescriptors: fc.array(
    fc.record({
      id: fc.constantFrom("reasoningEffort", "thinking"),
      label: fc.constant("Reasoning"),
      type: fc.constant("select" as const),
      options: fc.constant([
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
      ]),
    }),
    { minLength: 1, maxLength: 2 },
  ),
});

const discoveredModelArb: fc.Arbitrary<ServerProviderModel> = fc.record({
  slug: slugArb,
  name: nonEmptyNameArb,
  isCustom: fc.constant(false),
  isDefault: fc.boolean(),
  capabilities: fc.option(capabilitiesArb, { nil: null }),
});

const customSettingArb = (candidateSlugs: readonly string[]): fc.Arbitrary<CustomModelSetting> => {
  const chosenSlug = candidateSlugs.length > 0 ? fc.oneof(fc.constantFrom(...candidateSlugs), slugArb) : slugArb;
  return fc.oneof(
    chosenSlug,
    fc.record(
      {
        slug: chosenSlug,
        name: fc.option(nonEmptyNameArb, { nil: undefined }),
        capabilities: fc.option(capabilitiesArb, { nil: undefined }),
      },
      { requiredKeys: ["slug"] },
    ).map((entry): CustomModelSetting => ({
      slug: entry.slug,
      ...(entry.name !== undefined ? { name: entry.name } : {}),
      ...(entry.capabilities !== undefined ? { capabilities: entry.capabilities } : {}),
    })),
  );
};

const projectCustom = (entry: CustomModelSetting): ServerProviderModel => {
  if (typeof entry === "string") {
    return { slug: entry, name: entry, isCustom: true, capabilities: null };
  }
  return {
    slug: entry.slug,
    name: entry.name ?? entry.slug,
    isCustom: true,
    capabilities: entry.capabilities ?? null,
  };
};

const makeBaseProvider = (auth: ServerProviderAuth, version = "1.0.0"): ServerProvider => ({
  instanceId: "inst-1",
  driver: "codex",
  enabled: true,
  installed: true,
  version,
  status: auth.status === "authenticated" ? "ready" : "warning",
  auth,
  checkedAt: "2026-12-10T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
});

describe("P4: mergeProviderModels & makeManagedProviderSnapshot properties", () => {
  it("produces strictly unique slugs and preserves discovered capabilities & isDefault when renaming custom models", () => {
    fc.assert(
      fc.property(
        fc.array(discoveredModelArb, { maxLength: 10 }).chain((discovered) =>
          fc.tuple(
            fc.constant(discovered),
            fc.array(customSettingArb(discovered.map((m) => m.slug)), { maxLength: 10 }),
          ),
        ),
        ([discovered, customSettings]) => {
          const merged = mergeProviderModels(discovered, customSettings, projectCustom);

          // 1. Output slugs are strictly unique
          const slugs = merged.map((m) => m.slug);
          expect(new Set(slugs).size).toBe(slugs.length);

          // Simulate sequential cumulative merge matching mergeProviderModels contract
          const expectedBySlug = new Map<string, ServerProviderModel>();
          for (const model of discovered) expectedBySlug.set(model.slug, model);
          for (const entry of customSettings) {
            const mapped = projectCustom(entry);
            const prev = expectedBySlug.get(mapped.slug);
            expectedBySlug.set(
              mapped.slug,
              prev
                ? {
                    ...prev,
                    isCustom: true,
                    ...(typeof entry !== "string" && entry.name !== undefined && { name: mapped.name }),
                    ...(typeof entry !== "string" && entry.capabilities !== undefined && {
                      capabilities: mapped.capabilities,
                    }),
                  }
                : mapped,
            );
          }

          for (const [slug, expected] of expectedBySlug) {
            const out = merged.find((m) => m.slug === slug);
            expect(out).toStrictEqual(expected);
          }

          // Specifically verify renaming a discovered model preserves its capabilities & isDefault
          const customSlugs = new Set(
            customSettings.map((entry) => (typeof entry === "string" ? entry : entry.slug)),
          );
          const renamedOnly = discovered.filter(
            (disc) =>
              customSlugs.has(disc.slug) &&
              customSettings.some(
                (e) => typeof e !== "string" && e.slug === disc.slug && e.capabilities === undefined,
              ) &&
              !customSettings.some(
                (e) => typeof e !== "string" && e.slug === disc.slug && e.capabilities !== undefined,
              ),
          );
          const actualRenamed = renamedOnly.map((disc) => {
            const out = merged.find((m) => m.slug === disc.slug)!;
            return { isCustom: out.isCustom, isDefault: out.isDefault, capabilities: out.capabilities };
          });
          const expectedRenamed = renamedOnly.map((disc) => ({
            isCustom: true,
            isDefault: disc.isDefault,
            capabilities: disc.capabilities,
          }));
          expect(actualRenamed).toStrictEqual(expectedRenamed);
        },
      ),
      FC_OPTIONS,
    );
  });

  it("applyUsageLimits never attaches auth.label to unauthenticated or unknown auth states", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom("authenticated", "unauthenticated", "unknown" as const),
        fc.option(nonEmptyNameArb, { nil: undefined }),
        fc.array(
          fc.record({
            id: fc.constantFrom("5h", "7d"),
            kind: fc.constantFrom("session", "weekly" as const),
            label: fc.constant("Window"),
            usedPercent: fc.integer({ min: 0, max: 100 }),
          }),
          { maxLength: 2 },
        ),
        fc.boolean(),
        async (status, authLabel, windows, complete) => {
          const auth: ServerProviderAuth =
            status === "authenticated"
              ? { status: "authenticated", type: "chatgpt" }
              : { status };
          const initial = makeBaseProvider(auth);

          const snapshot = await Effect.runPromise(
            Effect.scoped(
              Effect.gen(function* () {
                const managed = yield* makeManagedProviderSnapshot(
                  initial,
                  Effect.succeed(false),
                  Effect.succeed(initial),
                );
                yield* managed.applyUsageLimits({
                  checkedAt: "2026-12-10T01:00:00.000Z",
                  windows,
                  ...(authLabel !== undefined ? { authLabel } : {}),
                  complete,
                });
                return yield* managed.getSnapshot;
              }),
            ),
          );

          const shouldAttachLabel =
            status === "authenticated" && authLabel !== undefined && (windows.length > 0 || complete);
          expect(snapshot.auth.status).toBe(status);
          expect(Object.hasOwn(snapshot.auth, "label")).toBe(shouldAttachLabel);
          expect(snapshot.auth.status === "authenticated" ? snapshot.auth.label : undefined).toBe(
            shouldAttachLabel ? authLabel : undefined,
          );
        },
      ),
      { seed: 28304, numRuns: 40 },
    );
  });

  it("enforces linearizable explicit refresh() while ensureFirstCheck is in flight", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 4 }), async (extraConcurrentRefreshes) => {
        const result = await Effect.runPromise(
          Effect.scoped(
            Effect.gen(function* () {
              const probeCalls = yield* Ref.make(0);
              const firstProbeEntered = yield* Deferred.make<void>();
              const releaseFirstProbe = yield* Deferred.make<void>();

              const probe = Effect.gen(function* () {
                const seq = yield* Ref.updateAndGet(probeCalls, (n) => n + 1);
                if (seq === 1) {
                  yield* Deferred.succeed(firstProbeEntered, undefined);
                  yield* Deferred.await(releaseFirstProbe);
                }
                return makeBaseProvider(
                  { status: "authenticated", type: "apiKey" },
                  `v${seq}`,
                );
              });

              const managed = yield* makeManagedProviderSnapshot(
                makeBaseProvider({ status: "unknown" }, "v0"),
                Effect.succeed(false),
                probe,
              );

              const firstCheckFiber = yield* managed.ensureFirstCheck!.pipe(Effect.forkChild);
              yield* Deferred.await(firstProbeEntered);

              // While probe #1 is still in-flight, launch explicit refresh() calls.
              const refreshFibers = yield* Effect.forEach(
                Array.from({ length: extraConcurrentRefreshes }),
                () => managed.refresh.pipe(Effect.forkChild),
              );
              yield* Effect.yieldNow;

              // Unblock probe #1; explicit refresh() MUST re-probe rather than returning v1.
              yield* Deferred.succeed(releaseFirstProbe, undefined);

              const firstSnap = yield* Fiber.join(firstCheckFiber);
              const refreshSnaps = yield* Effect.forEach(refreshFibers, Fiber.join);
              const totalProbes = yield* Ref.get(probeCalls);

              return { firstSnap, refreshSnaps, totalProbes };
            }),
          ),
        );

        expect(result.firstSnap.version).toBe("v1");
        // Coalesced explicit refreshes launched together while v1 was in-flight must all run >= v2
        expect(result.totalProbes).toBe(2);
        for (const snap of result.refreshSnaps) {
          expect(snap.version).toBe("v2");
        }
      }),
      { seed: 28304, numRuns: 15 },
    );
  });

  it("preserves authenticated label across refresh when type matches and retains usageLimits", async () => {
    const outcome = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          let seq = 0;
          const probe = Effect.sync(() => {
            seq++;
            return makeBaseProvider(
              seq === 1
                ? { status: "authenticated", type: "chatgpt", label: "Plus" }
                : seq === 2
                  ? { status: "authenticated", type: "chatgpt" }
                  : { status: "authenticated", type: "apiKey" },
              `v${seq}`,
            );
          });
          const managed = yield* makeManagedProviderSnapshot(
            makeBaseProvider({ status: "unknown" }, "v0"),
            Effect.succeed(false),
            probe,
          );
          const s1 = yield* managed.ensureFirstCheck!;
          yield* managed.applyUsageLimits({
            checkedAt: "2026-12-10T01:00:00.000Z",
            windows: [{ id: "5h", kind: "session", label: "5h", usedPercent: 10 }],
            authLabel: "Pro",
            complete: false,
          });
          const s2 = yield* managed.refresh;
          const s3 = yield* managed.refresh;
          return { s1, s2, s3 };
        }),
      ),
    );
    expect(outcome.s1.auth.status).toBe("authenticated");
    expect(outcome.s2.auth.status === "authenticated" ? outcome.s2.auth.label : undefined).toBe("Pro");
    expect(outcome.s2.usageLimits?.windows).toHaveLength(1);
    expect(outcome.s3.auth.status === "authenticated" ? outcome.s3.auth.label : undefined).toBeUndefined();
  });
});

describe("P8 (core): canonicalizeSelectionOptions & RpcRequestTable properties", () => {
  const optionEntryArb = fc.record({
    id: fc.stringMatching(/^[a-zA-Z0-9_]{1,10}$/),
    value: fc.oneof(fc.string({ maxLength: 16 }), fc.boolean()),
  });

  it("canonicalizeSelectionOptions is invariant under array permutation and object key order", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(optionEntryArb, { selector: (o) => o.id, maxLength: 8 }),
        fc.infiniteStream(fc.nat()),
        (options, randStream) => {
          const permuted = [...options];
          const iter = randStream[Symbol.iterator]();
          for (let i = permuted.length - 1; i > 0; i--) {
            const j = iter.next().value % (i + 1);
            const tmp = permuted[i]!;
            permuted[i] = permuted[j]!;
            permuted[j] = tmp;
          }
          const swappedKeyOrder = permuted.map(({ id, value }) => ({ value, id }));

          expect(JSON.stringify(canonicalizeSelectionOptions(options))).toBe(
            JSON.stringify(canonicalizeSelectionOptions(swappedKeyOrder)),
          );
          expect(canonicalizeSelectionOptions(undefined)).toStrictEqual(
            canonicalizeSelectionOptions([]),
          );
        },
      ),
      FC_OPTIONS,
    );
  });

  it("RpcRequestTable deterministically times out any unresponsive RPC method and clears pending entries", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[a-z0-9/._-]{1,24}$/),
        fc.integer({ min: 50, max: 5000 }),
        async (method, timeoutMs) => {
          const result = await Effect.runPromise(
            Effect.provide(
              Effect.gen(function* () {
                const table = yield* makeRpcRequestTable<string, string>();
                let sentId: number | undefined;
                const fiber = yield* Effect.flip(
                  table.request(
                    method,
                    (id) =>
                      Effect.sync(() => {
                        sentId = id;
                      }),
                    `${timeoutMs} millis`,
                    (id) => `timeout:${method}:${id}`,
                  ),
                ).pipe(Effect.forkChild);

                yield* Effect.yieldNow;
                yield* TestClock.adjust(`${timeoutMs} millis`);
                const error = yield* Fiber.join(fiber);
                const leftover = sentId === undefined ? undefined : yield* table.take(String(sentId));
                return { error, sentId, leftover };
              }),
              TestClock.layer(),
            ),
          );

          expect(result.sentId).toBe(1);
          expect(result.error).toBe(`timeout:${method}:1`);
          expect(result.leftover).toBeUndefined();
        },
      ),
      { seed: 28308, numRuns: 40 },
    );
  });
});

it("discards a cancelled start even if its RPC and terminal arrive late", async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const registry = makeTurnRegistry("conflict");
    const ticket = yield* registry.beginStart({ threadId: "thread", providerThreadId: "peer", runId: "run", attemptId: "attempt" });
    expect(yield* registry.resolve("peer", "turn")).toBeDefined();
    yield* registry.cancelStart(ticket);
    yield* registry.completeStart(ticket, "turn");
    expect(yield* registry.finish("peer", "turn")).toBeUndefined();
  }));
});
