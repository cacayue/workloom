import { LOCAL_COMMAND_SCOPE } from "@workloom/contracts";
import { join } from "node:path";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import type { ProviderInstanceConfig, ProviderInstanceId } from "@workloom/contracts";
import { Cause, Effect, Exit, Layer, Runtime, Stream } from "effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { prepareProviderSpawner } from "./process/provider-process-registry.ts";
import { makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { createCodexDriver } from "./providers/codex/codex-driver.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";
import { makeProviderRegistryLayer } from "./providers/provider-registry.ts";
import { resolveScratchDirectory } from "./runtime/scratch-directory.ts";
import { makeRuntimeHostLayer } from "./runtime/runtime-host.ts";
import { SettingsService, settingsLayer } from "./settings/settings-service.ts";
import { HttpTransportLive } from "./transport/http/http-server.ts";

const DEFAULT_PROVIDER_INSTANCES: ReadonlyArray<
  readonly [ProviderInstanceId, ProviderInstanceConfig]
> = [["codex", { driver: "codex", displayName: "Codex", enabled: true }]];

const program = Effect.scoped(
  Effect.gen(function* () {
    const service = yield* SettingsService;
    const settings = service.snapshot();
    const providerHost = createProviderHost(service.snapshot, service.changes.pipe(Stream.map(state => state.settings)));
    const base = yield* ChildProcessSpawner.ChildProcessSpawner;
    const spawner = yield* Effect.promise(() => prepareProviderSpawner(providerHost.paths.stateDir, base));
    const providerDrivers = new ProviderDriverRegistry(providerHost);
    providerDrivers.register(createCodexDriver({ spawner }));

    const configuredInstances = Object.entries(settings.providerInstances);
    const providerLayer = makeProviderRegistryLayer({
      providerDrivers,
      settings: service.snapshot,
      instanceEntries: configuredInstances.length > 0 ? configuredInstances : DEFAULT_PROVIDER_INSTANCES,
      cwd: providerHost.paths.cwd,
      defaultModelSelection: settings.defaultModelSelection,
    });
    const stateDbLayer = makeHostStateDbLayer(join(providerHost.paths.stateDir, "host-state.db"));
    const runtimeHostLayer = makeRuntimeHostLayer(scope => {
      if (scope !== LOCAL_COMMAND_SCOPE) throw new Error("非法本地主体");
    }, (mode, expected) => resolveScratchDirectory(providerHost.paths.stateDir, mode, expected), settings.continueThreadsAfterRestart, service.snapshot).pipe(Layer.provide(sqliteRuntimeStoresLayer));

    return yield* Layer.launch(HttpTransportLive.pipe(
      Layer.provide(runtimeHostLayer),
      Layer.provide(providerLayer),
      Layer.provide(stateDbLayer),
    ));
  }),
).pipe(Effect.provide(settingsLayer), Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program, {
  teardown: (exit, onExit) => {
    if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) onExit(0);
    else Runtime.defaultTeardown(exit, onExit);
  },
});
