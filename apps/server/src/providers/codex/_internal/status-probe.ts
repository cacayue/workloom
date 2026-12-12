import type { ServerProviderUsageLimits } from "@workloom/contracts";
import { readLimits } from "./usage-limits.ts";
import type { AcquireClient } from "./client-lease.ts";
import { resolveProbeBudgetMs, runLayeredProbe, type ProbeStageError } from "@workloom/provider-core";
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
import { type ChildProcessSpawner, ChildProcess } from "effect/process";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type { CreateCodexDriverOptions } from "../codex-driver.ts";
import type {
  V2GetAccountResponse,
  V2ModelListResponse__Model,
} from "../_generated/schema.gen.ts";
import type { CodexAppServerClient } from "../app-server-client.ts";
import { buildCodexClientOptions } from "./launch.ts";
import { resolveRuntimePaths } from "./settings.ts";

export const CODEX_DRIVER_KIND: ProviderDriverKind = "codex";

const VERSION_PROBE_TIMEOUT = "5 seconds";



const MAX_MODEL_PAGES = 20;

export interface CodexStatusProbeInput {
    readonly instanceId: ProviderInstanceId;
    readonly settings: CodexSettings;
    readonly env: Readonly<Record<string,string>>;
    readonly host: ProviderHost
}

export interface CodexStatusProbeResult {
    readonly usageLimits?: ServerProviderUsageLimits;
    readonly diagnostic?: ProbeStageError;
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
        Stream.runFold(() => "", (prefix, chunk) => prefix.length >= 512 ? prefix : prefix + chunk.slice(0, 512 - prefix.length)),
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
            return failed(`Codex --version exited with code ${exitCode}.`);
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
            orElse: () => Effect.succeed(failed("Codex --version timed out.")),
        }),
        Effect.catch(() => Effect.succeed(failed("Codex --version failed."))),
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

type ProbeModel = V2ModelListResponse__Model;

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
            const response = yield* client.request("model/list", cursor ? { cursor } : {});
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
    acquire: AcquireClient,
): (input: CodexStatusProbeInput) => Effect.Effect<CodexStatusProbeResult> {
    return ({ settings, env, host }) => Effect.suspend(() => {
        let initialized: { version: string | null } | undefined;
        const budget = resolveProbeBudgetMs(process.env.WORKLOOM_PROBE_TIMEOUT_MS);
        return runLayeredProbe(stage => Effect.scoped(Effect.gen(function* () {
            const { client, initialize } = yield* stage("connect", acquire(host.paths.cwd));
            const version = parseCodexVersion(initialize.userAgent);
            initialized = { version };
            const account = yield* stage("auth", client.request("account/read", {}));
            const auth = mapCodexAccount(account);
            const base = { installed: true, version, auth };
            if (auth.status === "unauthenticated") {
                const home = initialize.codexHome || resolveRuntimePaths(settings, env).homePath;
                return { ...base, status: "error", models: [], message: `Codex is not authenticated. Run 'codex login' with CODEX_HOME set to "${home}".` } satisfies CodexStatusProbeResult;
            }
            const status = yield* stage("model/list", readCodexModels(client), true).pipe(Effect.match({
                onSuccess: (models): CodexStatusProbeResult => ({ ...base, status: "ready", models }),
                onFailure: (error): CodexStatusProbeResult => ({ ...base, status: "warning", models: [], diagnostic: error, message: error.message }),
            }));
            if (auth.status !== "authenticated") return status;
            const usageLimits = yield* stage("limits", readLimits(client), true).pipe(
                Effect.catch(error => Effect.succeed({
                    checkedAt: new Date().toISOString(), windows: [], unavailable: { reason: "probeFailed" as const, message: error.message },
                })),
            );
            return { ...status, usageLimits };
        })).pipe(Effect.catch((error): Effect.Effect<CodexStatusProbeResult, ProbeStageError> => {
            if (initialized) return Effect.succeed({ installed: true, version: initialized.version, auth: { status: "unknown" }, status: "error", diagnostic: error, message: error.message } satisfies CodexStatusProbeResult);
            const launch = buildCodexClientOptions(settings, env, host.paths.cwd);
            return stage("version", probeCodexVersion(spawner, launch.binaryPath, launch.env, error.message)).pipe(Effect.map(result => ({ ...result, diagnostic: error })));
        })), budget).pipe(
            Effect.catch(error => Effect.succeed({ installed: !!initialized, version: initialized?.version ?? null, status: "error", auth: { status: "unknown" }, diagnostic: error, message: error.message } satisfies CodexStatusProbeResult)),
        );
    });
}
