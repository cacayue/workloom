import {
  normalizeModelSelection, THREAD_RUNTIME_MODE,
  type ModelSelection, type ProviderInteractionMode, type ProviderInstanceConfig, type ProviderInstanceId,
  type ServerSettings, type ThreadId, type ThreadProviderBinding,
} from "@workloom/contracts";
import { ProviderDriverError, type ProviderInstance } from "@workloom/provider-core";
import { isDeepStrictEqual } from "node:util";
import { Context, Effect, Fiber, Layer, ScopedRef, Semaphore } from "effect";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import type { ProviderDriverRegistry } from "./driver-registry.ts";

const PROBE_TIMEOUT = "30 seconds";

type Options = {
  readonly providerDrivers: ProviderDriverRegistry;
  readonly instanceEntries: ReadonlyArray<readonly [ProviderInstanceId, ProviderInstanceConfig]>;
  readonly settings?: () => ServerSettings;
  readonly cwd: string;
  readonly defaultModelSelection: ModelSelection | null;
};

function makeProviderRegistry({ providerDrivers, instanceEntries, cwd, defaultModelSelection, settings }: Options) {
  return Effect.gen(function* () {
    const instances: ProviderInstance[] = [];
    const firstChecks = new Map<ProviderInstanceId, Fiber.Fiber<void>>();
    for (const [instanceId, config] of instanceEntries) {
      if (providerDrivers.get(config.driver) === undefined) {
        console.warn(`Provider driver '${config.driver}' is not registered for instance '${instanceId}'; skipping.`);
        continue;
      }

      const instance = yield* providerDrivers.create(config.driver, {
        instanceId,
        displayName: config.displayName,
        ...(config.accentColor === undefined ? {} : { accentColor: config.accentColor }),
        environment: yield* Effect.forEach(config.environment ?? [], entry =>
          typeof entry.value === "string" ? Effect.succeed({ ...entry, value: entry.value }) : Effect.fail(
            new ProviderDriverError({ driver: config.driver, instanceId, detail: `No secret resolver for environment variable '${entry.name}'.` }),
          )),
        enabled: config.enabled ?? true,
        config: config.config,
      });
      instances.push(instance);
      if (instance.enabled) {
        const firstCheck = instance.snapshot.ensureFirstCheck ?? instance.snapshot.refresh;
        firstChecks.set(instanceId, yield* Effect.forkScoped(firstCheck.pipe(Effect.asVoid)));
      }
    }

    const historyPolicy = { cwd, runtimeMode: THREAD_RUNTIME_MODE, interactionMode: "default" } as const;
    const findEnabled = (id: ProviderInstanceId) => instances.find(i => i.enabled && i.instanceId === id);
    const selectionFor = (instance: ProviderInstance) => Effect.gen(function* () {
      const firstCheck = firstChecks.get(instance.instanceId);
      if (firstCheck) yield* Fiber.join(firstCheck);
      const global = settings ? settings().defaultModelSelection : defaultModelSelection;
      const configured = global?.instanceId === instance.instanceId ? global : settings?.().providerModelPreferences?.[instance.instanceId]?.defaultModelSelection;
      const { models } = yield* instance.snapshot.getSnapshot;
      const model = models.find(m => m.slug === configured?.model)
        ?? models.find(m => m.isDefault) ?? models[0];
      if (!model) return yield* Effect.fail(new Error("实例没有可用模型：" + instance.instanceId));
      return normalizeModelSelection(configured?.model === model.slug ? configured : { instanceId: instance.instanceId, model: model.slug }, model);
    });

    return {
      listSnapshots: Effect.forEach(instances, i => i.snapshot.getSnapshot, { concurrency: "unbounded" }),
      refreshAll: Effect.forEach(instances, i => i.snapshot.refresh, { concurrency: "unbounded" }).pipe(Effect.timeout(PROBE_TIMEOUT)),
      resolveAdapter(id: ProviderInstanceId) {
        const instance = findEnabled(id);
        return instance ? Effect.succeed(instance.adapter) : Effect.fail(new RunExecutorError({
          code: "Runtime:ProviderNotFound", message: `Provider instance unavailable: ${id}`,
        }));
      },
      async resolveModel(requested: ModelSelection | undefined, interactionMode?: ProviderInteractionMode) {
        let instance: ProviderInstance | undefined;
        let selection: ModelSelection;
        const unavailable = () => new RuntimeError("Runtime:ModelUnavailable");
        if (requested) {
          instance = findEnabled(requested.instanceId);
          if (!instance) throw unavailable();
          const snapshot = await Effect.runPromise(instance.snapshot.getSnapshot);
          const model = snapshot.models.find(model => model.slug === requested.model);
          if (!model || !snapshot.installed || snapshot.status !== "ready") throw unavailable();
          const seen = new Set<string>();
          for (const { id, value } of requested.options ?? []) {
            const descriptor = model.capabilities?.optionDescriptors?.find(option => option.id === id);
            if (!descriptor || seen.has(id) || !(descriptor.type === "select"
              ? descriptor.options.some(choice => choice.id === value)
              : typeof value === "boolean")) throw unavailable();
            seen.add(id);
          }
          selection = normalizeModelSelection(requested, model);
        } else {
          const global = settings ? settings().defaultModelSelection : defaultModelSelection;
          const configured = global && findEnabled(global.instanceId);
          instance = configured ?? instances.find(i => i.enabled && i.adapter.driverKind === "codex")
            ?? instances.find(i => i.enabled);
          if (!instance) throw unavailable();
          selection = await Effect.runPromise(selectionFor(instance).pipe(Effect.timeout(PROBE_TIMEOUT), Effect.mapError(unavailable)));
        }
        if (instance.driverKind === "codex" && interactionMode === "plan") throw new RuntimeError("Runtime:PolicyNotAllowed");
        const { supportedRuntimeModes } = await Effect.runPromise(instance.adapter.getCapabilities().pipe(Effect.mapError(unavailable)));
        return { selection, supportedRuntimeModes };
      },
      async readHistory(binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal) {
        if (signal?.aborted) return null;
        const instance = findEnabled(binding.instanceId);
        if (!instance) return null;
        const read = Effect.scoped(Effect.gen(function* () {
          const selection = yield* selectionFor(instance).pipe(Effect.timeout(PROBE_TIMEOUT));
          return yield* instance.adapter.openSession({ selection, policy: historyPolicy }).pipe(
            Effect.flatMap(session => session.readThreadSnapshot({ threadId, providerThreadId: binding.providerThreadId })),
            Effect.timeout("15 seconds"),
          );
        }));
        return Effect.runPromise(read, { signal });
      },
    };
  });
}

function liveRegistry(options: Options) {
  return Effect.gen(function* () {
    const currentEntries = () => {
      const entries = Object.entries(options.settings?.().providerInstances ?? {});
      return entries.length ? entries : options.instanceEntries;
    };
    const acquire = (entries: Options["instanceEntries"]) => makeProviderRegistry({ ...options, instanceEntries: entries })
      .pipe(Effect.map(registry => ({ entries, registry })));
    const ref = yield* ScopedRef.fromAcquire(acquire(currentEntries()));
    const lock = yield* Semaphore.make(1);
    const current = lock.withPermit(Effect.gen(function* () {
      const entries = currentEntries();
      const previous = ScopedRef.getUnsafe(ref);
      if (isDeepStrictEqual(entries, previous.entries)) return previous.registry;
      yield* ScopedRef.set(ref, acquire(entries));
      return ScopedRef.getUnsafe(ref).registry;
    }));
    return {
      listSnapshots: current.pipe(Effect.flatMap(registry => registry.listSnapshots)),
      refreshAll: current.pipe(Effect.flatMap(registry => registry.refreshAll)),
      resolveAdapter: (id: ProviderInstanceId) => current.pipe(Effect.mapError(() => new RunExecutorError({
        code: "Runtime:ProviderNotFound", message: "Provider 配置不可用",
      })), Effect.flatMap(registry => registry.resolveAdapter(id))),
      resolveModel: async (requested: ModelSelection | undefined, mode?: ProviderInteractionMode) =>
        (await Effect.runPromise(current)).resolveModel(requested, mode),
      readHistory: async (binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal) =>
        (await Effect.runPromise(current, { signal })).readHistory(binding, threadId, signal),
    };
  });
}

export class ProviderRegistry extends Context.Service<ProviderRegistry, Effect.Success<ReturnType<typeof liveRegistry>>>()("ProviderRegistry") {}

export function makeProviderRegistryLayer(options: Options) {
  return Layer.effect(ProviderRegistry, liveRegistry(options));
}
