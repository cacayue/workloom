import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolveExecutable } from "../executable-identity.ts";
import { generateConfiguration } from "./configuration.ts";
import { instanceProbeTimeoutMs } from "../probe-timeout.ts";
import { discover } from "./models.ts";
import { isAbsolute, join, relative, sep } from "node:path";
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
import type { ResolveTools } from "./orchestration-extension.ts";
import { connect, failure, list, record, task, type Launch, type Rpc } from "./rpc.ts";
import { executionModes, openSession, readLocalHistory } from "./session.ts";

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
  supportedRuntimeModes: executionModes,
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

const configSchema = editableProviderConfigSchema.pick({
  binaryPath: true,
  homePath: true,
});
export function piDriver(spawner: Launch["spawner"], resolveTools: ResolveTools): ProviderDriver<unknown> {
  return {
    driverKind: "pi",
    historyScope: "project",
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
          models: [],
          skills: [],
          slashCommands: [],
        };
        let last = initial;
        const probe = Effect.scoped(
          Effect.gen(function* () {
            const executable = yield* Effect.promise(() => resolveExecutable(launch.binary, launch.env.PATH ?? process.env.PATH ?? "", host.paths.cwd));
            const rpc = yield* connect(launch, host.paths.cwd, "read-only");
            const models = yield* task(() => discover(rpc));
            return {
              ...initial,
              ...(executable && { executablePath: executable.file }),
              installed: true,
              models,
              checkedAt: new Date().toISOString(),
              status: models.length ? "ready" : "warning",
              message: "在 Pi 中使用 /login 配置认证，实际连接以模型请求为准。",
            } satisfies ServerProvider;
          }),
        ).pipe(
          // The first check owns the snapshot permit even when a manual refresh stops waiting.
          Effect.timeoutOrElse({
            duration: instanceProbeTimeoutMs(),
            orElse: () => Effect.fail(failure("Provider status probe timed out.")),
          }),
          Effect.tap((snapshot) => Effect.sync(() => { last = snapshot; })),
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
          generateConfiguration: generateConfiguration(launch),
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
            readLocalHistory: cwd => readLocalHistory(launch, cwd),
            openSession: (open) => Effect.gen(function* () {
              let evidence = "";
              if (open.readOnlyWindows?.length && open.policy.runtimeMode !== "read-only") {
                const dir = yield* Effect.acquireRelease(
                  task(() => mkdtemp(join(tmpdir(), "workloom-pi-history-"))),
                  path => Effect.promise(() => rm(path, { recursive: true, force: true })),
                );
                evidence = join(dir, "intervals.json");
                yield* task(() => writeFile(evidence, JSON.stringify(open.readOnlyWindows), { mode: 0o400 }));
              }
              return yield* openSession({
                ...launch,
                env: { ...launch.env, WORKLOOM_PI_READ_ONLY_HISTORY: evidence },
              }, open, resolveTools);
            }),
          },
        };
      }),
  };
}
