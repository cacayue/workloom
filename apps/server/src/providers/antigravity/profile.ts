import type { RuntimeMode } from "@workloom/contracts";
import { access, constants, mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import * as ChildProcess from "effect/process/ChildProcess";
import { homedir } from "node:os";
import { join, basename, delimiter, isAbsolute } from "node:path";
import { Effect, Stream } from "effect";
import { connect, failure, type Spawn } from "../acp/session.ts";
export const nativeRoot = join(homedir(), ".gemini", "antigravity-cli");
export const loginRequired = failure("请先登录本机 agy，再重新检测");
const removedEnvironmentKeys = new Set([
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
  "GOOGLE_CLOUD_QUOTA_PROJECT",
  "GOOGLE_GENAI_USE_VERTEXAI",
  "GCLOUD_PROJECT",
  "CLOUDSDK_CORE_PROJECT",
  "AGY_ACP_CCPA_PROJECT",
  "AGY_ACP_ENABLE_OAUTH",
  "GEMINI_HOME",
  "AGY_ACP_FORCE_FILE_STORAGE",
  "AGY_CLI_DISABLE_AUTO_UPDATE",
  "BROWSER",
  "PYTHONUNBUFFERED",
  "ELECTRON_RUN_AS_NODE",
  // An inherited pipe whose owner exited makes Electron-as-Node print Crashpad errors to stderr.
  "CHROME_CRASHPAD_PIPE_NAME",
]);
export type Launch = Pick<Spawn, "spawner" | "binary" | "env"> & {
  root: string;
  version?: string | null;
};
// Release approval is version-specific. CLI help alone cannot prove permission semantics.
const fullAccessReleases = new Set(["1.6.2"]);
const skipPermissions = "--dangerously-skip-permissions";
const launches = [
  { mode: "approval-required", args: ["acp"] },
  { mode: "full-access", args: ["acp", skipPermissions] },
] as const;
const executionModes = launches.map(entry => entry.mode);

function supportsAutoApproval(input: Spawn) {
  return Effect.scoped(Effect.gen(function* () {
    const child = yield* input.spawner.spawn(ChildProcess.make(input.binary, ["acp", "--help"], {
      cwd: input.cwd, env: input.env, extendEnv: false, forceKillAfter: "2 seconds",
    }));
    const read = (stream: typeof child.stdout) => stream.pipe(
      Stream.decodeText(),
      Stream.runFold(() => "", (text, chunk) => text + chunk.slice(0, 65536 - text.length)),
    );
    const [out, err, code] = yield* Effect.all([read(child.stdout), read(child.stderr), child.exitCode], { concurrency: "unbounded" });
    return code === 0 && [out, err].some(text =>
      text.split("\n").some(line => line.trim().split(/\s+/, 1)[0] === skipPermissions));
  })).pipe(Effect.timeout("3 seconds"), Effect.catch(() => Effect.succeed(false)));
}

export function discoverModes(input: Spawn, version: string | null | undefined) {
  return Effect.gen(function* () {
    const supported = yield* supportsAutoApproval(input);
    const approved = !!version && fullAccessReleases.has(version);
    return executionModes.filter(mode => mode !== "full-access" || (supported && approved));
  });
}

export function prepare(config: Launch, cwd?: string, mode: RuntimeMode = "approval-required") {
  return Effect.gen(function* () {
    const policy = launches.find(entry => entry.mode === mode);
    if (!policy) return yield* Effect.fail(failure("Antigravity 不支持此权限模式"));
    const base: NodeJS.ProcessEnv = {
      ...process.env,
      ...config.env,
      HOME: homedir(),
      USERPROFILE: homedir(),
    };
    const env = Object.fromEntries(
      Object.entries(base).filter(
        ([k]) => !removedEnvironmentKeys.has(k.toUpperCase()),
      ),
    );
    const binary = yield* Effect.tryPromise({
      try: async () => {
        const candidates = config.binary
          ? [config.binary]
          : (base.PATH ?? "")
              .split(delimiter)
              .filter(isAbsolute)
              .map((dir) =>
                join(dir, process.platform === "win32" ? "agy.exe" : "agy"),
              );
        for (const path of candidates)
          if (
            isAbsolute(path) &&
            /^agy(?:\.exe)?$/i.test(basename(path)) &&
            (await access(path, constants.X_OK)
              .then(() => stat(path))
              .then((file) => file.isFile(), () => false))
          )
            return path;
        throw Error();
      },
      catch: () => failure("找不到 agy，请配置可执行文件的绝对路径"),
    });
    const temp = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: async () => {
          await mkdir(config.root, { recursive: true, mode: 0o700 });
          return mkdtemp(join(config.root, "runtime-"));
        },
        catch: () => failure("无法准备 agy 实例目录"),
      }),
      (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
    );
    const launch = {
      spawner: config.spawner,
      binary,
      args: [...policy.args],
      cwd: cwd ?? temp,
      env: {
        ...env,
        AGY_CLI_DISABLE_AUTO_UPDATE: "true",
        TMPDIR: temp,
        TEMP: temp,
        TMP: temp,
      },
    };
    if (mode === "full-access" && !(yield* discoverModes(launch, config.version)).includes(mode))
      return yield* Effect.fail(failure("当前 agy 版本未获完全访问批准或无法确认启动参数"));
    return launch;
  });
}

export function signedIn(input: Spawn) {
  return Effect.scoped(
    Effect.gen(function* () {
      const child = yield* input.spawner.spawn(
        ChildProcess.make(input.binary, ["login", "--status"], {
          cwd: input.cwd,
          env: input.env,
          extendEnv: false,
          stdout: "ignore",
          stderr: "ignore",
          forceKillAfter: "2 seconds",
        }),
      );
      const code = yield* child.exitCode;
      if (code !== 0 && code !== 1) return yield* Effect.fail("status");
      return code === 0;
    }),
  ).pipe(
    Effect.timeout("15 seconds"),
    Effect.mapError(() => failure("无法检测本机 agy 登录状态")),
  );
}

export function authenticated(config: Launch, cwd: string, mode: RuntimeMode) {
  return Effect.gen(function* () {
    const input = yield* prepare(config, cwd, mode);
    if (!(yield* signedIn(input))) return yield* Effect.fail(loginRequired);
    const connection = yield* connect(input);
    if (mode === "full-access" && connection.hello.agentInfo?.version !== config.version)
      return yield* Effect.fail(failure("agy 版本已变化，请刷新实例后重试"));
    return { ...connection, cwd: input.cwd };
  });
}
