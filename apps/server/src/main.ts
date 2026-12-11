import { LOCAL_COMMAND_SCOPE } from "@workloom/contracts";
import { join } from "node:path";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import type { ProviderInstanceConfig, ProviderInstanceId } from "@workloom/contracts";
import { Cause, Effect, Exit, Layer, Runtime, Stream } from "effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { prepareProviderSpawner } from "./process/provider-process-registry.ts";
import { createThreadEventSource } from "./persistence/runtime/thread-event-source.ts";
import { createThreadReadStore } from "./persistence/runtime/thread-read-store.ts";
import { ThreadEventBus } from "./runtime/thread-event-bus.ts";
import { HostStateDb, makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { createCodexDriver } from "./providers/codex/codex-driver.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";
import { makeProviderRegistryLayer } from "./providers/provider-registry.ts";
import { resolveScratchDirectory } from "./runtime/scratch-directory.ts";
import { makeRuntimeHostLayer } from "./runtime/runtime-host.ts";
import { SettingsService, settingsLayer } from "./settings/settings-service.ts";
import { makeHttpTransport } from "./transport/http/http-server.ts";

const DEFAULT_PROVIDER_INSTANCES: ReadonlyArray<
  readonly [ProviderInstanceId, ProviderInstanceConfig]
> = [["codex", { driver: "codex", displayName: "Codex", enabled: true }]];

const program = Effect.scoped(
  Effect.gen(function* () {
    const service = yield* SettingsService;
    const settings = service.snapshot();
    const providerHost = createProviderHost(service.snapshot, service.changes.pipe(Stream.map(state => state.settings)));
    const base = yield* ChildProcessSpawner.ChildProcessSpawner;
    const { spawner, blockedWorkspaces } = yield* Effect.promise(() => prepareProviderSpawner(providerHost.paths.stateDir, base));
    const providerDrivers = new ProviderDriverRegistry(providerHost);
    providerDrivers.register(createCodexDriver({ spawner }));

    const providerLayer = makeProviderRegistryLayer({
      providerDrivers,
      preferredDefaultDrivers: ["codex"],
      settings: service.snapshot,
      instanceEntries: DEFAULT_PROVIDER_INSTANCES,
      cwd: providerHost.paths.cwd,
      defaultModelSelection: settings.defaultModelSelection,
    });
    const stateDbLayer = makeHostStateDbLayer(join(providerHost.paths.stateDir, "host-state.db"));
    const runtimeHostLayer = makeRuntimeHostLayer(scope => {
      if (scope !== LOCAL_COMMAND_SCOPE) throw new Error("非法本地主体");
    }, (mode, expected) => resolveScratchDirectory(providerHost.paths.stateDir, mode, expected), settings.continueThreadsAfterRestart, service.snapshot, blockedWorkspaces,
      kind => providerDrivers.get(kind)?.metadata.displayName ?? kind).pipe(Layer.provide(sqliteRuntimeStoresLayer));

    return yield* Layer.launch(Layer.unwrap(Effect.gen(function* () {
      const db = yield* HostStateDb;
      const bus = yield* Effect.acquireRelease(Effect.sync(() => new ThreadEventBus(createThreadEventSource(db))), bus => Effect.sync(() => bus.close()));
      const cursor = db.$client.prepare("SELECT (SELECT coalesce(max(seq),0) FROM thread_events WHERE thread_id=threads.id) AS seq FROM threads WHERE id=?");
      return makeHttpTransport(providerDrivers, bus, createThreadReadStore(db), id => {
        const row = cursor.get(id);
        return row && Number(row.seq);
      });
    })).pipe(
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
