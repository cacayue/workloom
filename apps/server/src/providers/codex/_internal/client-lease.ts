import { executableIdentity } from "../../executable-identity.ts";
import { createHash } from "node:crypto";
import { Data, Effect, RcMap, type Scope } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { type ProviderOrchestrationMcpMount, makeWarmProcessLease, ProbeStageError } from "@workloom/provider-core";
import type { CodexSettings } from "@workloom/contracts";
import type { CreateCodexDriverOptions } from "../codex-driver.ts";
import { makeCodexAppServerClient, type CodexAppServerClient } from "../app-server-client.ts";
import { buildCodexClientOptions, initializeCodexClient } from "./launch.ts";
import type { ClientRequestParamsByMethod, ClientRequestResponsesByMethod } from "../protocol.ts";
import type { CodexAppServerError } from "../errors.ts";

export function openClient(
  settings: CodexSettings,
  env: Readonly<Record<string, string | undefined>> | undefined,
  cwd: string,
  options: CreateCodexDriverOptions,
  mount?: ProviderOrchestrationMcpMount,
  purpose?: "configuration",
) {
  return Effect.gen(function* () {
    const launch = buildCodexClientOptions(settings, env, cwd, mount);
    if (purpose === "configuration") {
      for (const option of ["agents.enabled=false", "features.shell_tool=false", "features.plugins=false",
        "features.hooks=false", "features.apps=false", "features.code_mode=false", "features.js_repl=false",
        "features.image_generation=false", "web_search=\"disabled\"", "project_doc_max_bytes=0"]) {
        launch.args.push("-c", option);
      }
    }
    const readIdentity = () => executableIdentity(launch.binaryPath, launch.env.PATH ?? "", cwd);
    const identity = yield* Effect.promise(readIdentity);
    const client = yield* makeCodexAppServerClient(launch).pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, options.spawner),
      Effect.mapError(cause => new ProbeStageError("spawn", cause)));
    const initialize = yield* initializeCodexClient(client, options.clientInfo).pipe(
      Effect.mapError(cause => new ProbeStageError("initialize", cause)));
    let alive = true;
    yield* client.awaitTermination.pipe(Effect.ensuring(Effect.sync(() => { alive = false; })), Effect.ignore, Effect.forkScoped);
    // A spawner can resolve an executable outside PATH. Its live connection can serve
    // the initial request, but without an identity it must never be reused.
    const canDispatch = Effect.promise(async () => identity === await readIdentity() && alive);
    const canReuse = identity === undefined ? Effect.succeed(false) : canDispatch;
    return { client, initialize, alive: () => alive, canDispatch, canReuse };
  });
}
type Connection = Omit<Effect.Success<ReturnType<typeof openClient>>, "canReuse" | "canDispatch"> & {
  canReuse?: Effect.Effect<boolean>;
  canDispatch?: Effect.Effect<boolean>;
};
export type AcquireClient = (cwd: string) => Effect.Effect<Connection, ProbeStageError, Scope.Scope>;
type ReadMethod = "account/read" | "account/rateLimits/read" | "model/list" | "thread/read";
class ReadKey extends Data.Class<{ readonly cwd: string; readonly identity: string }> {}
export type ReadClient = {
  request<M extends ReadMethod>(method: M,
    ...params: ClientRequestParamsByMethod[M] extends undefined ? [params?: undefined] : [params: ClientRequestParamsByMethod[M]]
  ): Effect.Effect<ClientRequestResponsesByMethod[M], CodexAppServerError>;
};
export type AcquireReadClient = (cwd: string) => Effect.Effect<
  { client: ReadClient; initialize: Connection["initialize"] }, ProbeStageError, Scope.Scope>;

export function makeCodexLease(instanceId: string, settings: CodexSettings, env: Readonly<Record<string, string>>, options: CreateCodexDriverOptions) {
  return Effect.gen(function* () {
    const launch = buildCodexClientOptions(settings, env, "");
    const policyHash = createHash("sha256").update(JSON.stringify([launch.binaryPath, launch.args, launch.env])).digest("hex");
    const disabled = process.env.WORKLOOM_DISABLE_WARM_POOL === "1";
    const acquire = yield* makeWarmProcessLease(({ cwd }) => openClient(settings, env, cwd, options),
      { disabled, idleMs: 45_000, healthy: connection => connection.alive() });
    // Only the probe and native history may share an in-use connection. The
    // driver's scope fixes its launch settings; cwd and executable identity
    // still distinguish launches, and each borrower owns its cancellation.
    const reads = yield* RcMap.make({
      lookup: (key: ReadKey) => openClient(settings, env, key.cwd, options),
      idleTimeToLive: "45 seconds",
    });
    const identify = (cwd: string) => Effect.promise(() => executableIdentity(launch.binaryPath, launch.env.PATH ?? "", cwd));
    // Launch policy is immutable for this driver instance. Turn sandbox and approval are sent per RPC.
    const acquireClient: AcquireClient = cwd => Effect.gen(function* () {
      const identity = yield* identify(cwd);
      if (!identity) return yield* openClient(settings, env, cwd, options);
      const { value, retire } = yield* acquire({ instanceId, cwd, policyHash: policyHash + ":" + identity });
      const request: CodexAppServerClient["request"] = (method, ...args) => {
        if (!["account/read", "account/rateLimits/read", "model/list", "skills/list", "thread/read"].includes(method)) retire();
        return value.client.request(method, ...args).pipe(Effect.onError(() => Effect.sync(retire)));
      };
      return { ...value, client: { ...value.client, request } };
    });
    const acquireReadClient: AcquireReadClient = cwd => Effect.gen(function* () {
      const identity = yield* identify(cwd);
      if (disabled || !identity) return yield* openClient(settings, env, cwd, options);
      const key = new ReadKey({ cwd, identity });
      const read = RcMap.get(reads, key).pipe(Effect.tapError(() => RcMap.invalidate(reads, key)));
      const connection = yield* read;
      if (connection.alive()) return connection;
      yield* RcMap.invalidate(reads, key);
      return yield* read;
    });
    return { acquireClient, acquireReadClient };
  });
}
