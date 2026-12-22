import { access, constants, stat } from "node:fs/promises";
import { delimiter, resolve } from "node:path";
import { createHash } from "node:crypto";
import { Effect, type Scope } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { type ProviderOrchestrationMcpMount, makeWarmProcessLease, ProbeStageError } from "@workloom/provider-core";
import type { CodexSettings } from "@workloom/contracts";
import type { CreateCodexDriverOptions } from "../codex-driver.ts";
import { makeCodexAppServerClient, type CodexAppServerClient } from "../app-server-client.ts";
import { buildCodexClientOptions, initializeCodexClient } from "./launch.ts";

export function openClient(
  settings: CodexSettings,
  env: Readonly<Record<string, string | undefined>> | undefined,
  cwd: string,
  options: CreateCodexDriverOptions,
  mount?: ProviderOrchestrationMcpMount,
) {
  return Effect.gen(function* () {
    const launch = buildCodexClientOptions(settings, env, cwd, mount);
    const readIdentity = () => executableIdentity(launch.binaryPath, launch.env.PATH ?? "", cwd);
    const identity = yield* Effect.promise(readIdentity);
    const client = yield* makeCodexAppServerClient(launch).pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, options.spawner),
      Effect.mapError(cause => new ProbeStageError("spawn", cause)));
    const initialize = yield* initializeCodexClient(client, options.clientInfo).pipe(
      Effect.mapError(cause => new ProbeStageError("initialize", cause)));
    let alive = true;
    yield* client.awaitTermination.pipe(Effect.ensuring(Effect.sync(() => { alive = false; })), Effect.ignore, Effect.forkScoped);
    const canReuse = Effect.promise(async () => alive && identity !== undefined && identity === await readIdentity());
    return { client, initialize, alive: () => alive, canReuse };
  });
}
type Connection = Omit<Effect.Success<ReturnType<typeof openClient>>, "canReuse"> & { canReuse?: Effect.Effect<boolean> };
export type AcquireClient = (cwd: string) => Effect.Effect<Connection, ProbeStageError, Scope.Scope>;

// A replacement at the same path must not inherit the old process's initialize response.
async function executableIdentity(binary: string, path: string, cwd: string) {
  const names = process.platform === "win32" && !binary.endsWith(".exe") ? [binary + ".exe", binary] : [binary];
  const dirs = /[/\\]/u.test(binary) ? [cwd] : path.split(delimiter);
  for (const dir of dirs) {
    for (const name of names) {
      const file = resolve(cwd, dir, name);
      try {
        await access(file, constants.X_OK);
        const info = await stat(file, { bigint: true });
        if (info.isFile()) return [file, info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":");
      } catch {
        // Continue the executable search in PATH order.
      }
    }
  }
  return undefined;
}

export function makeCodexLease(instanceId: string, settings: CodexSettings, env: Readonly<Record<string, string>>, options: CreateCodexDriverOptions) {
  return Effect.gen(function* () {
    const launch = buildCodexClientOptions(settings, env, "");
    const policyHash = createHash("sha256").update(JSON.stringify([launch.binaryPath, launch.args, launch.env])).digest("hex");
    const acquire = yield* makeWarmProcessLease(({ cwd }) => openClient(settings, env, cwd, options),
      { disabled: process.env.WORKLOOM_DISABLE_WARM_POOL === "1", idleMs: 45_000, healthy: connection => connection.alive() });
    // Launch policy is immutable for this driver instance. Turn sandbox and approval are sent per RPC.
    const acquireClient: AcquireClient = cwd => Effect.gen(function* () {
      const identity = yield* Effect.promise(() => executableIdentity(launch.binaryPath, launch.env.PATH ?? "", cwd));
      if (!identity) return yield* openClient(settings, env, cwd, options);
      const { value, retire } = yield* acquire({ instanceId, cwd, policyHash: policyHash + ":" + identity });
      const request: CodexAppServerClient["request"] = (method, ...args) => {
        if (!["account/read", "account/rateLimits/read", "model/list", "thread/read"].includes(method)) retire();
        return value.client.request(method, ...args).pipe(Effect.onError(() => Effect.sync(retire)));
      };
      return { ...value, client: { ...value.client, request } };
    });
    return acquireClient;
  });
}
