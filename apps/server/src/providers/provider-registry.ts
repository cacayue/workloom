import {
  normalizeModelSelection, THREAD_RUNTIME_MODE,
  type ProviderLogin, type ModelSelection, type ProviderDriverKind, type ProviderInteractionMode, type ProviderInstanceConfig, type ProviderInstanceId,
  type ServerProvider, type ServerSettings, type ThreadId, type ThreadProviderBinding,
} from "@workloom/contracts";
import { resolveProbeBudgetMs, ProviderDriverError, type ProviderInstance } from "@workloom/provider-core";
import { isDeepStrictEqual } from "node:util";
import { Context, Deferred, Effect, Fiber, Layer, Scope, Exit, Semaphore } from "effect";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import type { ProviderDriverRegistry } from "./driver-registry.ts";

export const instanceProbeTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) => resolveProbeBudgetMs(raw) + 5_000;
export const providersRouteTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) => instanceProbeTimeoutMs(raw) + 5_000;

function refreshInstance(instance: ProviderInstance, owner: Scope.Scope) {
  return Effect.gen(function* () {
    const done = yield* Deferred.make<Effect.Success<typeof instance.snapshot.refresh>, Effect.Error<typeof instance.snapshot.refresh>>();
    const worker = yield* instance.snapshot.refresh.pipe(Effect.onExit(exit => Deferred.done(done, exit)), Effect.forkIn(owner));
    const deadline = Effect.sleep(instanceProbeTimeoutMs()).pipe(Effect.flatMap(() => instance.snapshot.getSnapshot),
      Effect.map(prev => ({ ...prev, status: "error" as const, checkedAt: new Date().toISOString(), message: "Provider status probe timed out.",
        probeDiagnostic: { stage: "probe", exitCode: null, stderrExcerpt: null, cause: "deadline exceeded" } })));
    return yield* Deferred.await(done).pipe(Effect.raceFirst(deadline),
      Effect.ensuring(Effect.forkDetach(Fiber.interrupt(worker))));
  });
}

type Options = {
  readonly providerDrivers: ProviderDriverRegistry;
  readonly instanceEntries: ReadonlyArray<readonly [ProviderInstanceId, ProviderInstanceConfig]>;
  readonly settings?: () => ServerSettings;
  readonly preferredDefaultDrivers?: readonly ProviderDriverKind[];
  readonly cwd: string;
  readonly defaultModelSelection: ModelSelection | null;
};

function createEntry(providerDrivers: ProviderDriverRegistry, instanceId: ProviderInstanceId, config: ProviderInstanceConfig) {
  return Effect.gen(function* () {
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
      const firstCheck = instance.enabled
        ? yield* Effect.forkScoped((instance.snapshot.ensureFirstCheck ?? instance.snapshot.refresh).pipe(Effect.asVoid))
        : undefined;
      return { instance, firstCheck };
  });
}

function registryView(owner: Scope.Scope, { cwd: defaultCwd, preferredDefaultDrivers = [], defaultModelSelection, settings }: Options, entries: readonly Effect.Success<ReturnType<typeof createEntry>>[]) {
    const instances = entries.map(entry => entry.instance);
    const firstChecks = new Map(entries.map(entry => [entry.instance.instanceId, entry.firstCheck]));
    const findEnabled = (id: ProviderInstanceId) => instances.find(i => i.enabled && i.instanceId === id);
    const readyForExecution = (snapshot: ServerProvider) => snapshot.installed && snapshot.status === "ready";
    const withCapabilities = (instance: ProviderInstance, snapshot: ServerProvider) =>
      instance.adapter.getCapabilities().pipe(
        Effect.catch(() => Effect.succeed(undefined)),
        Effect.map((capabilities): ServerProvider => capabilities === undefined ? snapshot : {
          ...snapshot,
          canEnforceReadOnly: capabilities.canEnforceReadOnly === true,
          mcpReachable: capabilities.supportsMcpConfig === true && capabilities.mcpToolsReachable === true,
          compactionObservation: capabilities.compactionObservation ?? "unknown",
        }),
      );
    const snapshotWithCapabilities = (instance: ProviderInstance) =>
      instance.enabled ? instance.snapshot.getSnapshot.pipe(Effect.flatMap(snapshot => withCapabilities(instance, snapshot))) : instance.snapshot.getSnapshot;
    const initialSnapshot = (instance: ProviderInstance) => Effect.gen(function* () {
      const check = firstChecks.get(instance.instanceId);
      if (check) yield* Fiber.join(check);
      return yield* instance.snapshot.getSnapshot;
    }).pipe(Effect.timeout(instanceProbeTimeoutMs()), Effect.mapError(() => new RuntimeError("Runtime:ModelUnavailable")));
    const selectionFor = (instance: ProviderInstance, purpose: "execution" | "history") => Effect.gen(function* () {
      const snapshot = yield* initialSnapshot(instance);
      const global = settings ? settings().defaultModelSelection : defaultModelSelection;
      const configured = global?.instanceId === instance.instanceId ? global : settings?.().providerModelPreferences?.[instance.instanceId]?.defaultModelSelection;
      if (purpose === "execution" && !readyForExecution(snapshot)) return yield* Effect.fail(new RuntimeError("Runtime:ModelUnavailable"));
      const { models } = snapshot;
      const model = models.find(m => m.slug === configured?.model)
        ?? models.find(m => m.isDefault) ?? models[0];
      if (!model) return yield* Effect.fail(new Error("实例没有可用模型：" + instance.instanceId));
      return normalizeModelSelection(configured?.model === model.slug ? configured : { instanceId: instance.instanceId, model: model.slug }, model);
    });

    return {
      async login(input:ProviderLogin) {
        const instance=findEnabled(input.instanceId);
        if(!instance?.login) throw new RuntimeError("Runtime:ModelUnavailable");
        return instance.login(input);
      },
      async composer(instanceId: string) {
        const instance = findEnabled(instanceId);
        if (!instance) throw new RuntimeError("Runtime:ModelUnavailable");
        const snapshot = await Effect.runPromise(initialSnapshot(instance));
        if (snapshot.status !== "ready") throw new RuntimeError("Runtime:ModelUnavailable");
        return { instance, snapshot };
      },
      listSnapshots: Effect.forEach(instances, snapshotWithCapabilities, { concurrency: "unbounded" }),
      refreshAll: Effect.forEach(instances, i => !i.enabled ? i.snapshot.getSnapshot : refreshInstance(i, owner).pipe(Effect.flatMap(snapshot => withCapabilities(i, snapshot))), { concurrency: "unbounded" }),
      refreshOne(id: ProviderInstanceId) {
        const target = findEnabled(id);
        if (!target) return Effect.fail(new RuntimeError("Runtime:ModelUnavailable"));
        return refreshInstance(target, owner).pipe(Effect.andThen(Effect.forEach(instances, snapshotWithCapabilities, { concurrency: "unbounded" })));
      },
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
          const snapshot = await Effect.runPromise(initialSnapshot(instance));
          const model = snapshot.models.find(model => model.slug === requested.model);
          if (!model || !readyForExecution(snapshot)) throw unavailable();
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
          instance = configured ?? preferredDefaultDrivers.map(kind => instances.find(i => i.enabled && i.driverKind === kind)).find(i => i !== undefined)
            ?? instances.find(i => i.enabled);
          if (!instance) throw unavailable();
          selection = await Effect.runPromise(selectionFor(instance, "execution"));
        }
        const { supportedRuntimeModes, supportedInteractionModes } = await Effect.runPromise(instance.adapter.getCapabilities().pipe(Effect.mapError(unavailable)));
        if (!(supportedInteractionModes ?? ["default"]).includes(interactionMode ?? "default")) throw new RuntimeError("Runtime:PolicyNotAllowed");
        return { selection, supportedRuntimeModes };
      },
      async readHistory(binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) {
        if (signal?.aborted) return null;
        const instance = findEnabled(binding.instanceId);
        if (!instance) return null;
        const historyPolicy = { cwd: cwd ?? defaultCwd, runtimeMode: THREAD_RUNTIME_MODE, interactionMode: "default" } as const;
        const read = Effect.scoped(Effect.gen(function* () {
          const selection = yield* selectionFor(instance, "history").pipe(Effect.timeout(instanceProbeTimeoutMs()));
          return yield* instance.adapter.openSession({ selection, policy: historyPolicy }).pipe(
            Effect.flatMap(session => session.readThreadSnapshot({ threadId, providerThreadId: binding.providerThreadId })),
            Effect.timeout("15 seconds"),
          );
        }));
        return Effect.runPromise(read, { signal });
      },
    };
}

function liveRegistry(options: Options) {
  return Effect.gen(function* () {
    const currentEntries = () => {
      const entries = Object.entries(options.settings?.().providerInstances ?? {});
      if (!entries.length) return options.instanceEntries;
      const drivers = new Set(entries.map(([, config]) => config.driver));
      const ids = new Set(entries.map(([id]) => id));
      for (const [base, config] of options.instanceEntries) {
        if (drivers.has(config.driver)) continue;
        let id = base;
        for (let suffix = 2; ids.has(id); suffix++) id = base + "-" + suffix;
        ids.add(id);
        entries.push([id, { ...config, enabled: false }]);
      }
      return entries;
    };
    const owner = yield* Effect.scope;
    type Entry = Effect.Success<ReturnType<typeof createEntry>> & { config: ProviderInstanceConfig; scope: Scope.Closeable };
    let active = new Map<ProviderInstanceId, Entry>();
    let previous: Options["instanceEntries"] | undefined;
    let view = registryView(owner, options, []);
    const lock = Semaphore.makeUnsafe(1);
    const current = lock.withPermit(Effect.gen(function* () {
      const entries = currentEntries();
      if (isDeepStrictEqual(entries, previous)) return view;
      const next = new Map<ProviderInstanceId, Entry>();
      const staged: Scope.Closeable[] = [];
      yield* Effect.gen(function* () {
        for (const [id, config] of entries) {
          const old = active.get(id);
          if (old && isDeepStrictEqual(config, old.config)) { next.set(id, old); continue; }
          if (!options.providerDrivers.get(config.driver)) continue;
          const scope = yield* Scope.fork(owner);
          staged.push(scope);
          const item = yield* createEntry(options.providerDrivers, id, config).pipe(Scope.provide(scope));
          next.set(id, { ...item, config, scope });
        }
      }).pipe(Effect.onExit(exit => Exit.isFailure(exit)
        ? Effect.forEach(staged, scope => Scope.close(scope, exit), { discard: true }) : Effect.void));
      const retired = [...active].filter(([id, entry]) => entry !== next.get(id));
      active = next; previous = entries; view = registryView(owner, options, [...next.values()]);
      yield* Effect.forEach(retired, ([, entry]) => Scope.close(entry.scope, Exit.void), { discard: true });
      return view;
    }));
    yield* current;
    return {
      login: async (input:ProviderLogin) => (await Effect.runPromise(current)).login(input),
      composer: async (instanceId: string) => (await Effect.runPromise(current)).composer(instanceId),
      listSnapshots: current.pipe(Effect.flatMap(registry => registry.listSnapshots)),
      refreshAll: current.pipe(Effect.flatMap(registry => registry.refreshAll)),
      refreshOne: (id: ProviderInstanceId) => current.pipe(Effect.flatMap(registry => registry.refreshOne(id))),
      resolveAdapter: (id: ProviderInstanceId) => current.pipe(Effect.mapError(() => new RunExecutorError({
        code: "Runtime:ProviderNotFound", message: "Provider 配置不可用",
      })), Effect.flatMap(registry => registry.resolveAdapter(id))),
      resolveModel: async (requested: ModelSelection | undefined, mode?: ProviderInteractionMode) =>
        (await Effect.runPromise(current)).resolveModel(requested, mode),
      readHistory: async (binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) =>
        (await Effect.runPromise(current, { signal })).readHistory(binding, threadId, signal, cwd),
    };
  });
}

type Registry = Effect.Success<ReturnType<typeof liveRegistry>>;
type RegistryService = Omit<Registry,"login"> & Partial<Pick<Registry,"login">>;
export class ProviderRegistry extends Context.Service<ProviderRegistry, RegistryService>()("ProviderRegistry") {}

export function makeProviderRegistryLayer(options: Options) {
  return Layer.effect(ProviderRegistry, liveRegistry(options));
}
