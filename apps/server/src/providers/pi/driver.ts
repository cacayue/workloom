import { isAbsolute, join, relative, sep } from "node:path";
import { Effect } from "effect";
import {
  editableProviderConfigSchema,
  type ProviderCapabilities,
  type ServerProvider,
  type ServerProviderModel,
} from "@workloom/contracts";
import {
  defaultProviderContinuationIdentity,
  makeManagedProviderSnapshot,
  ProviderDriverError,
  ProviderSessionError,
  type ProviderDriver,
} from "@workloom/provider-core";
import { connect, list, record, task, type Launch, type Rpc } from "./rpc.ts";
import { openSession } from "./session.ts";

export const capabilities: ProviderCapabilities = {
  supportsMcpConfig: true,
  mcpToolsReachable: true,
  canEnforceReadOnly: true,
  compactionObservation: "post_notification",
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: false,
  supportsRollback: false,
  supportsFork: false,
  supportsModelSelection: true,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedInteractionModes: ["default"],
  supportedRuntimeModes: ["read-only", "approval-required", "full-access"],
};

async function skills(rpc: Rpc, cwd: string): Promise<ServerProvider["skills"]> {
  const { commands } = await rpc.call("get_commands");
  return list(commands).flatMap((command) => {
    if (command.source !== "skill" || typeof command.name !== "string")
      return [];
    const path = record(command.sourceInfo).path;
    if (typeof path !== "string") return [];
    const local = cwd && relative(cwd, path);
    const project = local && !isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep);
    return [
      {
        name: command.name.replace(/^skill:/u, ""),
        path,
        scope: project ? "project" : "user",
        enabled: true,
        description: String(command.description ?? ""),
      },
    ];
  });
}

async function discover(rpc: Rpc) {
  const models: ServerProviderModel[] = [];
  for (const model of list((await rpc.call("get_available_models")).models)) {
    if (typeof model.provider !== "string" || typeof model.id !== "string")
      continue;
    const slug = model.provider + "/" + model.id;
    const entry = {
      slug,
      name: model.provider + " · " + String(model.name ?? model.id),
      isCustom: false,
    };
    if (!model.reasoning) {
      models.push({ ...entry, capabilities: null });
      continue;
    }
    try {
      await rpc.call("set_model", {
        provider: model.provider,
        modelId: model.id,
      });
    } catch (error) {
      if (
        !(error instanceof ProviderSessionError) ||
        error.code !== "pi.modelUnavailable"
      )
        throw error;
      continue;
    }
    const { levels } = await rpc.call("get_available_thinking_levels");
    const options = Array.isArray(levels)
      ? levels.map(String).map((id) => ({ id, label: id }))
      : [];
    models.push({
      ...entry,
      capabilities: {
        optionDescriptors: [
          {
            type: "select",
            id: "thinking",
            role: "reasoning",
            label: "Thinking",
            options,
          },
        ],
      },
    });
  }
  return models;
}

const configSchema = editableProviderConfigSchema.pick({
  binaryPath: true,
  homePath: true,
});
export function piDriver(spawner: Launch["spawner"]): ProviderDriver<unknown> {
  const catalogs = new Map<string, ServerProvider["models"]>();
  return {
    driverKind: "pi",
    metadata: {
      displayName: "Pi",
      hasDefaultInstance: false,
      supportsMultipleInstances: true,
      editableFields: ["binaryPath", "homePath"],
      authGuidance: { cliCommand: "pi" },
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
                driver: "pi",
                instanceId,
                detail: "Pi 环境变量不可用",
              }),
            );
          env[entry.name] = entry.value;
        }
        if (config.homePath) env.PI_CODING_AGENT_DIR = config.homePath;
        const launch = {
          spawner,
          binary: config.binaryPath || "pi",
          env,
          root: join(
            host.paths.stateDir,
            "pi-sessions",
            Buffer.from(instanceId).toString("base64url"),
          ),
        };
        const continuationIdentity = defaultProviderContinuationIdentity({
          driverKind: "pi",
          instanceId,
        });
        const initial: ServerProvider = {
          instanceId,
          driver: "pi",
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
            const rpc = yield* connect(launch, host.paths.cwd, "read-only");
            const models = yield* task(() => discover(rpc));
            catalogs.set(instanceId, models);
            last = {
              ...initial,
              installed: true,
              models,
              checkedAt: new Date().toISOString(),
              status: models.length ? "ready" : "warning",
              message: "在 Pi 中使用 /login 配置认证，实际连接以模型请求为准。",
            };
            return last;
          }),
        ).pipe(
          Effect.catch((error) =>
            Effect.succeed<ServerProvider>({
              ...last,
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
          driverKind: "pi",
          displayName,
          accentColor,
          enabled,
          continuationIdentity,
          snapshot,
          workspaceSkills: (cwd) =>
            Effect.runPromise(
              Effect.scoped(
                Effect.gen(function* () {
                  const rpc = yield* connect(
                    launch,
                    cwd || host.paths.cwd,
                    "read-only",
                  );
                  return yield* task(() => skills(rpc, cwd));
                }),
              ),
            ),
          adapter: {
            instanceId,
            driverKind: "pi",
            getCapabilities: () => Effect.succeed(capabilities),
            planSelectionTransition: () =>
              Effect.succeed({ kind: "reopen-session" as const }),
            openSession: (open) => openSession(launch, open),
          },
        };
      }),
  };
}
