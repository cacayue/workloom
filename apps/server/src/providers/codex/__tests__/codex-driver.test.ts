import { assert, describe, expect, it } from "@effect/vitest";
import {
    ProviderDriverError,
    type ProviderHost,
} from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as PlatformError from "effect/PlatformError";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner } from "effect/process";
import * as Deferred from "effect/Deferred";
import { ProviderDriverRegistry } from "../../driver-registry.ts";
import {
    CODEX_DRIVER_KIND,
    createCodexDriver,
    defaultCodexSettings,
    parseCodexSettings,
    type CodexStatusProbeResult,
} from "../codex-driver.ts";
import { makeInMemoryProcessHandle } from "./fake-process.testkit.ts";
import type { ServerProvider } from "@workloom/contracts";

function makeTestHost(shouldRunBackground = false): ProviderHost {
    return {
        paths: {
            cwd: "/tmp/workloom-test",
            baseDir: "/tmp/workloom-test/.workloom",
            stateDir: "/tmp/workloom-test/.workloom/state",
            providerStatusCacheDir: "/tmp/workloom-test/.workloom/state/provider-status",
            attachmentsDir: "/tmp/workloom-test/.workloom/state/attachments",
        },
        settings: {
            get: Effect.succeed({
                worktreesDirectory: "",
                defaultModelSelection: null,
                defaultRuntimeMode: "auto",
                defaultThreadEnvMode: null,
                newWorktreesStartFromOrigin: true,
                defaultProjectScripts: [],
                providerInstances: {},
                textGenerators: {},
                secretProviders: {},
            }),
            withSnapshot: (use) =>
                Effect.suspend(() =>
                    use({
                        worktreesDirectory: "",
                        defaultModelSelection: null,
                        defaultRuntimeMode: "auto",
                        defaultThreadEnvMode: null,
                        newWorktreesStartFromOrigin: true,
                        defaultProjectScripts: [],
                        providerInstances: {},
                        textGenerators: {},
                        secretProviders: {},
                    }),
                ),
            changes: Stream.never,
            subscribe: Effect.succeed(Stream.never),
        },
        shouldRunBackgroundWork: () => Effect.succeed(shouldRunBackground),
        credentials: (_namespace, bindingId) =>
            Effect.succeed({
                binding: { owner: "workloom", key: bindingId },
                get: Effect.die("unused"),
                set: () => Effect.die("unused"),
                remove: Effect.die("unused"),
            }),
    };
}

describe("CodexDriver config parsing", () => {
    it("returns defaults for undefined/null and merges partial input", () => {
        expect(parseCodexSettings(undefined)).toStrictEqual(defaultCodexSettings());
        expect(parseCodexSettings(null)).toStrictEqual(defaultCodexSettings());

        expect(
            parseCodexSettings({
                setupMode: "existing",
                binaryPath: "  /usr/local/bin/codex  ",
                homePath: " /tmp/codex-home ",
                launchArgs: " --profile dev ",
                customModels: ["gpt-5.4", { slug: "gpt-5.4-mini", name: "Mini" }],
            }),
        ).toStrictEqual({
            setupMode: "existing",
            enabled: true,
            binaryPath: "/usr/local/bin/codex",
            homePath: "/tmp/codex-home",
            shadowHomePath: "",
            launchArgs: "--profile dev",
            customModels: ["gpt-5.4", { slug: "gpt-5.4-mini", name: "Mini" }],
        });
    });

    it.effect("surfaces invalid config as ProviderDriverError through registry", () =>
        Effect.gen(function* () {
            const spawner = ChildProcessSpawner.make(() =>
                Effect.fail(
                    PlatformError.systemError({
                        _tag: "NotFound",
                        module: "ChildProcess",
                        method: "spawn",
                        syscall: "spawn",
                        description: "unused",
                    }),
                ),
            );
            const registry = new ProviderDriverRegistry(makeTestHost());
            registry.register(createCodexDriver({ spawner }));

            const error = yield* Effect.flip(
                registry.create(CODEX_DRIVER_KIND, {
                    instanceId: "codex-main",
                    displayName: "Codex",
                    environment: [],
                    enabled: true,
                    config: { setupMode: "invalid-mode" },
                }),
            );

            assert.instanceOf(error, ProviderDriverError);
            expect(error.driver).toBe("codex");
            expect(error.instanceId).toBe("codex-main");
        }),
    );
});

describe("CodexDriver instance assembly and snapshot lifecycle", () => {
    it.effect("rejects redacted environment entries before assembling instance", () =>
        Effect.gen(function* () {
            const spawner = ChildProcessSpawner.make(() => Effect.die("should not spawn"));
            const driver = createCodexDriver({ spawner });

            const error = yield* Effect.flip(
                driver.create(
                    {
                        instanceId: "codex-main",
                        displayName: "Codex",
                        environment: [
                            { name: "OPENAI_API_KEY", value: "***", sensitive: true, valueRedacted: true },
                        ],
                        enabled: true,
                        config: defaultCodexSettings(),
                    },
                    makeTestHost(),
                ),
            );

            assert.instanceOf(error, ProviderDriverError);
            expect(error.detail).toContain("OPENAI_API_KEY");
        }),
    );

    it.effect("assembles ProviderInstance, refreshes snapshot, and merges usage limits", () =>
        Effect.gen(function* () {
            const { handle } = yield* makeInMemoryProcessHandle();
            const spawner = ChildProcessSpawner.make(() => Effect.succeed(handle));
            let probeCalls = 0;

            const driver = createCodexDriver({
                spawner,
                probeStatus: () =>
                    Effect.sync((): CodexStatusProbeResult => {
                        probeCalls += 1;
                        return {
                            installed: true,
                            version: "0.42.0",
                            status: "ready",
                            auth: { status: "authenticated", type: "chatgpt" },
                        };
                    }),
            });

            const instanceScope = yield* Scope.make();
            yield* Effect.addFinalizer(() => Scope.close(instanceScope, Exit.void));

            const instance = yield* driver
                .create(
                    {
                        instanceId: "codex-main",
                        displayName: "Codex Main",
                        environment: [{ name: "CUSTOM_ENV", value: "ok", sensitive: false }],
                        enabled: true,
                        config: {
                            ...defaultCodexSettings(),
                            customModels: [{ slug: "gpt-5.4", name: "GPT-5.4" }],
                        },
                    },
                    makeTestHost(false),
                )
                .pipe(Scope.provide(instanceScope));

            expect(instance.driverKind).toBe("codex");
            expect(instance.continuationIdentity).toStrictEqual({
                driverKind: "codex",
                continuationKey: "codex:instance:codex-main",
            });
            expect(yield* instance.snapshot.isAwaitingFirstCheck!).toBe(true);
            const subscribed = yield* Deferred.make<void>();
            const mergedObserved = yield* Deferred.make<void>();

            const updatesFiber = yield* instance.snapshot.streamChanges.pipe(
                Stream.tap((snap) =>
                    Effect.gen(function* () {
                    yield* Deferred.succeed(subscribed, undefined).pipe(Effect.ignore);
                    if (snap.usageLimits?.windows.length === 2) {
                        yield* Deferred.succeed(mergedObserved, undefined).pipe(Effect.ignore);
                    }
                    }),
                ),
                Stream.runCollect,
                Effect.forkChild,
            );
            yield* Deferred.await(subscribed);
            const refreshed = yield* instance.snapshot.refresh;

            expect(probeCalls).toBe(1);
            expect(refreshed.status).toBe("ready");
            expect(refreshed.installed).toBe(true);
            expect(refreshed.version).toBe("0.42.0");
            expect(refreshed.models.map((m) => m.slug)).toStrictEqual(["gpt-5.4"]);
            expect(yield* instance.snapshot.isAwaitingFirstCheck!).toBe(false);

            // 空窗口且非 complete 应保持快照不变
            const beforeNoop = yield* instance.snapshot.getSnapshot;
            yield* instance.snapshot.applyUsageLimits({
                checkedAt: "2026-11-25T08:00:00.000Z",
                windows: [],
            });
            expect(yield* instance.snapshot.getSnapshot).toStrictEqual(beforeNoop);

            // 稀疏合并 + authLabel 更新
            yield* instance.snapshot.applyUsageLimits({
                checkedAt: "2026-11-25T08:01:00.000Z",
                authLabel: "Pro",
                windows: [{ id: "5h", kind: "session", label: "5-hour", usedPercent: 20 }],
            });
            yield* instance.snapshot.applyUsageLimits({
                checkedAt: "2026-11-25T08:02:00.000Z",
                windows: [{ id: "7d", kind: "weekly", label: "Weekly", usedPercent: 55 }],
            });

            const afterMerge = yield* instance.snapshot.getSnapshot;
            expect(afterMerge.auth.label).toBe("Pro");
            expect(afterMerge.usageLimits?.windows.map((w) => w.id)).toStrictEqual(["5h", "7d"]);

            // 2. 确保 updatesFiber 已消费到合并后的更新，再关闭 Scope 验证流自然结束
            yield* Deferred.await(mergedObserved);
            yield* Scope.close(instanceScope, Exit.void);

            const history: ReadonlyArray<ServerProvider> = yield* Fiber.join(updatesFiber);
            expect(history.length).toBe(4); // 初始 + refresh + 两次 applyUsageLimits（空窗口那次不触发）
        }),
    );

    it.effect("returns disabled snapshot without invoking probe when instance is disabled", () =>
        Effect.gen(function* () {
            let probeCalls = 0;
            const spawner = ChildProcessSpawner.make(() => Effect.die("should not spawn"));
            const driver = createCodexDriver({
                spawner,
                probeStatus: () =>
                    Effect.sync(() => {
                        probeCalls += 1;
                        return {
                            installed: true,
                            version: "0.42.0",
                            status: "ready" as const,
                            auth: { status: "unknown" as const },
                        };
                    }),
            });

            const instance = yield* driver.create(
                {
                    instanceId: "codex-disabled",
                    displayName: "Codex Disabled",
                    environment: [],
                    enabled: false,
                    config: defaultCodexSettings(),
                },
                makeTestHost(true),
            );

            expect(instance.enabled).toBe(false);
            const snap = yield* instance.snapshot.refresh;
            expect(snap.status).toBe("disabled");
            expect(snap.enabled).toBe(false);
            expect(probeCalls).toBe(0);
        }),
    );
});