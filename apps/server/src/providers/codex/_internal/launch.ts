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

function tokenizeLaunchArgs(raw: string): readonly string[] {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const tokens: Array<string> = [];
  let current = "";
  let quote: "'" | '"' | undefined;
  let escaping = false;

  for (const ch of trimmed) {
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote !== undefined) {
      if (ch === quote) {
        quote = undefined;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function buildCodexProcessEnv(settings: CodexSettings, env: InstanceEnv | undefined): InstanceEnv {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => [
      "PATH", "HOME", "USER", "USERPROFILE", "SYSTEMROOT", "WINDIR", "PATHEXT", "COMSPEC", "APPDATA", "LOCALAPPDATA",
      "TMPDIR", "TMP", "TEMP", "LANG", "LC_ALL", "LC_CTYPE", "CODEX_HOME", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS",
    ].includes(key.toUpperCase()))),
    ...env,
    ...(settings.homePath.length > 0 ? { CODEX_HOME: expandHomePath(settings.homePath) } : {}),
  };
}

export function buildCodexClientOptions(
  settings: CodexSettings,
  env: InstanceEnv | undefined,
  cwd: string,
) {
  return {
    binaryPath: settings.binaryPath || "codex",
    args: tokenizeLaunchArgs(settings.launchArgs),
    cwd,
    env: buildCodexProcessEnv(settings, env),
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
