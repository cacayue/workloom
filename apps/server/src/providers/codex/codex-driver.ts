import { codexConfiguration } from "./_internal/configuration.ts";
import { parseCodexEditableConfig } from "./editable-config.ts";
import { makeCodexLease } from "./_internal/client-lease.ts";
import type { ChildProcessSpawner } from "effect/process";
import { type CreateCodexAdapterOptions, createCodexAdapter } from "./codex-adapter.ts";
import {
  type CodexStatusProbeInput,
  type CodexStatusProbeResult,
  CODEX_DRIVER_KIND,
  makeDefaultCodexStatusProbe,
} from "./_internal/status-probe.ts";
import * as Effect from "effect/Effect";
import type { ProviderInstanceId, CodexSettings } from "@workloom/contracts";
import {
  type ResolvedProviderInstanceEnvironment,
  ProviderDriverError,
  type ProviderDriver,
  defaultProviderContinuationIdentity,
  type ProviderInstance,
} from "@workloom/provider-core";
import { codexLocalSessions } from "./local-sessions.ts";
import { defaultCodexSettings, parseCodexSettings, resolveRuntimePaths } from "./_internal/settings.ts";
import { codexSkills, executeCodexCommand, workspaceCodexSkills } from "./_internal/composer.ts";
import { makeManagedCodexSnapshot } from "./_internal/managed-snapshot.ts";

export { defaultCodexSettings, parseCodexSettings } from "./_internal/settings.ts";

export { CODEX_DRIVER_KIND, type CodexStatusProbeResult } from "./_internal/status-probe.ts";

export interface CreateCodexDriverOptions {
    readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
    readonly clientInfo?: CreateCodexAdapterOptions['clientInfo'];
    readonly probeStatus?: (input: CodexStatusProbeInput) => 
        Effect.Effect<CodexStatusProbeResult>;
}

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

export function createCodexDriver(
    options: CreateCodexDriverOptions,
): ProviderDriver<CodexSettings> {
    return {
        driverKind: CODEX_DRIVER_KIND,
        historyScope: "instance",
        metadata: {
            displayName: "Codex",
            supportsMultipleInstances: true,
            hasDefaultInstance: true,
            editableFields: ["binaryPath", "homePath", "launchArgs", "customModels"],
            authGuidance: { cliCommand: "codex login" },
        },
        defaultConfig: defaultCodexSettings,
        parseEditableConfig: parseCodexEditableConfig,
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

                const { acquireClient, acquireReadClient } = yield* makeCodexLease(input.instanceId, effectiveSettings, env, options);
                const probeStatus = options.probeStatus ?? makeDefaultCodexStatusProbe(options.spawner, acquireReadClient);
                const snapshot = yield* makeManagedCodexSnapshot({
                    input,
                    settings: effectiveSettings,
                    effectiveEnabled,
                    env,
                    continuationKey: continuationIdentity.continuationKey,
                    host,
                    probeStatus,
                    userSkills: () => codexSkills(effectiveSettings, env, ""),
                });


                const adapter = createCodexAdapter({
                    applyUsageLimits: snapshot.applyUsageLimits,
                    instanceId: input.instanceId,
                    driverKind: CODEX_DRIVER_KIND,
                    settings: effectiveSettings, acquireClient, acquireReadClient,
                    env,
                    spawner: options.spawner,
                    ...(options.clientInfo === undefined ? {} : { clientInfo: options.clientInfo}),
                });
                const { homePath } = resolveRuntimePaths(effectiveSettings, env);

                return {
                    instanceId: input.instanceId,
                    driverKind: CODEX_DRIVER_KIND,
                    continuationIdentity,
                    displayName: input.displayName,
                    ...(input.accentColor === undefined ? {} : { accentColor: input.accentColor }),
                    enabled: effectiveEnabled,
                    snapshot,
                    generateThreadTitle: codexConfiguration(effectiveSettings, env, options, "title"),
                    generateConfiguration: codexConfiguration(effectiveSettings, env, options),
                    workspaceSkills: (cwd: string) => cwd ? workspaceCodexSkills(acquireClient, cwd) : codexSkills(effectiveSettings, env, ""),
                    executeCommand: (cwd: string, name: string, signal: AbortSignal) =>
                        executeCodexCommand(acquireClient, cwd || host.paths.cwd, name, signal),
                    adapter: { ...adapter, localSessions: cwd => codexLocalSessions(homePath, cwd) },
                } satisfies ProviderInstance
            })
    }
}
