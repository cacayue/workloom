import { makeLogin } from "./auth.ts";
import { join } from "node:path";
import { Effect } from "effect";
import {
  editableProviderConfigSchema,
  type ProviderCapabilities,
  type ServerProvider,
} from "@workloom/contracts";
import {
  defaultProviderContinuationIdentity,
  makeManagedProviderSnapshot,
  ProviderDriverError,
  type ProviderDriver,
} from "@workloom/provider-core";
import { NodeServices } from "@effect/platform-node";
import { homedir } from "node:os";
import { authenticated, loginRequired, type Launch } from "./profile.ts";
import { approvalMode, models as catalog } from "./models.ts";
import { discoverAntigravitySkills } from "./skills.ts";
import { openSession } from "./runtime.ts";
import { failure } from "../acp/session.ts";
const capabilities: ProviderCapabilities = {
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: false,
  supportsRollback: false,
  supportsFork: false,
  supportsModelSelection: true,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedInteractionModes: ["default"],
  supportedRuntimeModes: ["approval-required"],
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
        let last = initial;
        const probe = Effect.scoped(
          Effect.gen(function* () {
            const { client, hello, cwd } = yield* authenticated(launch);
            const session = yield* client.agent
              .createSession({ cwd, mcpServers: [] })
              .pipe(
                Effect.timeout("30 seconds"),
                Effect.mapError(() => failure("无法检测 Antigravity 模型")),
              );
            const models = catalog(session.configOptions ?? []);
            if (!models.length || !approvalMode(session))
              return yield* Effect.fail(failure("未能确认可用模型与审批模式"));
            catalogs.set(instanceId, models);
            last = {
              ...initial,
              installed: true,
              models,
              checkedAt: new Date().toISOString(),
              status: models.length ? "ready" : "warning",
              version: hello.agentInfo?.version ?? null,
              auth: { status: "authenticated" },
            };
            return last;
          }),
        ).pipe(
          Effect.catch((error) =>
            Effect.succeed<ServerProvider>({
              ...last,
              auth: {
                status: error === loginRequired ? "unauthenticated" : "unknown",
              },
              status: "error",
              message:
                error.message +
                (last.models.length
                  ? "。上次检测的模型列表已过期，请修正配置后重新检测。"
                  : ""),
              checkedAt: new Date().toISOString(),
            }),
          ),
        );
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
            getCapabilities: () => Effect.succeed(capabilities),
            planSelectionTransition: () =>
              Effect.succeed({ kind: "reopen-session" as const }),
            openSession: (open) => openSession(launch, open),
          },
        };
      }),
  };
}
