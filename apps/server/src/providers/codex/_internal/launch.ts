import { buildProcessEnvironment, parseLaunchArgs } from "@workloom/provider-core";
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
) {
  return {
    binaryPath: settings.binaryPath || "codex",
    args: parseLaunchArgs(settings.launchArgs),
    cwd,
    env: buildProcessEnvironment(process.env, env, { inject: settings.homePath ? { CODEX_HOME: expandHomePath(settings.homePath) } : {} }),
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
