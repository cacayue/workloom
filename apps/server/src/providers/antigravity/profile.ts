import { browserCommand } from "./browser.ts";
import {
  access,
  writeFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  lstat,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join, basename, delimiter, isAbsolute } from "node:path";
import { Effect } from "effect";
import { connect, failure, type Spawn } from "../acp/session.ts";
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
export function prepare(config: Launch, cwd?: string) {
  return Effect.gen(function* () {
    const profile = join(config.root, "gemini");
    const base = { ...process.env, ...config.env };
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
            (await access(path, 1).then(
              () => true,
              () => false,
            ))
          )
            return path;
        throw Error();
      },
      catch: () => failure("找不到 agy，请配置可执行文件的绝对路径"),
    });
    const temp = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: async () => {
          await mkdir(join(profile, "config"), {
            recursive: true,
            mode: 0o700,
          });
          const data = join(profile, "antigravity-acp");
          await mkdir(data, { recursive: true, mode: 0o700 });
          await writeFile(
            join(data, "settings.json"),
            JSON.stringify({ auth: { type: "oauth-personal" } }) + "\n",
            { flag: "wx", mode: 0o600 },
          ).catch((error) => {
            if (error.code !== "EEXIST") throw error;
          });
          for (const name of [
            "config/skills",
            "config/skills.json",
            "antigravity-cli/skills",
            "GEMINI.md",
          ]) {
            const source = join(homedir(), ".gemini", name),
              target = join(profile, name);
            if (await lstat(source).catch(() => undefined)) {
              await mkdir(join(target, ".."), { recursive: true, mode: 0o700 });
              await symlink(source, target).catch((e) => {
                if (e.code !== "EEXIST") throw e;
              });
            }
          }
          return mkdtemp(join(config.root, "runtime-"));
        },
        catch: () => failure("无法准备 agy 实例目录"),
      }),
      (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
    );
    const launch = {
      spawner: config.spawner,
      binary,
      args: [
        "acp",
        "--gemini-dir",
        profile,
        "--app-data-dir",
        "antigravity-acp",
      ],
      cwd: cwd ?? temp,
      env: {
        ...env,
        GEMINI_HOME: profile,
        SSH_CONNECTION: base.SSH_CONNECTION || "127.0.0.1 0 127.0.0.1 0",
        AGY_ACP_FORCE_FILE_STORAGE: "1",
        AGY_CLI_DISABLE_AUTO_UPDATE: "true",
        TMPDIR: temp,
        TEMP: temp,
        TMP: temp,
        BROWSER: "",
        ELECTRON_RUN_AS_NODE: "1",
        PYTHONUNBUFFERED: "1",
      },
    };
    launch.env.BROWSER = yield* browserCommand(launch);
    return launch;
  });
}
export function authenticated(config: Launch, cwd?: string) {
  return Effect.gen(function* () {
    const input = yield* prepare(config, cwd);
    const connection = yield* connect(input);
    yield* connection.client.agent
      .authenticate({ methodId: "oauth-personal" })
      .pipe(
        Effect.timeout("15 seconds"),
        Effect.mapError(() => failure("请先完成此实例的个人登录，再重新检测")),
      );
    return { ...connection, cwd: input.cwd };
  });
}
