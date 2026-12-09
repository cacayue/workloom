import {
  type ProviderDriverKind,
  type ProviderInstanceId,
  type CodexSettings,
  type ServerProviderState,
  type ServerProviderAuth,
  type ServerProviderModel,
  type ProviderOptionDescriptor,
  CODEX_REASONING_OPTION_ID,
} from "@workloom/contracts";
import type { ProviderHost } from "@workloom/provider-core";
import { ChildProcessSpawner, ChildProcess } from "effect/process";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type { CreateCodexDriverOptions } from "../codex-driver.ts";
import {
  V2GetAccountResponse,
  V2ModelListResponse__ModelServiceTier,
  V2ModelListResponse__ReasoningEffortOption,
} from "../_generated/schema.gen.ts";
import * as Schema from "effect/Schema";
import { type CodexAppServerClient, makeCodexAppServerClient } from "../app-server-client.ts";
import { buildCodexClientOptions, initializeCodexClient } from "./launch.ts";
import { resolveRuntimePaths } from "./settings.ts";

export const CODEX_DRIVER_KIND: ProviderDriverKind = "codex";

const VERSION_PROBE_TIMEOUT = "5 seconds";

const ACCOUNT_PROBE_TIMEOUT = "10 seconds";

const MODEL_PROBE_TIMEOUT = "8 seconds";

const MAX_MODEL_PAGES = 20;

export interface CodexStatusProbeInput {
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

const planLabels = new Map([
    ["free", "Free"],
    ["go", "Go"],
    ["plus", "Plus"],
    ["pro", "Pro 200"],
    ["prolite", "Pro 100"],
    ["promax", "Pro 500"],
    ["self_serve_business_prolite", "Business Premium"],
    ["team", "Business"],
    ["self_serve_business_usage_based", "Business"],
    ["business", "Business"],
    ["ent26", "Enterprise"],
    ["enterprise_cbp_automation", "Enterprise"],
    ["enterprise_cbp_usage_based", "Enterprise"],
    ["enterprise", "Enterprise"],
    ["edu", "Edu"],
    ["edu_plus", "Edu"],
    ["edu_pro", "Edu"],
]);

function codexPlanLabel(planType: string) {
    const label = planLabels.get(planType);
    return label ? `ChatGPT ${label} Subscription` : "ChatGPT Subscription";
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

type ProbeModel = typeof probeModelSchema.Type;

function reasoningOption(model: ProbeModel): ProviderOptionDescriptor | undefined {
    const efforts = model.supportedReasoningEfforts ?? [];
    const defaultEffort = model.defaultReasoningEffort;
    if (!efforts.length) return;
    return {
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
    };
}

function serviceTierOption(model: ProbeModel): ProviderOptionDescriptor | undefined {
    const tiers = model.serviceTiers?.length ? model.serviceTiers.map(tier => ({ id: tier.id, label: tier.name }))
        : (model.additionalSpeedTiers ?? []).map(id => ({ id, label: id }));
    if (tiers.length === 1 && tiers[0]?.id === "fast") {
        return { type: "boolean", id: "fast", label: "Fast", currentValue: model.defaultServiceTier === "fast" };
    } else if (tiers.length) {
        const allTiers = tiers.some(tier => tier.id === "default")
            ? tiers
            : [{ id: "default", label: "Standard" }, ...tiers];
        const defaultTier = model.defaultServiceTier && allTiers.some(tier => tier.id === model.defaultServiceTier)
            ? model.defaultServiceTier
            : "default";
        return {
            type: "select",
            id: "serviceTier",
            label: "Service tier",
            options: allTiers.map(tier => ({
                ...tier,
                ...(tier.id === defaultTier ? { isDefault: true } : {}),
            })),
            currentValue: defaultTier,
        };
    }
}

function mapCodexModel(model: ProbeModel): ServerProviderModel {
    const optionDescriptors = [reasoningOption(model), serviceTierOption(model)].filter(option => option !== undefined);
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

export function makeDefaultCodexStatusProbe(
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
