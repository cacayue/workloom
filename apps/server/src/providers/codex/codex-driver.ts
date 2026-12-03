import { CODEX_REASONING_OPTION_ID } from "@workloom/contracts";
import type { CodexSettings, CustomModelSetting, IsoDateTime, ProviderOptionDescriptor, ProviderDriverKind, ProviderInstanceId, ServerProvider, ServerProviderAuth, ServerProviderModel, ServerProviderState, ServerProviderUsageLimits, ServerProviderUsageWindow } from "@workloom/contracts";
import { defaultProviderContinuationIdentity, ProviderDriverError,type ManagedServerProvider,type ProviderDriver,type ProviderDriverCreateInput,type ProviderHost,type ProviderInstance,type ProviderUsageLimitsReport,type ResolvedProviderInstanceEnvironment } from "@workloom/provider-core";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { CODEX_CAPABILITIES, createCodexAdapter, type CreateCodexAdapterOptions } from "./codex-adapter.ts";
import { makeCodexAppServerClient, type CodexAppServerClient } from "./app-server-client.ts";
import { buildCodexClientOptions, expandHomePath, initializeCodexClient } from "./_internal/launch.ts";
import { V2GetAccountResponse, V2ModelListResponse__ModelServiceTier, V2ModelListResponse__ReasoningEffortOption } from "./_generated/schema.gen.ts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Deferred, Ref, SchemaTransformation, Semaphore, SubscriptionRef } from "effect";
import { homedir } from "node:os";
import { join } from "node:path";
import type * as Scope from "effect/Scope";


export const CODEX_DRIVER_KIND: ProviderDriverKind = "codex";

const VERSION_PROBE_TIMEOUT = "5 seconds";
const ACCOUNT_PROBE_TIMEOUT = "10 seconds";
const MODEL_PROBE_TIMEOUT = "8 seconds";
const MAX_MODEL_PAGES = 20;

interface CodexStatusProbeInput {
    readonly instanceId: ProviderInstanceId;
    readonly settings: CodexSettings;
    readonly env: Readonly<Record<string,string>>;
    readonly host: ProviderHost
}

export interface CodexStatusProbeResult {
    readonly installed: boolean;
    readonly version: string | null;
    readonly status: Exclude<ServerProviderState, "disabled">;
    readonly auth: ServerProviderAuth;
    readonly models?: ReadonlyArray<ServerProviderModel>;
    readonly message?: string;
}

export interface CreateCodexDriverOptions {
    readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
    readonly clientInfo?: CreateCodexAdapterOptions['clientInfo'];
    readonly probeStatus?: (input: CodexStatusProbeInput) => 
        Effect.Effect<CodexStatusProbeResult>;
}

const trimmedString = Schema.String.pipe(
    Schema.decodeTo(
        Schema.String,
        SchemaTransformation.transform({
            decode: (value) => value.trim(),
            encode: (value) => value.trim(),
        })
    )
);

const trimmedNonEmptyString = trimmedString.check(
    Schema.makeFilter((value: string) => value.trim().length > 0, {
        expected: "a non-blank string",
    })
);

const providerOptionChoiceSchema = Schema.Struct({
    id: trimmedNonEmptyString,
    label: trimmedNonEmptyString,
    description: Schema.optionalKey(trimmedString),
    isDefault: Schema.optionalKey(Schema.Boolean),
});

const selectProviderOptionDescriptorSchema = Schema.Struct({
    id: trimmedNonEmptyString,
    label: trimmedNonEmptyString,
    description: Schema.optionalKey(trimmedString),
    type: Schema.Literal("select"),
    options: Schema.Array(providerOptionChoiceSchema),
    currentValue: Schema.optionalKey(trimmedString),
    promptInjectedValues: Schema.optionalKey(Schema.Array(trimmedNonEmptyString)),
    role: Schema.optionalKey(Schema.Literal("reasoning")),
});

const booleanProviderOptionDescriptorSchema = Schema.Struct({
  id: trimmedNonEmptyString,
  label: trimmedNonEmptyString,
  description: Schema.optionalKey(trimmedString),
  type: Schema.Literal("boolean"),
  currentValue: Schema.optionalKey(Schema.Boolean),
});

const providerOptionDescriptorSchema = Schema.Union([
  selectProviderOptionDescriptorSchema,
  booleanProviderOptionDescriptorSchema,
]);

const modelCapabilitiesSchema = Schema.Struct({
    optionDescriptors: Schema.optionalKey(Schema.Array(providerOptionDescriptorSchema)),
});

const customModelEntrySchema = Schema.Struct({
    slug: trimmedNonEmptyString,
    name: Schema.optionalKey(trimmedNonEmptyString),
    capabilities: Schema.optionalKey(modelCapabilitiesSchema),
});

const customModelSettingSchema = Schema.Union([
    trimmedNonEmptyString, customModelEntrySchema
])

const codexSettingsInputSchema = Schema.Struct({
    setupMode: Schema.optionalKey(Schema.Literals(["managed", "existing"])),
    binaryPath: Schema.optionalKey(trimmedString),
    enabled: Schema.optionalKey(Schema.Boolean),
    homePath: Schema.optionalKey(trimmedString),
    shadowHomePath: Schema.optionalKey(trimmedString),
    launchArgs: Schema.optionalKey(trimmedString),
    customModels: Schema.optionalKey(Schema.Array(customModelSettingSchema)),
});

const decodeCodexSettingsInput = Schema.decodeUnknownSync(codexSettingsInputSchema);

function nowIso(): IsoDateTime {
    return new Date().toISOString();
}

export function defaultCodexSettings(): CodexSettings {
  return {
    enabled: true,
    binaryPath: "",
    homePath: "",
    shadowHomePath: "",
    launchArgs: "",
    customModels: [],
  };
}

export function parseCodexSettings(raw: unknown): CodexSettings {
    if (raw === undefined || raw === null) {
        return defaultCodexSettings();
    }
    const parsed = decodeCodexSettingsInput(raw);
    return {
        ...defaultCodexSettings(),
        ...parsed
    };
};

function resolveInstanceEnvironment(
    instanceId: ProviderInstanceId,
    entries: ResolvedProviderInstanceEnvironment,
): Effect.Effect<Readonly<Record<string,string>>, ProviderDriverError> {
    const env: Record<string, string> = {};
    for(const entry of entries){
        if (entry.valueRedacted === true) {
            return Effect.fail(
                new ProviderDriverError({
                    driver: CODEX_DRIVER_KIND,
                    instanceId,
                    detail: `Environment variable '${entry.name}' is redacted and cannot be passed to Codex.`,
                }),
            );
        }
        env[entry.name] = entry.value;
    }
    return Effect.succeed(env);
}

function resolveRuntimePaths(
    settings: CodexSettings,
    env: Readonly<Record<string,string>>,
): NonNullable<ServerProvider["runtimePaths"]> {
    const homePath = 
        settings.homePath.length > 0
        ? expandHomePath(settings.homePath)
        : env.CODEX_HOME && env.CODEX_HOME.length > 0
        ? env.CODEX_HOME
            : process.env.CODEX_HOME && process.env.CODEX_HOME.length > 0
              ? process.env.CODEX_HOME : join(homedir(), ".codex");
    
    return {
        homePath, 
        shadowHomePath: settings.shadowHomePath.length > 0 ? settings.shadowHomePath : null,
    };
};

function mapCustomModelSetting(entry: CustomModelSetting): ServerProviderModel {
    if (typeof entry === 'string') {
        return {
            slug: entry,
            name: entry,
            isCustom: true,
            capabilities: null
        };
    }

    return {
        slug: entry.slug,
        name: entry.name ?? entry.slug,
        isCustom: true,
        capabilities: entry.capabilities ?? null,
    };
};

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

function parseCodexVersion(output: string): string | null {
    const match = output.match(/\b(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)\b/);
    return match?.[1] ?? null;
}

function readStreamText(
    stream: ChildProcessSpawner.ChildProcessHandle["stdout"],
): Effect.Effect<string> {
    return stream.pipe(
        Stream.decodeText(),
        Stream.mkString,
        Effect.catch(() => Effect.succeed("")),
    )
}

function probeCodexVersion(
    spawner: CreateCodexDriverOptions["spawner"],
    binaryPath: string,
    env: Readonly<Record<string, string | undefined>>,
    appServerError: string,
): Effect.Effect<CodexStatusProbeResult> {
    const command = ChildProcess.make(binaryPath, ["--version"], {
        env,
        extendEnv: false,
        forceKillAfter: "1 second",
    });
    const failed = (reason: string): CodexStatusProbeResult => ({
        installed: false,
        version: null,
        status: "error",
        auth: { status: "unknown" },
        message: `${appServerError} ${reason}`,
    });

    return Effect.scoped(Effect.gen(function* () {
        const handle = yield* spawner.spawn(command);
        const [stdout, stderr, exitCode] = yield* Effect.all(
            [readStreamText(handle.stdout), readStreamText(handle.stderr), handle.exitCode],
            { concurrency: "unbounded" },
        );
        const combined = `${stdout}\n${stderr}`.trim();
        if (exitCode !== 0) {
            return failed(`'${binaryPath} --version' exited with code ${exitCode}${combined ? `: ${combined}` : "."}`);
        }
        return {
            installed: true,
            version: parseCodexVersion(combined),
            status: "error",
            auth: { status: "unknown" },
            message: appServerError,
        } satisfies CodexStatusProbeResult;
    })).pipe(
        Effect.timeoutOrElse({
            duration: VERSION_PROBE_TIMEOUT,
            orElse: () => Effect.succeed(failed(`Timed out probing '${binaryPath} --version'.`)),
        }),
        Effect.catch((error) => Effect.succeed(failed(`'${binaryPath} --version' failed: ${error.message}`))),
    );
}

function codexPlanLabel(planType: string): string {
    switch (planType) {
        case "free": return "ChatGPT Free Subscription";
        case "go": return "ChatGPT Go Subscription";
        case "plus": return "ChatGPT Plus Subscription";
        case "pro": return "ChatGPT Pro 200 Subscription";
        case "prolite": return "ChatGPT Pro 100 Subscription";
        case "promax": return "ChatGPT Pro 500 Subscription";
        case "self_serve_business_prolite": return "ChatGPT Business Premium Subscription";
        case "team":
        case "self_serve_business_usage_based":
        case "business": return "ChatGPT Business Subscription";
        case "ent26":
        case "enterprise_cbp_automation":
        case "enterprise_cbp_usage_based":
        case "enterprise": return "ChatGPT Enterprise Subscription";
        case "edu":
        case "edu_plus":
        case "edu_pro": return "ChatGPT Edu Subscription";
        default: return "ChatGPT Subscription";
    }
}

function mapCodexAccount({ account, requiresOpenaiAuth }: V2GetAccountResponse): ServerProviderAuth {
    if (account == null) {
        return { status: requiresOpenaiAuth ? "unauthenticated" : "unknown" };
    }
    switch (account.type) {
        case "chatgpt":
            return {
                status: "authenticated",
                type: "chatgpt",
                ...(account.email ? { email: account.email } : {}),
                label: codexPlanLabel(account.planType),
            };
        case "apiKey":
            return { status: "authenticated", type: "apiKey", label: "OpenAI API Key" };
        case "amazonBedrock":
            return { status: "authenticated", type: "amazonBedrock", label: "Amazon Bedrock" };
    }
}

const probeModelSchema = Schema.Struct({
    model: Schema.String.check(Schema.isMinLength(1)),
    displayName: Schema.optionalKey(Schema.NullOr(Schema.String)),
    isDefault: Schema.optionalKey(Schema.Boolean),
    defaultReasoningEffort: Schema.optionalKey(Schema.String),
    defaultServiceTier: Schema.optionalKey(Schema.NullOr(Schema.String)),
    serviceTiers: Schema.optionalKey(Schema.Array(V2ModelListResponse__ModelServiceTier)),
    additionalSpeedTiers: Schema.optionalKey(Schema.Array(Schema.String)),
    supportedReasoningEfforts: Schema.optionalKey(Schema.Array(V2ModelListResponse__ReasoningEffortOption)),
});

const decodeModelPage = Schema.decodeUnknownEffect(Schema.Struct({
    data: Schema.Array(probeModelSchema),
    nextCursor: Schema.optionalKey(Schema.NullOr(Schema.String)),
}));
const decodeProbeInitialize = Schema.decodeUnknownEffect(Schema.Struct({
    userAgent: Schema.String,
    codexHome: Schema.optionalKey(Schema.String),
}));
const decodeAccount = Schema.decodeUnknownEffect(V2GetAccountResponse);

function mapCodexModel(model: typeof probeModelSchema.Type): ServerProviderModel {
    const efforts = model.supportedReasoningEfforts ?? [];
    const defaultEffort = model.defaultReasoningEffort;
    const optionDescriptors: ProviderOptionDescriptor[] = [];
    if (efforts.length) optionDescriptors.push({
        id: CODEX_REASONING_OPTION_ID,
        label: "Reasoning",
        type: "select",
        role: "reasoning",
        options: efforts.map(({ reasoningEffort, description }) => ({
            id: reasoningEffort,
            label: reasoningEffort === "xhigh"
                ? "Extra High"
                : reasoningEffort.charAt(0).toUpperCase() + reasoningEffort.slice(1),
            description,
            ...(reasoningEffort === defaultEffort ? { isDefault: true } : {}),
        })),
        ...(defaultEffort ? { currentValue: defaultEffort } : {}),
    });
    const tiers = model.serviceTiers?.length ? model.serviceTiers.map(tier => ({ id: tier.id, label: tier.name }))
        : (model.additionalSpeedTiers ?? []).map(id => ({ id, label: id }));
    if (tiers.length === 1 && tiers[0]?.id === "fast") {
        optionDescriptors.push({ type: "boolean", id: "fast", label: "Fast", currentValue: model.defaultServiceTier === "fast" });
    } else if (tiers.length) {
        const allTiers = tiers.some(tier => tier.id === "default")
            ? tiers
            : [{ id: "default", label: "Standard" }, ...tiers];
        const defaultTier = model.defaultServiceTier && allTiers.some(tier => tier.id === model.defaultServiceTier)
            ? model.defaultServiceTier
            : "default";
        optionDescriptors.push({
            type: "select",
            id: "serviceTier",
            label: "Service tier",
            options: allTiers.map(tier => ({
                ...tier,
                ...(tier.id === defaultTier ? { isDefault: true } : {}),
            })),
            currentValue: defaultTier,
        });
    }
    return {
        slug: model.model,
        name: model.displayName?.trim() || model.model,
        isCustom: false,
        ...(model.isDefault ? { isDefault: true } : {}),
        capabilities: optionDescriptors.length ? { optionDescriptors } : null,
    };
}

function readCodexModels(client: CodexAppServerClient) {
    return Effect.gen(function* () {
        const models: ServerProviderModel[] = [];
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        // shortcut: caps catalogs at 20 pages; revisit if supported catalogs outgrow this bound.
        for (let page = 0; page < MAX_MODEL_PAGES; page++) {
            const response = yield* client.request("model/list", cursor ? { cursor } : {}).pipe(
                Effect.flatMap(decodeModelPage),
            );
            for (const model of response.data) {
                models.push(mapCodexModel(model));
            }
            if (!response.nextCursor) return models;
            if (seenCursors.has(response.nextCursor)) {
                return yield* Effect.fail(new Error("Codex model/list repeated a pagination cursor."));
            }
            cursor = response.nextCursor;
            seenCursors.add(cursor);
        }
        return yield* Effect.fail(new Error(`Codex model/list exceeded ${MAX_MODEL_PAGES} pages.`));
    });
}

function makeDefaultCodexStatusProbe(
    spawner: CreateCodexDriverOptions["spawner"],
    clientInfo?: CreateCodexDriverOptions["clientInfo"],
): (input: CodexStatusProbeInput) => Effect.Effect<CodexStatusProbeResult> {
    return ({ settings, env, host }) => {
        const clientOptions = buildCodexClientOptions(settings, env, host.paths.cwd);
        return Effect.scoped(Effect.gen(function* () {
            const { client, initialize, account } = yield* Effect.gen(function* () {
                const client = yield* makeCodexAppServerClient(clientOptions).pipe(
                    Effect.mapError((error) => new Error(
                        `Failed to start Codex app-server${error.cause instanceof Error ? `: ${error.cause.message}` : "."}`,
                    )),
                );
                const initialize = yield* initializeCodexClient(client, clientInfo).pipe(
                    Effect.flatMap(decodeProbeInitialize),
                    Effect.mapError((error) => new Error(`initialize: ${error.message}`)),
                );
                const account = yield* client.request("account/read", {}).pipe(
                    Effect.flatMap(decodeAccount),
                    Effect.mapError((error) => new Error(`account/read: ${error.message}`)),
                );
                return { client, initialize, account };
            }).pipe(
                Effect.timeoutOrElse({
                    duration: ACCOUNT_PROBE_TIMEOUT,
                    orElse: () => Effect.fail(new Error(
                        `Timed out after ${ACCOUNT_PROBE_TIMEOUT} starting Codex app-server and reading account status.`,
                    )),
                }),
            );

            const version = initialize.userAgent.match(/\/(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/)?.[1]
                ?? parseCodexVersion(initialize.userAgent);
            const auth = mapCodexAccount(account);
            const base = { installed: true, version, auth } as const;

            if (auth.status === "unauthenticated") {
                const home = initialize.codexHome || resolveRuntimePaths(settings, env).homePath;
                return {
                    ...base,
                    status: "error",
                    models: [],
                    message: `Codex is not authenticated. Run 'codex login' with CODEX_HOME set to "${home}".`,
                } satisfies CodexStatusProbeResult;
            }

            return yield* readCodexModels(client).pipe(
                Effect.timeoutOrElse({
                    duration: MODEL_PROBE_TIMEOUT,
                    orElse: () => Effect.fail(new Error(`Timed out after ${MODEL_PROBE_TIMEOUT}.`)),
                }),
                Effect.match({
                    onSuccess: (models): CodexStatusProbeResult => ({ ...base, status: "ready", models }),
                    onFailure: (error): CodexStatusProbeResult => ({
                        ...base,
                        status: "warning",
                        models: [],
                        message: `Failed to read the Codex model list (model/list): ${error.message}`,
                    }),
                }),
            );
        })).pipe(
            Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
            Effect.catch((error) => probeCodexVersion(
                spawner,
                clientOptions.binaryPath,
                clientOptions.env,
                error.message,
            )),
        );
    };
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
    readonly usageLimits?: ServerProviderUsageLimits;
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

function makeManagedCodexSnapshot(options: {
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

        const initialSnapshot = buildServerProviderSnapshot({
            input: options.input,
            effectiveEnabled: options.effectiveEnabled,
            continuationKey: options.continuationKey,
            runtimePaths,
            checkedAt: nowIso(),
            installed: false,
            version: null,
            status: options.effectiveEnabled ? "warning" : "disabled",
            auth: { status: "unknown" },
            models: baseModels,
            ...(options.effectiveEnabled
                ? { message: "Codex status check has not completed yet." }
                : {}),
        });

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
                            input: options.input,
                            effectiveEnabled: false,
                            continuationKey: options.continuationKey,
                            runtimePaths,
                            checkedAt: nowIso(),
                            installed: false,
                            version: null,
                            status: "disabled",
                            auth: { status: "unknown" },
                            models: baseModels,
                            ...(current.usageLimits === undefined ? {} : { usageLimits: current.usageLimits }),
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
                        input: options.input,
                        effectiveEnabled: true,
                        continuationKey: options.continuationKey,
                        runtimePaths,
                        checkedAt: nowIso(),
                        installed: result.installed,
                        version: result.version,
                        status: result.status,
                        auth:
                        result.auth.status === "authenticated" && current.auth.status === "authenticated" &&
                        result.auth.type === current.auth.type &&
                        result.auth.label === undefined && current.auth.label !== undefined
                            ? { ...result.auth, label: current.auth.label }
                            : result.auth,
                        models: mergeProviderModels(result.models ?? [], options.settings.customModels),
                        ...(result.message === undefined ? {} : { message: result.message }),
                        ...(current.usageLimits === undefined ? {} : { usageLimits: current.usageLimits }),
                    }),
                ).pipe(Effect.tap(() => Ref.set(awaitingFirstCheck, false)));
            })
        );
        const ensureFirstCheck = yield* Effect.cached(refreshSnapshot);
        const refresh = Ref.get(awaitingFirstCheck).pipe(
            Effect.flatMap((pending) => pending ? ensureFirstCheck : refreshSnapshot),
        );

        const applyUsageLimits: ManagedServerProvider['applyUsageLimits'] = (update) => {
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
        };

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
            applyUsageLimits,
        } satisfies ManagedServerProvider;
    });
}

export function createCodexDriver(
    options: CreateCodexDriverOptions,
): ProviderDriver<CodexSettings> {
    const probeStatus = options.probeStatus ?? 
    makeDefaultCodexStatusProbe(options.spawner, options.clientInfo);

    return {
        driverKind: CODEX_DRIVER_KIND,
        metadata: {
            displayName: "Codex",
            supportsMultipleInstances: true,
            hasDefaultInstance: true,
        },
        defaultConfig: defaultCodexSettings,
        parseConfig: parseCodexSettings,
        create: (input, host) =>
            Effect.gen(function* () {
                const effectiveEnabled = input.enabled && input.config.enabled;
                const effectiveSettings: CodexSettings = {
                    ...input.config,
                    enabled: effectiveEnabled,
                };

                const env = yield* resolveInstanceEnvironment(input.instanceId, input.environment);
                const continuationIdentity = defaultProviderContinuationIdentity({
                    driverKind: CODEX_DRIVER_KIND,
                    instanceId: input.instanceId,
                });

                const adapter = createCodexAdapter({
                    instanceId: input.instanceId,
                    driverKind: CODEX_DRIVER_KIND,
                    settings: effectiveSettings,
                    env,
                    spawner: options.spawner,
                    ...(options.clientInfo === undefined ? {} : { clientInfo: options.clientInfo}),
                });

                const snapshot = yield* makeManagedCodexSnapshot({
                    input,
                    settings: effectiveSettings,
                    effectiveEnabled,
                    env,
                    continuationKey: continuationIdentity.continuationKey,
                    host,
                    probeStatus,
                });


                return {
                    instanceId: input.instanceId,
                    driverKind: CODEX_DRIVER_KIND,
                    continuationIdentity,
                    displayName: input.displayName,
                    ...(input.accentColor === undefined ? {} : { accentColor: input.accentColor }),
                    enabled: effectiveEnabled,
                    snapshot,
                    adapter,
                } satisfies ProviderInstance
            })
    }
}
