import { threadRoutes } from "./thread-routes.ts";
import { join } from "node:path";
import { RunExecutorError } from "./runtime/run-executor.ts";
import { makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { makeRuntimeHostLayer } from "./runtime/runtime-host.ts";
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
    const policy = { cwd: providerHost.paths.cwd, runtimeMode: "read-only", interactionMode: "default" } as const;
    const selectionFor = async (instance: ProviderInstance) => {
      const configured = settings.defaultModelSelection;
      const { models } = await Effect.runPromise(instance.snapshot.getSnapshot);
      const model = models.find(m => m.slug === configured?.model && configured.instanceId === instance.instanceId)
        ?? models.find(m => m.isDefault) ?? models[0];
      if (!model) throw new Error("实例没有可用模型：" + instance.instanceId);
      return configured?.instanceId === instance.instanceId && configured.model === model.slug
        ? configured : { instanceId: instance.instanceId, model: model.slug };
    };
    const runtimeHostLayer = makeRuntimeHostLayer({
      resolveAdapter: id => {
        const instance = instances.find(instance => instance.instanceId === id && instance.enabled);
        return instance ? Effect.succeed(instance.adapter) : Effect.fail(new RunExecutorError({
          code: "Runtime:ProviderNotFound", message: `Provider instance unavailable: ${id}`,
        }));
      },
      authorizeThreadAccess: scope => { if (scope !== "local") throw new Error("非法本地主体"); },
      resolveFirstExecutionContext: async () => {
        const enabled = instances.filter(i => i.enabled);
        const instance = enabled.find(i => i.instanceId === settings.defaultModelSelection?.instanceId)
          ?? enabled.find(i => i.adapter.driverKind === "codex") ?? enabled[0];
        if (!instance) throw new Error("没有启用的 Provider 实例");
        return { projectId: null, worktreeId: null, checkout: null, selection: await selectionFor(instance), policy };
      },
      readHistory: async (binding, threadId) => {
        const instance = instances.find(i => i.enabled && i.instanceId === binding.instanceId);
        if (!instance) return null;
        const selection = await selectionFor(instance);
        return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
          const session = yield* instance.adapter.openSession({ selection, policy });
          return yield* session.readThreadSnapshot({ threadId, providerThreadId: binding.providerThreadId });
        })));
      },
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
      ...threadRoutes,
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

    return yield* Layer.launch(host.pipe(Layer.provide(runtimeHostLayer)));
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);