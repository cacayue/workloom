import { probeModel } from "../probe-model.ts";
import { makeLogin } from "./auth.ts";
import { join } from "node:path";
import { Effect, Fiber } from "effect";
import {
  editableProviderConfigSchema,
  type ProviderCapabilities,
  type ServerProvider,
} from "@workloom/contracts";
import {
  defaultProviderContinuationIdentity,
  makeManagedProviderSnapshot,
  ProviderDriverError,
  resolveProbeBudgetMs,
  type ProviderDriver,
} from "@workloom/provider-core";
import { NodeServices } from "@effect/platform-node";
import { homedir } from "node:os";
import { discoverModes, loginRequired, prepare, signedIn, type Launch } from "./profile.ts";
import { isCompatibleSessionMode, configure, models as catalog } from "./models.ts";
import { discoverAntigravitySkills } from "./skills.ts";
import { openSession, readLocalHistory } from "./runtime.ts";
import { connect, failure } from "../acp/session.ts";
export const capabilities: ProviderCapabilities = {
  supportsMcpConfig: true,
  mcpToolsReachable: true,
  canEnforceReadOnly: false,
  compactionObservation: "unknown",
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: false,
  supportsRollback: false,
  supportsFork: false,
  supportsModelSelection: true,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedInteractionModes: ["default"],
  supportedRuntimeModes: [],
};

const configSchema = editableProviderConfigSchema.pick({
  binaryPath: true,
});
export function antigravityDriver(
  spawner: Launch["spawner"],
): ProviderDriver<unknown> {
  const catalogs = new Map<string, ServerProvider["models"]>();
  return {
    driverKind: "antigravity",
    metadata: {
      displayName: "Antigravity",
      hasDefaultInstance: false,
      supportsMultipleInstances: true,
      editableFields: ["binaryPath"],
    },
    defaultConfig: () => ({}),
    parseConfig: (raw) => configSchema.parse(raw ?? {}),
    parseEditableConfig: (raw) => configSchema.safeParse(raw),
    create: (input, host) =>
      Effect.gen(function* () {
        const config = configSchema.parse(input.config);
        const { instanceId, enabled, displayName, accentColor } = input;
        const env: Record<string, string> = {};
        for (const entry of input.environment) {
          if (entry.valueRedacted)
            return yield* Effect.fail(
              new ProviderDriverError({
                driver: "antigravity",
                instanceId,
                detail: "Antigravity 环境变量不可用",
              }),
            );
          env[entry.name] = entry.value;
        }

        const launch = {
          spawner,
          binary: config.binaryPath || "",
          env,
          root: join(
            host.paths.stateDir,
            "antigravity",
            Buffer.from(instanceId).toString("base64url"),
          ),
        };
        const continuationIdentity = defaultProviderContinuationIdentity({
          driverKind: "antigravity",
          instanceId,
        });
        const initial: ServerProvider = {
          instanceId,
          driver: "antigravity",
          enabled,
          installed: false,
          version: null,
          status: enabled ? "warning" : "disabled",
          ...(displayName && { displayName }),
          ...(accentColor && { accentColor }),
          continuation: { groupKey: continuationIdentity.continuationKey },
          runtimePolicyEnforcement: "client-boundary",
          supportedRuntimeModes: capabilities.supportedRuntimeModes,
          supportsFork: false,
          supportsSteer: false,
          supportsConversationRollback: false,
          supportsTextGeneration: false,
          setup: { canAuthenticate: true, canInstall: false },
          auth: { status: "unknown" },
          checkedAt: new Date().toISOString(),
          models: enabled ? (catalogs.get(instanceId) ?? []) : [],
          skills: [],
          slashCommands: [],
        };
        const probe = Effect.suspend(() => {
          // Only the model catalog may outlive a probe, never its login or installation state.
          let detected = initial;
          const inspect = Effect.gen(function* () {
            const profile = yield* prepare(launch);
            detected = { ...initial, installed: true, executablePath: profile.binary };
            const loggedIn = yield* signedIn(profile);
            detected = {
              ...detected,
              auth: { status: loggedIn ? "authenticated" : "unauthenticated" },
            };
            if (!loggedIn) return yield* Effect.fail(loginRequired);
            const { client, hello } = yield* connect(profile);
            detected = { ...detected, version: hello.agentInfo?.version ?? null };
            const modes = yield* Effect.forkScoped(discoverModes(profile, detected.version));
            const session = yield* client.agent
              .createSession({ cwd: profile.cwd, mcpServers: [] })
              .pipe(
                Effect.timeout("30 seconds"),
                Effect.mapError(() => failure("无法检测 Antigravity 模型")),
              );
            const models = catalog(session.configOptions ?? []);
            if (!models.length || !isCompatibleSessionMode(session))
              return yield* Effect.fail(failure("未能确认可用模型与 ACP 会话模式"));
            const target = yield* probeModel;
            const index = models.findIndex(model => model.slug === target && model.optionsPending);
            if (target && index >= 0) {
              const options = yield* configure(client, session.sessionId, session.configOptions ?? [], target, undefined);
              const selected = catalog(options).find(model => model.slug === target && model.isDefault);
              if (!selected) return yield* Effect.fail(failure("无法确认模型选项"));
              models[index] = { ...selected, isDefault: false };
            }
            catalogs.set(instanceId, models);
            return {
              ...detected,
              supportedRuntimeModes: yield* Fiber.join(modes),
              models,
              checkedAt: new Date().toISOString(),
              status: "ready",
              mcpReachable: hello.agentCapabilities?.mcpCapabilities?.http === true,
            } satisfies ServerProvider;
          });
          return Effect.scoped(inspect).pipe(
            Effect.timeoutOrElse({
              duration: resolveProbeBudgetMs(process.env.WORKLOOM_PROBE_TIMEOUT_MS),
              orElse: () => Effect.fail(failure("Antigravity 检测超时")),
            }),
            Effect.catch((error) => {
              const models = catalogs.get(instanceId) ?? [];
              return Effect.succeed<ServerProvider>({
                ...detected,
                models,
                status: error === loginRequired ? "warning" : "error",
                message:
                  error.message +
                  (models.length
                    ? "。上次检测的模型列表已过期，请修正配置后重新检测。"
                    : ""),
                checkedAt: new Date().toISOString(),
              });
            }),
          );
        });
        const snapshot = yield* makeManagedProviderSnapshot(
          initial,
          host.shouldRunBackgroundWork({
            type: "provider-status",
            instanceId,
          }),
          probe,
        );
        return {
          instanceId,
          driverKind: "antigravity",
          displayName,
          accentColor,
          enabled,
          continuationIdentity,
          snapshot,
          login: yield* makeLogin(launch, snapshot.refresh),
          workspaceSkills: (cwd) =>
            Effect.runPromise(
              discoverAntigravitySkills({
                cwd: cwd || host.paths.cwd,
                userHome: homedir(),
              }).pipe(Effect.provide(NodeServices.layer)),
            ),
          adapter: {
            instanceId,
            driverKind: "antigravity",
            checkAuthentication: () => Effect.scoped(Effect.gen(function* () {
              const authenticated = yield* signedIn(yield* prepare(launch));
              if (!authenticated) yield* snapshot.refresh;
              return authenticated;
            })),
            getCapabilities: () => snapshot.getSnapshot.pipe(Effect.map(current => ({
              ...capabilities,
              supportedRuntimeModes: current.supportedRuntimeModes ?? [],
              mcpToolsReachable: current.status === "ready" && current.mcpReachable === true,
            }))),
            planSelectionTransition: () =>
              Effect.succeed({ kind: "reopen-session" as const }),
            readLocalHistory: cwd => readLocalHistory(launch, cwd),
            openSession: (open) => snapshot.getSnapshot.pipe(
              Effect.flatMap(current => openSession({ ...launch, version: current.version }, open)),
            ),
          },
        };
      }),
  };
}
