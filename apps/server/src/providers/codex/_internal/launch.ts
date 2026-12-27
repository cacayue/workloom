import { type ProviderOrchestrationMcpMount, buildProcessEnvironment, parseLaunchArgs } from "@workloom/provider-core";
import type { CodexSettings } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { homedir } from "node:os";
import type { CodexAppServerClient, CodexAppServerClientOptions } from "../app-server-client.ts";
import type { V1InitializeResponse } from "../_generated/schema.gen.ts";
import type { CodexAppServerError } from "../errors.ts";
import type { ClientRequestParamsByMethod } from "../protocol.ts";

type InstanceEnv = Readonly<Record<string, string | undefined>>;

export function expandHomePath(path: string): string {
  return path === "~" || path.startsWith("~/") ? homedir() + path.slice(1) : path;
}

export function buildCodexClientOptions(
  settings: CodexSettings,
  env: InstanceEnv | undefined,
  cwd: string,
  mount?: ProviderOrchestrationMcpMount,
) {
  const args = [
    ...parseLaunchArgs(settings.launchArgs),
    // Route all subagent collaboration strictly through Workloom orchestration MCP,
    // preventing untraceable Codex-native subagents from bypassing read-only, disable, or depth bounds.
    "-c", "features.multi_agent=false",
    "-c", "features.multi_agent_v2=false",
  ];
  const inject: Record<string, string> = {};
  if (settings.homePath) inject.CODEX_HOME = expandHomePath(settings.homePath);
  if (mount) {
    // Spawn errors include argv. Only the dedicated process receives the secret.
    inject.WORKLOOM_MCP_TOKEN = mount.bearerToken;
    // Only the explicitly mounted Host tools may run without a Codex approval prompt.
    const server = [
      `url=${JSON.stringify(mount.endpointUrl)}`,
      'bearer_token_env_var="WORKLOOM_MCP_TOKEN"',
      `enabled_tools=${JSON.stringify(mount.tools)}`,
      'default_tools_approval_mode="approve"',
    ];
    args.push("-c", `mcp_servers.${mount.serverName}={${server.join(",")}}`);
  }
  return {
    binaryPath: settings.binaryPath || "codex",
    args,
    cwd,
    env: buildProcessEnvironment(process.env, env, { inject, stripKeys: mount ? [] : ["WORKLOOM_MCP_TOKEN"] }),
    extendEnv: false,
  } satisfies CodexAppServerClientOptions;
}

export function initializeCodexClient(
  client: CodexAppServerClient,
  clientInfo: ClientRequestParamsByMethod["initialize"]["clientInfo"] = {
    name: "workloom",
    title: "Workloom",
    version: "0.1.0",
  },
): Effect.Effect<V1InitializeResponse, CodexAppServerError> {
  return client.request("initialize", { clientInfo, capabilities: { experimentalApi: true } }).pipe(
    Effect.tap(() => client.notify("initialized")),
  );
}
