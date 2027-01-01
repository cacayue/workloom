import { measureRuntime } from "../shared/measurement-context.ts";
import { supportsInteraction } from "../shared/interaction-mode.ts";
import { registryEntries } from "../shared/provider-instances.ts";
import { acceptsBinding, attachBindings, compatibleConfig, currentBindingOwners } from "../shared/native-bindings.ts";
import { isMcpReachable } from "../shared/mcp-reachability.ts";
import { instanceProbeTimeoutMs } from "./probe-timeout.ts";
import { dispatchProbe, probeModel } from "./probe-model.ts";
import { executableModes, findInvalidModelOption } from "./snapshot-policy.ts";
import {
  getProviderSnapshotUnavailableReason, normalizeModelSelection, THREAD_RUNTIME_MODE,
  type ProviderCapabilities, type ProviderLogin, type ModelSelection, type ProviderDriverKind, type ProviderInteractionMode, type ProviderInstanceConfig, type ProviderInstanceId,
  type ServerProvider, type ServerSettings, type ThreadId, type ThreadProviderBinding,
} from "@workloom/contracts";
import { ProviderDriverError, type ProviderAdapter, type ProviderInstance } from "@workloom/provider-core";
import { isDeepStrictEqual } from "node:util";
import { Context, Deferred, Effect, Fiber, Layer, Scope, Exit, Semaphore } from "effect";
import { RunExecutorError, RuntimeError } from "../shared/runtime-errors.ts";
import type { ProviderDriverRegistry } from "./driver-registry.ts";

export { instanceProbeTimeoutMs };
export const providersRouteTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) => instanceProbeTimeoutMs(raw) + 5_000;

// Keep a timeout visible to every reader, including dispatch, until a newer probe finishes.
function monitoredSnapshot(instance: ProviderInstance, owner: Scope.Scope) {
  // Serialize probe outcomes, but let readers use the published snapshot during a refresh.
  const refreshLock = Semaphore.makeUnsafe(1);
  let failure: string | undefined;
  const getSnapshot = instance.snapshot.getSnapshot.pipe(Effect.map((snapshot): ServerProvider =>
    failure ? { ...snapshot, status: "error", message: failure, supportedRuntimeModes: [] } : snapshot));
  let pending = 0;
  let epoch = 0;
  let latest: { model: string; check: Promise<ServerProvider> } | undefined;
  const refresh = Effect.acquireUseRelease(
    Effect.sync(() => { pending++; }),
    () => refreshLock.withPermit(refreshInstance(instance, owner).pipe(
      Effect.onExit(exit => Effect.sync(() => {
        failure = Exit.isFailure(exit) ? "能力检测已中断，请重新检测。"
          : exit.value.status === "error" ? exit.value.message ?? "能力检测失败，请重新检测。" : undefined;
      })),
    )),
    () => Effect.sync(() => { pending--; epoch++; }),
  );
  return {
    ...instance.snapshot, getSnapshot,
    refresh: Effect.suspend(() => { latest = undefined; return refresh; }),
    checkForDispatch(model: string) {
      if (latest?.model === model) return latest.check;
      const check = Effect.runPromise(refresh.pipe(
        Effect.provideService(probeModel, model), Effect.provideService(dispatchProbe, true),
      )).finally(() => { if (latest?.check === check) latest = undefined; });
      latest = { model, check };
      return check;
    },
    // Capture both registry probes and driver-owned refreshes (e.g. after login).
    readAuthority() {
      const current = epoch;
      const driverEpoch = instance.snapshot.refreshEpoch?.();
      if (pending || (instance.snapshot.refreshEpoch && driverEpoch === undefined)) return undefined;
      return () => !pending && current === epoch && driverEpoch === instance.snapshot.refreshEpoch?.();
    },
  };
}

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
  readonly providersBlocked?: () => boolean;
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
      if (instance.instanceId !== instanceId || instance.driverKind !== config.driver ||
          instance.adapter.instanceId !== instanceId || instance.adapter.driverKind !== config.driver ||
          instance.continuationIdentity.driverKind !== config.driver) {
        return yield* Effect.fail(new ProviderDriverError({
          driver: config.driver, instanceId, detail: "Provider instance identity mismatch.",
        }));
      }
      const firstCheck = instance.enabled
        ? yield* Effect.forkScoped((instance.snapshot.ensureFirstCheck ?? instance.snapshot.refresh).pipe(Effect.asVoid))
        : undefined;
      const snapshot = monitoredSnapshot(instance, yield* Effect.scope);
      return { instance: { ...instance, snapshot }, firstCheck };
  });
}

type RegisteredInstance = Effect.Success<ReturnType<typeof createEntry>>["instance"];
type DispatchAuthority = {
  readonly capabilities: ProviderCapabilities;
  readonly isCurrent: () => boolean;
};
type DispatchCheck = { readonly adapter: ProviderAdapter };
type ResolvedModel = {
  readonly selection: ModelSelection;
  readonly supportedRuntimeModes: ProviderCapabilities["supportedRuntimeModes"];
  readonly authority?: DispatchAuthority;
};

function registryView({ providerDrivers, cwd: defaultCwd, preferredDefaultDrivers = [], defaultModelSelection, settings }: Options, entries: readonly Effect.Success<ReturnType<typeof createEntry>>[]) {
    const instances = entries.map(entry => entry.instance);
    const firstChecks = new Map(entries.map(entry => [entry.instance.instanceId, entry.firstCheck]));
    const findEnabled = (id: ProviderInstanceId) => instances.find(i => i.enabled && i.instanceId === id);
    const modelUnavailable = (snapshot: ServerProvider) => new RuntimeError("Runtime:ModelUnavailable", undefined,
      snapshot.auth.status === "unauthenticated" ? { reason: "unauthenticated" } : undefined);
    const readyForExecution = (snapshot: ServerProvider) => getProviderSnapshotUnavailableReason(snapshot) === undefined;
    const withCapabilities = (instance: ProviderInstance, snapshot: ServerProvider) =>
      instance.adapter.getCapabilities().pipe(
        Effect.catch(() => Effect.succeed(undefined)),
        Effect.map((capabilities): ServerProvider => capabilities === undefined ? {
          ...snapshot, availability: "unavailable", unavailableReason: "capabilities_unavailable",
          supportedRuntimeModes: [], canEnforceReadOnly: false, mcpReachable: false,
        } : {
          ...snapshot,
          supportedRuntimeModes: executableModes(snapshot, capabilities),
          canEnforceReadOnly: capabilities.canEnforceReadOnly === true,
          mcpReachable: readyForExecution(snapshot) && isMcpReachable(capabilities),
          compactionObservation: capabilities.compactionObservation ?? "unknown",
        }),
      );
    const snapshotWithCapabilities = (instance: ProviderInstance) =>
      instance.enabled ? instance.snapshot.getSnapshot.pipe(Effect.flatMap(snapshot => withCapabilities(instance, snapshot))) : instance.snapshot.getSnapshot;
    const firstCheck = (instance: ProviderInstance) => Effect.gen(function* () {
      const check = firstChecks.get(instance.instanceId);
      if (check) yield* Fiber.join(check);
    }).pipe(Effect.timeout(instanceProbeTimeoutMs()), Effect.mapError(() => new RuntimeError("Runtime:ModelUnavailable")));
    const initialSnapshot = (instance: ProviderInstance) => firstCheck(instance).pipe(Effect.andThen(instance.snapshot.getSnapshot));
    const historySelection = (instance: ProviderInstance) => Effect.gen(function* () {
      const snapshot = yield* initialSnapshot(instance);
      const global = settings ? settings().defaultModelSelection : defaultModelSelection;
      const configured = global?.instanceId === instance.instanceId ? global : null;
      const { models } = snapshot;
      const model = models.find(m => m.slug === configured?.model) ?? models.find(m => m.isDefault) ?? models[0];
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
        if (!readyForExecution(snapshot)) throw new RuntimeError("Runtime:ModelUnavailable");
        return { instance, snapshot };
      },
      cachedSnapshots: Effect.forEach(instances, i => i.snapshot.getSnapshot),
      listSnapshots: Effect.forEach(instances, snapshotWithCapabilities, { concurrency: "unbounded" }),
      refreshAll: Effect.forEach(instances, i => !i.enabled ? i.snapshot.getSnapshot : i.snapshot.refresh.pipe(Effect.flatMap(snapshot => withCapabilities(i, snapshot))), { concurrency: "unbounded" }),
      refreshOne(id: ProviderInstanceId, model?: string) {
        const target = findEnabled(id);
        if (!target) return Effect.fail(new RuntimeError("Runtime:ModelUnavailable"));
        return target.snapshot.refresh.pipe(Effect.provideService(probeModel, model), Effect.andThen(Effect.forEach(instances, snapshotWithCapabilities, { concurrency: "unbounded" })));
      },
      resolveAdapter(id: ProviderInstanceId) {
        const instance = findEnabled(id);
        return instance ? Effect.succeed(instance.adapter) : Effect.fail(new RunExecutorError({
          code: "Runtime:ProviderNotFound", message: `Provider instance unavailable: ${id}`,
        }));
      },
      async resolveModel(requested: ModelSelection | undefined, interactionMode?: ProviderInteractionMode, refresh = false, dispatch?: DispatchCheck): Promise<ResolvedModel> {
        const unavailable = () => new RuntimeError("Runtime:ModelUnavailable");
        const global = requested ?? (settings ? settings().defaultModelSelection : defaultModelSelection) ?? undefined;
        const instance = global ? findEnabled(global.instanceId)
          : preferredDefaultDrivers.map(kind => instances.find(i => i.enabled && i.driverKind === kind)).find(i => i !== undefined)
            ?? instances.find(i => i.enabled);
        if (!instance || (dispatch && instance.adapter !== dispatch.adapter)) throw unavailable();

        const force = refresh && requested !== undefined;
        const strict = force || dispatch !== undefined;
        const target = global?.model;
        const probe = (model: string) => measureRuntime("model_refresh", () => instance.snapshot.checkForDispatch(model));
        if (force) {
          await measureRuntime("model_snapshot", () => Effect.runPromise(firstCheck(instance)));
          const checked = await probe(requested.model);
          if (!readyForExecution(checked)) throw modelUnavailable(checked);
        }

        const observed = await measureRuntime("model_snapshot", async () => {
          if (!force) await Effect.runPromise(firstCheck(instance));
          const isCurrent = strict ? instance.snapshot.readAuthority() : undefined;
          if (strict && !isCurrent) throw unavailable();
          const snapshot = await Effect.runPromise(instance.snapshot.getSnapshot);
          return { snapshot, isCurrent };
        });
        const { isCurrent } = observed;
        let { snapshot } = observed;
        if (!readyForExecution(snapshot)) throw modelUnavailable(snapshot);
        if (!strict && global?.options?.length && snapshot.models.find(model => model.slug === target)?.optionsPending) {
          snapshot = await probe(global.model);
          if (!readyForExecution(snapshot)) throw modelUnavailable(snapshot);
        }
        const model = target === undefined ? snapshot.models.find(item => item.isDefault) ?? snapshot.models[0]
          : snapshot.models.find(item => item.slug === target);
        if (!model || findInvalidModelOption(model, global?.options)) throw modelUnavailable(snapshot);
        const selection = normalizeModelSelection(global ?? { instanceId: instance.instanceId, model: model.slug }, model);
        const capabilities = await Effect.runPromise(instance.adapter.getCapabilities().pipe(Effect.mapError(unavailable)));
        if (isCurrent) {
          if (!isCurrent()) throw unavailable();
        } else {
          const latest = await Effect.runPromise(instance.snapshot.getSnapshot);
          const current = latest.models.find(item => item.slug === selection.model);
          // Another ACP target's probe may not include the options validated above.
          if (!readyForExecution(latest) || !current ||
              (!current.optionsPending && findInvalidModelOption(current, selection.options))) throw modelUnavailable(latest);
          snapshot = latest;
        }
        if (!supportsInteraction(capabilities, interactionMode)) throw new RuntimeError("Runtime:PolicyNotAllowed");
        return {
          selection, supportedRuntimeModes: executableModes(snapshot, capabilities),
          ...(dispatch && isCurrent && { authority: { capabilities, isCurrent } }),
        };
      },
      async readHistory(binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) {
        if (signal?.aborted) return null;
        const instance = findEnabled(binding.instanceId);
        if (!instance || !acceptsBinding(instance.adapter, threadId, binding.providerThreadId)) return null;
        const thread = { threadId, providerThreadId: binding.providerThreadId, purpose: "import" as const };
        const scope = providerDrivers.get(instance.driverKind)?.historyScope;
        const importCwd = scope === "instance" ? defaultCwd : cwd ?? defaultCwd;
        if (instance.adapter.readLocalHistory) {
          const read = instance.adapter.readLocalHistory(importCwd);
          return Effect.runPromise(read(thread).pipe(Effect.timeout("15 seconds")), { signal });
        }
        const historyPolicy = { cwd: importCwd, runtimeMode: THREAD_RUNTIME_MODE, interactionMode: "default" } as const;
        const read = Effect.scoped(Effect.gen(function* () {
          const selection = yield* historySelection(instance).pipe(Effect.timeout(instanceProbeTimeoutMs()));
          return yield* instance.adapter.openSession({ selection, policy: historyPolicy }).pipe(
            Effect.flatMap(session => session.readThreadSnapshot(thread)),
            Effect.timeout("15 seconds"),
          );
        }));
        return Effect.runPromise(read, { signal });
      },
    };
}

function liveRegistry(options: Options) {
  return Effect.gen(function* () {
    let previousSettings: ServerSettings | undefined;
    const owner = yield* Effect.scope;
    type Entry = Effect.Success<ReturnType<typeof createEntry>> & { config: ProviderInstanceConfig; scope: Scope.Closeable };
    const seen = new Set<ProviderInstanceId>();
    let active = new Map<ProviderInstanceId, Entry>();
    let previous: Options["instanceEntries"] | undefined;
    const blocked = registryView(options, []);
    let view = blocked;
    const lock = Semaphore.makeUnsafe(1);
    const current = lock.withPermit(Effect.gen(function* () {
      if (options.providersBlocked?.()) return blocked;
      const settings = options.settings?.();
      const entries = registryEntries(settings?.providerInstances ?? {}, options.instanceEntries);
      if (settings === previousSettings && isDeepStrictEqual(entries, previous)) return view;
      const isCurrent = currentBindingOwners(options.providerDrivers.stateDir);
      if (isDeepStrictEqual(entries, previous) && [...active.values()].every(entry => isCurrent(entry.instance.adapter))) {
        previousSettings = settings;
        return view;
      }
      const next = new Map<ProviderInstanceId, Entry>();
      const staged: Scope.Closeable[] = [];
      yield* Effect.gen(function* () {
        for (const [id, config] of entries) {
          const old = active.get(id);
          if (old && isCurrent(old.instance.adapter) && isDeepStrictEqual(config, old.config)) { next.set(id, old); continue; }
          if (!options.providerDrivers.get(config.driver)) continue;
          const scope = yield* Scope.fork(owner);
          staged.push(scope);
          const item = yield* createEntry(options.providerDrivers, id, config).pipe(Scope.provide(scope));
          const compatible = old && isDeepStrictEqual(old.instance.continuationIdentity, item.instance.continuationIdentity) &&
            compatibleConfig(old.config, config);
          item.instance.adapter = attachBindings(options.providerDrivers.stateDir, item.instance.adapter, seen.has(id) && !compatible, old?.instance.adapter);
          next.set(id, { ...item, config, scope });
        }
      }).pipe(Effect.onExit(exit => Exit.isFailure(exit)
        ? Effect.forEach(staged, scope => Scope.close(scope, exit), { discard: true }) : Effect.void));
      const retired = [...active].filter(([id, entry]) => entry !== next.get(id));
      for (const [id] of entries) seen.add(id);
      previousSettings = settings;
      active = next; previous = entries; view = registryView(options, [...next.values()]);
      yield* Effect.forEach(retired, ([, entry]) => Scope.close(entry.scope, Exit.void), { discard: true });
      return view;
    }));
    yield* current;
    return {
      login: async (input:ProviderLogin) => (await Effect.runPromise(current)).login(input),
      composer: async (instanceId: string) => (await Effect.runPromise(current)).composer(instanceId),
      cachedSnapshots: Effect.suspend(() => (options.providersBlocked?.() ? blocked : view).cachedSnapshots),
      listSnapshots: current.pipe(Effect.flatMap(registry => registry.listSnapshots)),
      refreshAll: current.pipe(Effect.flatMap(registry => registry.refreshAll)),
      refreshOne: (id: ProviderInstanceId, model?: string) => current.pipe(Effect.flatMap(registry => registry.refreshOne(id, model))),
      resolveAdapter: (id: ProviderInstanceId) => current.pipe(Effect.mapError(() => new RunExecutorError({
        code: "Runtime:ProviderNotFound", message: "Provider 配置不可用",
      })), Effect.flatMap(registry => registry.resolveAdapter(id))),
      resolveModel: async (requested: ModelSelection | undefined, mode?: ProviderInteractionMode, refresh = false, dispatch?: DispatchCheck): Promise<ResolvedModel> => {
        const registry = await Effect.runPromise(current);
        const resolved = await registry.resolveModel(requested, mode, refresh, dispatch);
        if (registry !== await Effect.runPromise(current)) throw new RuntimeError("Runtime:ModelUnavailable");
        const authority = resolved.authority;
        if (!authority) return resolved;
        const id = resolved.selection.instanceId;
        const config = active.get(id)?.config;
        // The native send can yield after validation. Recheck the live target, not unrelated settings.
        return { ...resolved, authority: { ...authority, isCurrent: () => {
          if (!authority.isCurrent() || options.providersBlocked?.() || active.get(id)?.instance.adapter !== dispatch?.adapter) return false;
          const settings = options.settings?.();
          return (settings === previousSettings || isDeepStrictEqual(config,
            registryEntries(settings?.providerInstances ?? {}, options.instanceEntries).find(([key]) => key === id)?.[1]));
        } } };
      },
      async readHistory(binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) {
        const registry = await Effect.runPromise(current, { signal });
        const snapshot = await registry.readHistory(binding, threadId, signal, cwd);
        return registry === await Effect.runPromise(current, { signal }) ? snapshot : null;
      },
    };
  });
}

type Registry = Effect.Success<ReturnType<typeof liveRegistry>>;
type RegistryService = Omit<Registry, "login" | "cachedSnapshots"> & Partial<Pick<Registry, "login" | "cachedSnapshots">>;
export class ProviderRegistry extends Context.Service<ProviderRegistry, RegistryService>()("ProviderRegistry") {}

export function makeProviderRegistryLayer(options: Options) {
  return Layer.effect(ProviderRegistry, liveRegistry(options));
}
