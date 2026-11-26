import { join } from "node:path";
import { RunExecutorError } from "./runtime/run-executor.ts";
import { makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "./runtime/runtime-host.ts";
import { createServer } from "node:http";
import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import type { ProviderInstanceConfig, ProviderInstanceId } from "@workloom/contracts";
import type { ProviderInstance } from "@workloom/provider-core";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { createCodexDriver } from "./providers/codex/codex-driver.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";
import { loadServerSettings } from "./settings/server-settings.ts";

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
    const instanceEntries =
      configuredInstances.length > 0 ? configuredInstances : DEFAULT_PROVIDER_INSTANCES;

    const instances: ProviderInstance[] = [];
    const stateDbLayer = makeHostStateDbLayer(join(providerHost.paths.stateDir, "host-state.db"));
    const runtimeStoresLayer = sqliteRuntimeStoresLayer.pipe(Layer.provide(stateDbLayer));
    const runtimeHostLayer = makeRuntimeHostLayer({
      resolveAdapter: id => {
        const instance = instances.find(instance => instance.instanceId === id && instance.enabled);
        return instance ? Effect.succeed(instance.adapter) : Effect.fail(new RunExecutorError({
          code: "Runtime:ProviderNotFound", message: `Provider instance unavailable: ${id}`,
        }));
      },
      // The production send route and its authorization/context resolver are not installed yet.
      authorizeThreadAccess: () => { throw new Error("Send route unavailable"); },
      resolveFirstExecutionContext: () => { throw new Error("Send route unavailable"); },
      initializeProviders: Effect.gen(function* () {
        for (const [instanceId, instanceConfig] of instanceEntries) {
          if (providerDrivers.get(instanceConfig.driver) === undefined) {
            console.warn(
              `Provider driver '${instanceConfig.driver}' is not registered for instance '${instanceId}'; skipping.`,
            );
            continue;
          }

          const instance = yield* providerDrivers.create(instanceConfig.driver, {
            instanceId,
            displayName: instanceConfig.displayName,
            ...(instanceConfig.accentColor === undefined
              ? {}
              : { accentColor: instanceConfig.accentColor }),
            environment: (instanceConfig.environment ?? []).map((entry) => ({
              name: entry.name,
              value: typeof entry.value === "string" ? entry.value : "",
              sensitive: entry.sensitive,
              ...(entry.valueRedacted === undefined ? {} : { valueRedacted: entry.valueRedacted }),
            })),
            enabled: instanceConfig.enabled ?? true,
            config: instanceConfig.config,
          });

          yield* instance.snapshot.refresh;
          instances.push(instance);
        }
      }),
    }).pipe(Layer.provide(runtimeStoresLayer));

    const routes = HttpRouter.addAll([
      HttpRouter.route(
        "GET",
        "/healthz",
        Effect.succeed(HttpServerResponse.jsonUnsafe({ status: "ok" })),
      ),
      HttpRouter.route(
        "GET",
        "/api/providers",
        Effect.gen(function* () {
          const providers = yield* Effect.forEach(
            instances,
            (instance) => instance.snapshot.getSnapshot,
            { concurrency: "unbounded" },
          );
          return HttpServerResponse.jsonUnsafe({ providers });
        }),
      ),
      HttpRouter.route(
        "POST",
        "/api/providers/refresh",
        Effect.gen(function* () {
          const providers = yield* Effect.forEach(
            instances,
            (instance) => instance.snapshot.refresh,
            { concurrency: "unbounded" },
          );
          return HttpServerResponse.jsonUnsafe({ providers });
        }),
      ),
    ]);

    const host = HttpRouter.serve(routes).pipe(
      Layer.provide(
        NodeHttpServer.layer(createServer, {
          host: "127.0.0.1",
          port: Number(process.env.PORT ?? 3775),
        }),
      ),
    );

    return yield* Layer.launch(Layer.unwrap(Effect.gen(function* () {
      yield* RuntimeHost;
      return host;
    })).pipe(Layer.provide(runtimeHostLayer)));
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);