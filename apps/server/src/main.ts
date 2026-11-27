import { createServer } from "node:http";
import { join } from "node:path";
import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import type { ProviderInstanceConfig, ProviderInstanceId } from "@workloom/contracts";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { createCodexDriver } from "./providers/codex/codex-driver.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";
import { makeProviderRegistryLayer, ProviderRegistry } from "./providers/provider-registry.ts";
import { makeRuntimeHostLayer } from "./runtime/runtime-host.ts";
import { loadServerSettings } from "./settings/server-settings.ts";
import { threadRoutes } from "./thread-routes.ts";

const DEFAULT_PROVIDER_INSTANCES: ReadonlyArray<
  readonly [ProviderInstanceId, ProviderInstanceConfig]
> = [["codex", { driver: "codex", displayName: "Codex", enabled: true }]];

const program = Effect.scoped(
  Effect.gen(function* () {
    const settings = yield* Effect.promise(() => loadServerSettings());
    const providerHost = createProviderHost(settings);
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const providerDrivers = new ProviderDriverRegistry(providerHost);
    providerDrivers.register(createCodexDriver({ spawner }));

    const configuredInstances = Object.entries(settings.providerInstances);
    const providerLayer = makeProviderRegistryLayer({
      providerDrivers,
      instanceEntries: configuredInstances.length > 0 ? configuredInstances : DEFAULT_PROVIDER_INSTANCES,
      cwd: providerHost.paths.cwd,
      defaultModelSelection: settings.defaultModelSelection,
    });
    const stateDbLayer = makeHostStateDbLayer(join(providerHost.paths.stateDir, "host-state.db"));
    const runtimeHostLayer = makeRuntimeHostLayer(scope => {
      if (scope !== "local") throw new Error("非法本地主体");
    }).pipe(Layer.provide(sqliteRuntimeStoresLayer));

    const routes = HttpRouter.addAll([
      ...threadRoutes,
      HttpRouter.route("GET", "/healthz", Effect.succeed(HttpServerResponse.jsonUnsafe({ status: "ok" }))),
      HttpRouter.route("GET", "/api/providers", ProviderRegistry.use(registry =>
        Effect.map(registry.listSnapshots, providers => HttpServerResponse.jsonUnsafe({ providers })),
      )),
      HttpRouter.route("POST", "/api/providers/refresh", ProviderRegistry.use(registry =>
        Effect.map(registry.refreshAll, providers => HttpServerResponse.jsonUnsafe({ providers })),
      )),
    ]);

    return yield* Layer.launch(HttpRouter.serve(routes).pipe(
      Layer.provide(NodeHttpServer.layer(createServer, {
        host: "127.0.0.1",
        port: Number(process.env.PORT ?? 3775),
      })),
      Layer.provide(runtimeHostLayer),
      Layer.provide(providerLayer),
      Layer.provide(stateDbLayer),
    ));
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);
