import { Effect, Stream } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import { failure, type Spawn } from "../acp/session.ts";
const source =
  'process.stderr.on("error",()=>process.exit(0)).write("__AGY_URL__"+JSON.stringify(process.argv[1])+"\\n")';
const probe = "https://example.invalid/workloom-browser-preflight";
export function browserCommand(input: Pick<Spawn, "spawner" | "env" | "cwd">) {
  return Effect.scoped(
    Effect.gen(function* () {
      const node =
        process.platform === "win32"
          ? process.execPath.replaceAll("\\", "/")
          : process.execPath;
      const command = '"' + node + '" -e ' + "'" + source + "' -- %s";
      if (
        command.includes(process.platform === "win32" ? ";" : ":") ||
        /["'\r\n]|%s/.test(node)
      )
        return yield* Effect.fail("path");
      const child = yield* input.spawner.spawn(
        ChildProcess.make(node, ["-e", source, "--", probe], {
          env: input.env,
          extendEnv: false,
          cwd: input.cwd,
        }),
      );
      const [out, err, code] = yield* Effect.all(
        [
          child.stdout.pipe(Stream.decodeText(), Stream.mkString),
          child.stderr.pipe(Stream.decodeText(), Stream.mkString),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      if (code !== 0 || out || err !== '__AGY_URL__"' + probe + '"\n')
        return yield* Effect.fail("helper");
      return command;
    }),
  ).pipe(
    Effect.timeout("10 seconds"),
    Effect.mapError(() => failure("无法验证 agy 浏览器助手")),
  );
}
