import { makeCodexAppServerClientFromHandle } from "../codex/app-server-client.ts";
import { makeInMemoryProcessHandle } from "../codex/__tests__/fake-process.testkit.ts";
import { makeDefaultCodexStatusProbe } from "../codex/_internal/status-probe.ts";
import { defaultServerSettings } from "@workloom/contracts";
import { describe, expect, it } from "@effect/vitest";
import {
  ProviderCredentialError,
  ProviderDriverError,
  type ProviderDriver,
  type ProviderHost,
  type ProviderInstance,
} from "@workloom/provider-core";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Stream from "effect/Stream";

import { ProviderDriverRegistry } from "../driver-registry.ts";

import { ChildProcessSpawner } from "effect/process";
import { createCodexDriver, defaultCodexSettings, parseCodexSettings, CODEX_DRIVER_KIND, type CodexStatusProbeResult } from "../codex/codex-driver.ts";

it.effect("registers the Codex driver and exposes the configured instance's probe result", () =>
  Effect.gen(function* () {
    const registry = new ProviderDriverRegistry(makeTestHost());
    const probe: CodexStatusProbeResult = { installed: true, version: "1.0", status: "ready", auth: { status: "authenticated", type: "chatgpt" } };
    registry.register(createCodexDriver({
      spawner: ChildProcessSpawner.make(() => Effect.die("status probe must not spawn")),
      probeStatus: () => Effect.succeed(probe),
    }));
    expect(parseCodexSettings({ binaryPath: " /bin/codex " })).toEqual({ ...defaultCodexSettings(), binaryPath: "/bin/codex" });
    const instance = yield* registry.create(CODEX_DRIVER_KIND, {
      instanceId: "primary", displayName: "Primary", enabled: true, environment: [], config: {},
    });
    expect(yield* instance.snapshot.refresh).toMatchObject({ status: "ready", version: "1.0", auth: probe.auth });
  }),
);

interface FakeConfig {
  readonly endpoint: string;
}

function makeTestHost(): ProviderHost {
  return {
    paths: {
      cwd: "/tmp",
      baseDir: "/tmp/.workloom",
      stateDir: "/tmp/.workloom/state",
      providerStatusCacheDir: "/tmp/.workloom/state/provider-status",
      attachmentsDir: "/tmp/.workloom/state/attachments",
    },
    settings: {
      get: Effect.die("settings.get not used in registry test"),
      withSnapshot: () => Effect.die("settings.withSnapshot not used in registry test"),
      changes: Stream.never,
      subscribe: Effect.succeed(Stream.never),
    },
    shouldRunBackgroundWork: () => Effect.succeed(false),
    credentials: (_namespace, bindingId) =>
      Effect.succeed({
        binding: { owner: "workloom", key: bindingId },
        get: Effect.fail(new ProviderCredentialError({ operation: "get" })),
        set: () => Effect.fail(new ProviderCredentialError({ operation: "set" })),
        remove: Effect.fail(new ProviderCredentialError({ operation: "remove" })),
      }),
  };
}

describe("ProviderDriverRegistry", () => {
  it.effect("accepts typed ProviderDriver<Config> and passes parsed config to create", () =>
    Effect.gen(function* () {
      const registry = new ProviderDriverRegistry(makeTestHost());
      let receivedConfig: FakeConfig | undefined;

      const driver: ProviderDriver<FakeConfig> = {
        driverKind: "codex",
        metadata: { displayName: "Codex" },
        parseConfig: (raw) => {
          const record = raw as { readonly endpoint?: unknown };
          return { endpoint: String(record.endpoint ?? "default") };
        },
        defaultConfig: () => ({ endpoint: "default" }),
        create: (input) => {
          receivedConfig = input.config;
          return Effect.succeed({} as ProviderInstance);
        },
      };

      registry.register(driver);

      yield* Effect.scoped(
        registry.create("codex", {
          instanceId: "codex-1",
          displayName: "Codex 1",
          environment: [],
          enabled: true,
          config: { endpoint: "https://example.test" },
        }),
      );

      expect(receivedConfig).toStrictEqual({ endpoint: "https://example.test" });
    }),
  );

  it.effect("maps synchronous parseConfig throws to ProviderDriverError", () =>
    Effect.gen(function* () {
      const registry = new ProviderDriverRegistry(makeTestHost());
      const parseFailure = new Error("invalid config payload");

      const driver: ProviderDriver<FakeConfig> = {
        driverKind: "codex",
        metadata: { displayName: "Codex" },
        parseConfig: () => {
          throw parseFailure;
        },
        defaultConfig: () => ({ endpoint: "default" }),
        create: () => Effect.succeed({} as ProviderInstance),
      };

      registry.register(driver);

      const exit = yield* Effect.exit(
        Effect.scoped(
          registry.create("codex", {
            instanceId: "codex-bad",
            displayName: "Codex Bad",
            environment: [],
            enabled: true,
            config: null,
          }),
        ),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        const failure = Cause.squash(exit.cause);
        expect(failure).toBeInstanceOf(ProviderDriverError);
        if (failure instanceof ProviderDriverError) {
          expect(failure.driver).toBe("codex");
          expect(failure.instanceId).toBe("codex-bad");
          expect(failure.detail).toBe("invalid config payload");
          expect(failure.cause).toBe(parseFailure);
        }
      }
    }),
  );
});

it("lists registered drivers and validates a single-instance non-Codex driver", () => {
  const registry = new ProviderDriverRegistry(makeTestHost());
  registry.register(createCodexDriver({ spawner: ChildProcessSpawner.make(() => Effect.die("unused")) }));
  registry.register({
    driverKind: "local", metadata: { displayName: "Local", supportsMultipleInstances: false, editableFields: ["binaryPath"] },
    defaultConfig: () => ({}), create: () => Effect.die("unused"),
    parseEditableConfig: raw => typeof raw === "string" ? { success: true, data: { binaryPath: raw } } : { success: false },
    parseConfig: raw => {
      if (!raw || typeof raw !== "object" || !("binaryPath" in raw)) throw new Error("missing path");
      return raw;
    },
  });
  expect(registry.listDrivers()).toMatchObject([
    { driverKind: "codex", authGuidance: { cliCommand: "codex login" } },
    { driverKind: "local", supportsMultipleInstances: false, editableFields: ["binaryPath"] },
  ]);
  expect(registry.parseEditableConfig("local", "/bin/local")).toEqual({ success: true, data: { binaryPath: "/bin/local" } });
  expect(registry.parseEditableConfig("local", "bad\npath")).toEqual({ success: false });
  const one = { driver: "local", enabled: true, config: { binaryPath: "/bin/local" } };
  const validate = (providerInstances: Record<string, { driver: string; enabled: boolean; config: unknown }>) =>
    registry.validateSettings({ ...defaultServerSettings, providerInstances }, defaultServerSettings);
  validate({ one });
  expect(() => validate({ one, two: one })).toThrow("不支持多实例");
  expect(() => validate({ one: { ...one, config: {} } })).toThrow("配置无效");
});

it.effect("keeps authenticated Codex ready when the limits probe fails", () => Effect.gen(function* () {
  const peer = yield* makeInMemoryProcessHandle({
    onOutgoing: (frame, _, reply) => reply({ id: frame.id, ...(frame.method === "account/rateLimits/read"
      ? { error: { code: -32000, message: "temporarily unavailable" } }
      : { result: frame.method === "account/read" ? { account: { type: "apiKey" }, requiresOpenaiAuth: true } : { data: [] } }) })
      .pipe(Effect.orDie, Effect.asVoid),
  });
  const client = yield* makeCodexAppServerClientFromHandle(peer.handle);
  const probe = makeDefaultCodexStatusProbe(ChildProcessSpawner.make(() => Effect.die("unused")),
    () => Effect.succeed({ client, alive: () => true, initialize: {
      codexHome: "/tmp/codex", platformFamily: "unix", platformOs: "linux", userAgent: "Codex 1.0.0",
    } }));
  expect(yield* probe({ instanceId: "codex", settings: defaultCodexSettings(), env: {}, host: makeTestHost() }))
    .toMatchObject({ status: "ready", usageLimits: { windows: [], unavailable: { reason: "probeFailed" } } });
}));
