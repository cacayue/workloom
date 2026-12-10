import type {
  IsoDateTime,
  CodexSettings,
  ServerProvider,
  CustomModelSetting,
  ServerProviderModel,
  ServerProviderUsageWindow,
  ServerProviderUsageLimits,
  ServerProviderState,
  ServerProviderAuth,
} from "@workloom/contracts";
import { isReasoningOptionId } from "@workloom/contracts";
import { resolveRuntimePaths } from "./settings.ts";
import type { ProviderUsageLimitsReport, ProviderDriverCreateInput, ProviderHost, ManagedServerProvider } from "@workloom/provider-core";
import { CODEX_DRIVER_KIND, type CodexStatusProbeInput, type CodexStatusProbeResult } from "./status-probe.ts";
import { CODEX_CAPABILITIES } from "../codex-adapter.ts";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import { SubscriptionRef, Ref, Semaphore, Deferred } from "effect";
import * as Stream from "effect/Stream";

import { nowIso } from "./session-events.ts";

function mapCustomModelSetting(entry: CustomModelSetting): ServerProviderModel {
    if (typeof entry === 'string') {
        return {
            slug: entry,
            name: entry,
            isCustom: true,
            capabilities: null
        };
    }

    const options = entry.capabilities?.optionDescriptors ?? [];
    // turn/start has one effort and one serviceTier; aliases must not advertise extra controls.
    const effort = options.find(o => o.type === "select" && isReasoningOptionId(o.id));
    const tier = options.find(o => o.type === "select" && o.id === "serviceTier")
        ?? options.find(o => o.type === "boolean" && o.id === "fast");
    const optionDescriptors = options.filter(o => o === effort || o === tier);
    return {
        slug: entry.slug,
        name: entry.name ?? entry.slug,
        isCustom: true,
        capabilities: optionDescriptors.length ? { optionDescriptors } : null,
    };
}

function mergeProviderModels (
    discovered: ReadonlyArray<ServerProviderModel>,
    customSettings: ReadonlyArray<CustomModelSetting>,
): ReadonlyArray<ServerProviderModel> {
    const bySlug = new Map<string, ServerProviderModel>();
    for(const model of discovered){
        bySlug.set(model.slug, model);
    }
    for(const entry of customSettings){
        const mapped = mapCustomModelSetting(entry);
        bySlug.set(mapped.slug, mapped);
    }
    return [...bySlug.values()];
}

function mergeUsageWindows(
    previous: ReadonlyArray<ServerProviderUsageWindow>,
    incoming: ReadonlyArray<ServerProviderUsageWindow>,
    complete: boolean,
): ReadonlyArray<ServerProviderUsageWindow> {
    if (complete) {
        return [...incoming];
    }
    const byId = new Map<string, ServerProviderUsageWindow>();
    for(const window of previous){
        byId.set(window.id, window);
    }
    for(const window of incoming){
        byId.set(window.id, window);
    }

    return [...byId.values()]
}

function buildUsageLimits(
    current: ServerProviderUsageLimits | undefined,
    update: ProviderUsageLimitsReport
): ServerProviderUsageLimits {
    const complete = update.complete === true;
    const windows = mergeUsageWindows(current?.windows ?? [], update.windows, complete);

    return {
        checkedAt: update.checkedAt,
        windows,
        ...(current?.zeroSpendCap === undefined ? {} : { zeroSpendCap: current.zeroSpendCap }),
        ...(current?.credentialFingerprint === undefined ? {}
            : {credentialFingerprint: current.credentialFingerprint}),
        ...(current?.resetCredits === undefined ? {} : { resetCredits: current.resetCredits }),
        ...(current?.externalUsage === undefined ? {} :  { externalUsage: current.externalUsage } ),
        ...(!complete && current?.unavailable !== undefined ? 
            { unavailable: current.unavailable } : {}
        ),
    };
}

function buildServerProviderSnapshot(options: {
    readonly input: ProviderDriverCreateInput<CodexSettings>;
    readonly effectiveEnabled: boolean;
    readonly continuationKey: string;
    readonly runtimePaths: NonNullable<ServerProvider["runtimePaths"]>;
    readonly checkedAt: IsoDateTime;
    readonly installed: boolean;
    readonly version: string | null;
    readonly status: ServerProviderState;
    readonly auth: ServerProviderAuth;
    readonly models: ReadonlyArray<ServerProviderModel>;
    readonly message?: string;
    readonly usageLimits?: ServerProviderUsageLimits | undefined;
}): ServerProvider {
    return {
        instanceId: options.input.instanceId,
        driver: CODEX_DRIVER_KIND,
        ...(options.input.displayName === undefined
            ? {}
            : { displayName: options.input.displayName }),
        ...(options.input.accentColor === undefined
            ? {}
            : { accentColor: options.input.accentColor }),
        continuation: { groupKey: options.continuationKey },
        runtimePolicyEnforcement: "native",
        supportsFork: CODEX_CAPABILITIES.supportsFork,
        supportedRuntimeModes: CODEX_CAPABILITIES.supportedRuntimeModes,
        supportsConversationRollback: CODEX_CAPABILITIES.supportsRollback,
        supportsSteer: CODEX_CAPABILITIES.supportsSteer,
        supportsTextGeneration: false,
        runtimePaths: options.runtimePaths,
        enabled: options.effectiveEnabled,
        installed: options.installed,
        version: options.version,
        status: options.status,
        auth: options.auth,
        checkedAt: options.checkedAt,
        ...(options.message === undefined ? {} : { message: options.message }),
        models: options.models,
        slashCommands: [],
        skills: [],
        ...(options.usageLimits === undefined ? {} : { usageLimits: options.usageLimits }),
    }
}

function applyUsageLimits(snapshotRef: SubscriptionRef.SubscriptionRef<ServerProvider>, update: ProviderUsageLimitsReport) {
    if (update.windows.length === 0 && update.complete !== true) {
        return Effect.void;
    }

    return SubscriptionRef.update(snapshotRef, (current) => ({
        ...current,
        auth: 
            update.authLabel === undefined
                ? current.auth
                : { ...current.auth, label: update.authLabel },
        usageLimits: buildUsageLimits(current.usageLimits, update),
    }));
}

function refreshedAuth(auth: ServerProviderAuth, previous: ServerProviderAuth) {
    if (auth.status === "authenticated" && previous.status === "authenticated" && auth.type === previous.type &&
        auth.label === undefined && previous.label !== undefined) return { ...auth, label: previous.label };
    return auth;
}

export function makeManagedCodexSnapshot(options: {
    readonly input: ProviderDriverCreateInput<CodexSettings>;
    readonly settings: CodexSettings;
    readonly effectiveEnabled: boolean;
    readonly env: Readonly<Record<string, string>>;
    readonly continuationKey: string;
    readonly host: ProviderHost;
    readonly probeStatus: (input: CodexStatusProbeInput) => Effect.Effect<CodexStatusProbeResult>;
}): Effect.Effect<ManagedServerProvider, never, Scope.Scope> {
    return Effect.gen(function* () {
        const runtimePaths = resolveRuntimePaths(options.settings, options.env);
        const baseModels = mergeProviderModels([], options.settings.customModels);

        const base = { input: options.input, continuationKey: options.continuationKey, runtimePaths,
            effectiveEnabled: options.effectiveEnabled };
        const unchecked = { installed: false, version: null, auth: { status: "unknown" as const }, models: baseModels };
        const initialSnapshot = buildServerProviderSnapshot({ ...base, ...unchecked, checkedAt: nowIso(),
            status: options.effectiveEnabled ? "warning" : "disabled",
            ...(options.effectiveEnabled && { message: "Codex status check has not completed yet." }) });

        const snapshotRef = yield* SubscriptionRef.make(initialSnapshot);
        const awaitingFirstCheck = yield* Ref.make(options.effectiveEnabled);
        const refreshLock = Semaphore.makeUnsafe(1);
        const closedSignal = yield* Deferred.make<void>();

        yield* Effect.addFinalizer(() => 
            Deferred.succeed(closedSignal, undefined).pipe(Effect.asVoid),
        );

        const refreshSnapshot = Semaphore.withPermit(
            refreshLock,
            Effect.gen(function* () {
                if (!options.effectiveEnabled) {
                    yield* Ref.set(awaitingFirstCheck, false);
                    return yield* SubscriptionRef.updateAndGet(snapshotRef, (current) => 
                        buildServerProviderSnapshot({
                            ...base, ...unchecked, checkedAt: nowIso(), status: "disabled",
                            usageLimits: current.usageLimits,
                        }),
                    );
                }

                const result = yield* options.probeStatus({
                    instanceId: options.input.instanceId,
                    settings: options.settings,
                    env: options.env,
                    host: options.host,
                });

                return yield* SubscriptionRef.updateAndGet(snapshotRef, (current) => 
                      buildServerProviderSnapshot({
                        ...base, ...result, checkedAt: nowIso(), auth: refreshedAuth(result.auth, current.auth),
                        models: mergeProviderModels(result.models ?? [], options.settings.customModels),
                        usageLimits: current.usageLimits,
                    }),
                ).pipe(Effect.tap(() => Ref.set(awaitingFirstCheck, false)));
            })
        );
        const ensureFirstCheck = yield* Effect.cached(refreshSnapshot);
        const refresh = Ref.get(awaitingFirstCheck).pipe(
            Effect.flatMap((pending) => pending ? ensureFirstCheck : refreshSnapshot),
        );

        if (options.effectiveEnabled) {
            const shouldProbe = yield* options.host.shouldRunBackgroundWork({
                type: "provider-status",
                instanceId: options.input.instanceId,
            });
            if (shouldProbe) {
                yield* Effect.forkScoped(ensureFirstCheck);
            }
        }

        return {
            getSnapshot: SubscriptionRef.get(snapshotRef),
            isAwaitingFirstCheck: Ref.get(awaitingFirstCheck),
            ensureFirstCheck,
            refresh,
            streamChanges: SubscriptionRef.changes(snapshotRef).pipe(
                Stream.interruptWhen(Deferred.await(closedSignal)),
            ),
            applyUsageLimits: update => applyUsageLimits(snapshotRef, update),
        } satisfies ManagedServerProvider;
    });
}
