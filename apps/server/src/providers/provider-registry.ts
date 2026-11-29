import {
  normalizeModelSelection, THREAD_RUNTIME_MODE,
  type FirstExecutionContext, type ModelSelection, type ProviderInstanceConfig, type ProviderInstanceId,
  type SendCommandInput, type ThreadId, type ThreadProviderBinding,
} from "@workloom/contracts";
import type { ProviderInstance } from "@workloom/provider-core";
import { Context, Effect, Fiber, Layer } from "effect";
import { resolveExecutionPolicy } from "../runtime/policy-resolver.ts";
import { RunExecutorError } from "../runtime/run-executor.ts";
import { RuntimeError } from "../runtime/runtime-errors.ts";
import type { ProviderDriverRegistry } from "./driver-registry.ts";

type Options = {
  readonly providerDrivers: ProviderDriverRegistry;
  readonly instanceEntries: ReadonlyArray<readonly [ProviderInstanceId, ProviderInstanceConfig]>;
  readonly cwd: string;
  readonly defaultModelSelection: ModelSelection | null;
};

function makeProviderRegistry({ providerDrivers, instanceEntries, cwd, defaultModelSelection }: Options) {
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
        environment: (config.environment ?? []).map((entry) => ({
          name: entry.name,
          value: typeof entry.value === "string" ? entry.value : "",
          sensitive: entry.sensitive,
          ...(entry.valueRedacted === undefined ? {} : { valueRedacted: entry.valueRedacted }),
        })),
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
      const configured = defaultModelSelection?.instanceId === instance.instanceId ? defaultModelSelection : undefined;
      const { models } = yield* instance.snapshot.getSnapshot;
      const model = models.find(m => m.slug === configured?.model)
        ?? models.find(m => m.isDefault) ?? models[0];
      if (!model) return yield* Effect.fail(new Error("实例没有可用模型：" + instance.instanceId));
      return normalizeModelSelection(configured?.model === model.slug ? configured : { instanceId: instance.instanceId, model: model.slug }, model);
    });

    return {
      listSnapshots: Effect.forEach(instances, i => i.snapshot.getSnapshot, { concurrency: "unbounded" }),
      refreshAll: Effect.forEach(instances, i => i.snapshot.refresh, { concurrency: "unbounded" }),
      resolveAdapter(id: ProviderInstanceId) {
        const instance = findEnabled(id);
        return instance ? Effect.succeed(instance.adapter) : Effect.fail(new RunExecutorError({
          code: "Runtime:ProviderNotFound", message: `Provider instance unavailable: ${id}`,
        }));
      },
      async resolveFirstExecutionContext({ selection: requested, policy: request }: SendCommandInput, slotReadonly: boolean): Promise<FirstExecutionContext> {
        const policyFor = async (instance: ProviderInstance) => resolveExecutionPolicy({
          requestedMode: request?.runtimeMode, requestedInteraction: request?.interactionMode,
          supportedModes: (await Effect.runPromise(instance.adapter.getCapabilities())).supportedRuntimeModes,
          slotReadonly, cwd,
        });
        if (requested) {
          const instance = findEnabled(requested.instanceId);
          const unavailable = () => new RuntimeError("Runtime:ModelUnavailable");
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
          return { projectId: null, worktreeId: null, checkout: null, selection: normalizeModelSelection(requested, model), policy: await policyFor(instance) };
        }
        const configured = defaultModelSelection && findEnabled(defaultModelSelection.instanceId);
        const instance = configured ?? instances.find(i => i.enabled && i.adapter.driverKind === "codex")
          ?? instances.find(i => i.enabled);
        if (!instance) throw new Error("没有启用的 Provider 实例");
        const selection = await Effect.runPromise(selectionFor(instance).pipe(Effect.timeout("15 seconds")));
        return { projectId: null, worktreeId: null, checkout: null, selection, policy: await policyFor(instance) };
      },
      async readHistory(binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal) {
        if (signal?.aborted) return null;
        const instance = findEnabled(binding.instanceId);
        if (!instance) return null;
        const read = Effect.scoped(Effect.gen(function* () {
          const selection = yield* selectionFor(instance);
          const session = yield* instance.adapter.openSession({ selection, policy: historyPolicy });
          return yield* session.readThreadSnapshot({ threadId, providerThreadId: binding.providerThreadId });
        })).pipe(Effect.timeout("15 seconds"));
        return Effect.runPromise(read, { signal });
      },
    };
  });
}

export class ProviderRegistry extends Context.Service<ProviderRegistry, Effect.Success<ReturnType<typeof makeProviderRegistry>>>()("ProviderRegistry") {}

export function makeProviderRegistryLayer(options: Options) {
  return Layer.effect(ProviderRegistry, makeProviderRegistry(options));
}
