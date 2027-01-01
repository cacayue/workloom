import { dispatchProbe } from "../../probe-model.ts";
import type {
  IsoDateTime,
  CodexSettings,
  ServerProvider,
  CustomModelSetting,
  ServerProviderModel,
  ServerProviderUsageLimits,
  ServerProviderState,
  ServerProviderAuth,
} from "@workloom/contracts";
import { isReasoningOptionId } from "@workloom/contracts";
import { resolveExecutable } from "../../executable-identity.ts";
import { buildCodexClientOptions } from "./launch.ts";
import { resolveRuntimePaths } from "./settings.ts";
import type { ProviderDriverCreateInput, ProviderHost, ManagedServerProvider } from "@workloom/provider-core";
import { CODEX_DRIVER_KIND, type CodexStatusProbeInput, type CodexStatusProbeResult } from "./status-probe.ts";
import { CODEX_CAPABILITIES } from "../codex-adapter.ts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import { makeManagedProviderSnapshot, mergeProviderModels } from "@workloom/provider-core";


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

function buildServerProviderSnapshot(options: {
    readonly input: ProviderDriverCreateInput<CodexSettings>;
    readonly effectiveEnabled: boolean;
    readonly continuationKey: string;
    readonly executablePath?: string;
    readonly runtimePaths: NonNullable<ServerProvider["runtimePaths"]>;
    readonly checkedAt: IsoDateTime;
    readonly installed: boolean;
    readonly version: string | null;
    readonly status: ServerProviderState;
    readonly auth: ServerProviderAuth;
    readonly models: ReadonlyArray<ServerProviderModel>;
    readonly diagnostic?: CodexStatusProbeResult["diagnostic"];
    readonly message?: string;
    readonly skills?: ServerProvider["skills"];
    readonly usageLimits?: ServerProviderUsageLimits | undefined;
}): ServerProvider {
    const diagnostic = options.diagnostic;
    const timedOut = diagnostic && (diagnostic.cause === "deadline exceeded" || Cause.isTimeoutError(diagnostic.cause));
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
        ...(options.executablePath && { executablePath: options.executablePath }),
        enabled: options.effectiveEnabled,
        installed: options.installed,
        version: options.version,
        status: options.status,
        ...(diagnostic && {
            ...(timedOut ? { unavailableReason: "probe_timeout" }
                : options.status === "error" && options.installed ? { unavailableReason: "probe_failed" } : {}),
            probeDiagnostic: {
                stage: diagnostic.stage, exitCode: diagnostic.exitCode ?? null, stderrExcerpt: null,
                cause: timedOut ? "probe_timeout" : "probe_failed",
            },
        }),
        setup: { canAuthenticate: true, canInstall: false },
        auth: options.auth,
        checkedAt: options.checkedAt,
        ...(diagnostic ? { message: timedOut ? "Codex 能力检测超时，请重新检测。" : "Codex 能力检测失败，请重新检测。" }
            : options.message === undefined ? {} : { message: options.message }),
        models: options.models,
        slashCommands: options.status === "ready" ? [{ name: "/status", description: "Codex · account/read" }] : [],
        skills: options.skills ?? [],
        ...(options.usageLimits === undefined ? {} : { usageLimits: options.usageLimits }),
    }
}

function preserveSkills(current: ServerProvider, next: ServerProvider): ServerProvider {
    if (next.status !== "ready" || current.auth.status !== next.auth.status) return next;
    if (current.auth.status === "authenticated" && (next.auth.status !== "authenticated" ||
        current.auth.type !== next.auth.type || current.auth.email !== next.auth.email)) return next;
    return { ...next, skills: current.skills };
}

export function makeManagedCodexSnapshot(options: {
    readonly input: ProviderDriverCreateInput<CodexSettings>;
    readonly settings: CodexSettings;
    readonly effectiveEnabled: boolean;
    readonly env: Readonly<Record<string, string>>;
    readonly continuationKey: string;
    readonly host: ProviderHost;
    readonly userSkills: () => Promise<ServerProvider["skills"]>;
    readonly probeStatus: (input: CodexStatusProbeInput) => Effect.Effect<CodexStatusProbeResult>;
}): Effect.Effect<ManagedServerProvider, never, Scope.Scope> {
    return Effect.gen(function* () {
        const runtimePaths = resolveRuntimePaths(options.settings, options.env);
        const baseModels = mergeProviderModels([], options.settings.customModels, mapCustomModelSetting);

        const base = { input: options.input, continuationKey: options.continuationKey, runtimePaths,
            effectiveEnabled: options.effectiveEnabled };
        const unchecked = { installed: false, version: null, auth: { status: "unknown" as const }, models: baseModels };
        const initialSnapshot = buildServerProviderSnapshot({ ...base, ...unchecked, checkedAt: nowIso(),
            status: options.effectiveEnabled ? "warning" : "disabled",
            ...(options.effectiveEnabled && { message: "Codex status check has not completed yet." }) });

        return yield* makeManagedProviderSnapshot(initialSnapshot, options.host.shouldRunBackgroundWork({
            type: "provider-status", instanceId: options.input.instanceId,
        }), Effect.gen(function* () {
            const executionOnly = yield* dispatchProbe;
            const result = yield* options.probeStatus({
                instanceId: options.input.instanceId, settings: options.settings, env: options.env, host: options.host, ...(executionOnly && { executionOnly }),
            });
            const cwd = options.host.paths.cwd;
            const launch = buildCodexClientOptions(options.settings, options.env, cwd);
            const executable = yield* Effect.promise(() => resolveExecutable(launch.binaryPath, launch.env.PATH ?? "", cwd));
            const next = buildServerProviderSnapshot({ ...base, ...result, ...(executable && { executablePath: executable.file }),
                skills: !executionOnly && result.status === "ready" ? yield* Effect.promise(options.userSkills) : [], checkedAt: nowIso(),
                models: mergeProviderModels(result.models ?? [], options.settings.customModels, mapCustomModelSetting),
            });
            return executionOnly ? (current: ServerProvider) => preserveSkills(current, next) : next;
        }), {
            probeKey: dispatchProbe,
            firstCheck: refresh => refresh.pipe(Effect.provideService(dispatchProbe, true)),
        });
    });
}
