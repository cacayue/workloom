import type { RuntimeMode } from "@workloom/contracts";
import { access, constants, mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import * as ChildProcess from "effect/process/ChildProcess";
import { homedir } from "node:os";
import { join, basename, delimiter, isAbsolute } from "node:path";
import { Effect } from "effect";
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
};
// ACP reports "default" even with auto-approval. Only the process launch
// distinguishes these policies. Full access needs separate release approval.
const launches: readonly { mode: RuntimeMode; approved: boolean; args: readonly string[] }[] = [
  { mode: "approval-required", approved: true, args: ["acp"] },
  { mode: "full-access", approved: false, args: ["acp", "--dangerously-skip-permissions"] },
];
const approvedLaunches = launches.filter(entry => entry.approved);
export const executionModes = approvedLaunches.map(entry => entry.mode);

export function prepare(config: Launch, cwd?: string, mode: RuntimeMode = "approval-required") {
  return Effect.gen(function* () {
    const policy = approvedLaunches.find(entry => entry.mode === mode);
    if (!policy) return yield* Effect.fail(failure("Antigravity 未开放此权限模式"));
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
    return { ...connection, cwd: input.cwd };
  });
}
