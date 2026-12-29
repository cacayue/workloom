import type { ServerProvider, ServerProviderModel, CustomModelSetting, ServerProviderUsageWindow, ServerProviderUsageLimits, ServerProviderAuth } from "@workloom/contracts";
import type { ManagedServerProvider, ProviderUsageLimitsReport } from "../driver/snapshot.ts";
import { Effect, type Scope, Ref, Semaphore, SubscriptionRef, Deferred, Stream } from "effect";

export function mergeProviderModels (
    discovered: ReadonlyArray<ServerProviderModel>,
    customSettings: ReadonlyArray<CustomModelSetting>,
    project: (entry: CustomModelSetting) => ServerProviderModel,
): ReadonlyArray<ServerProviderModel> {
    const bySlug = new Map<string, ServerProviderModel>();
    for(const model of discovered){
        bySlug.set(model.slug, model);
    }
    for(const entry of customSettings){
        const mapped = project(entry);
        const previous = bySlug.get(mapped.slug);
        bySlug.set(mapped.slug, previous ? {
            ...previous, isCustom: true,
            ...(typeof entry !== "string" && entry.name !== undefined && { name: mapped.name }),
            ...(typeof entry !== "string" && entry.capabilities !== undefined && { capabilities: mapped.capabilities }),
        } : mapped);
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
    };
}

function applyUsageLimits(snapshotRef: SubscriptionRef.SubscriptionRef<ServerProvider>, update: ProviderUsageLimitsReport) {
    if (update.windows.length === 0 && update.complete !== true) {
        return Effect.void;
    }

    return SubscriptionRef.update(snapshotRef, (current) => ({
        ...current,
        auth: 
            update.authLabel === undefined || current.auth.status !== "authenticated"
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

export function makeManagedProviderSnapshot(initial: ServerProvider, background: Effect.Effect<boolean>, probe: Effect.Effect<ServerProvider>): Effect.Effect<ManagedServerProvider, never, Scope.Scope> {
    return Effect.gen(function* () {
        const snapshotRef = yield* SubscriptionRef.make(initial);
        // A refresh must observe a probe started after the call; interrupted probes never publish a generation.
        let started = 0;
        let generation = 0;
        const pending = yield* Ref.make(initial.enabled);
        const lock = Semaphore.makeUnsafe(1);
        const closed = yield* Deferred.make<void>();
        yield* Effect.addFinalizer(() => Deferred.succeed(closed, undefined));
        const refresh = Effect.gen(function* () {
            const target = started + 1;
            return yield* lock.withPermit(Effect.gen(function* () {
                if (!initial.enabled || generation >= target) return yield* SubscriptionRef.get(snapshotRef);
                const ticket = ++started;
                const next = yield* probe;
                const result = yield* SubscriptionRef.updateAndGet(snapshotRef, current => ({
                    ...next, auth: refreshedAuth(next.auth, current.auth),
                    ...(current.usageLimits && next.auth.status === "authenticated" &&
                        current.auth.status === "authenticated" && next.auth.type === current.auth.type &&
                        next.auth.email === current.auth.email &&
                        (!next.usageLimits || current.usageLimits.checkedAt > next.usageLimits.checkedAt) &&
                        { usageLimits: current.usageLimits }),
                }));
                generation = ticket;
                yield* Ref.set(pending, false);
                return result;
            }));
        });
        const ensureFirstCheck = yield* Effect.cached(refresh);
        if (initial.enabled && (yield* background)) yield* Effect.forkScoped(ensureFirstCheck);
        return { getSnapshot: SubscriptionRef.get(snapshotRef), refresh, ensureFirstCheck,
            isAwaitingFirstCheck: Ref.get(pending),
            streamChanges: SubscriptionRef.changes(snapshotRef).pipe(Stream.interruptWhen(Deferred.await(closed))),
            applyUsageLimits: update => applyUsageLimits(snapshotRef, update),
        };
    });
}
