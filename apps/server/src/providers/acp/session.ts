import { Deferred, Effect, Stream } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { ProviderSessionError } from "@workloom/provider-core";
import { make } from "./protocol/client.ts";
import {
  makeChildStdio,
  makeTerminationError,
} from "./protocol/_internal/stdio.ts";
import { appendAcpStderrTail, sanitizeAcpStderrExcerpt } from "./stderr.ts";

export type Spawn = {
  spawner: ChildProcessSpawner["Service"];
  binary: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
};
export function failure(message: string) {
  return new ProviderSessionError({ code: "acp.session", message });
}
export function connect(
  input: Spawn,
  receive?: (line: string) => void,
  consumeLine?: (line: string) => boolean,
) {
  return Effect.gen(function* () {
    const child = yield* input.spawner
      .spawn(
        ChildProcess.make(input.binary, input.args, {
          cwd: input.cwd,
          env: input.env,
          extendEnv: false,
          forceKillAfter: "2 seconds",
        }),
      )
      .pipe(
        Effect.mapError(() =>
          failure("无法启动 ACP，请检查 CLI 路径和执行权限"),
        ),
      );
    let tail = "";
    yield* child.stderr.pipe(
      Stream.decodeText(),
      Stream.runForEach((chunk) =>
        Effect.sync(() => {
          tail = appendAcpStderrTail(tail, chunk);
          receive?.(tail);
        }),
      ),
      Effect.forkScoped,
    );
    const stdio = makeChildStdio(child);

    const stdin = consumeLine
      ? child.stdout.pipe(
          Stream.decodeText(),
          Stream.splitLines,
          Stream.filter((line) => !consumeLine(line)),
          Stream.map((line) => line + "\n"),
          Stream.encodeText,
        )
      : child.stdout;
    const disconnected = yield* Deferred.make<void>();
    const client = yield* make(
      { ...stdio, stdin },
      {
        onTermination: () =>
          Deferred.succeed(disconnected, undefined).pipe(Effect.asVoid),
      },
      makeTerminationError(child),
    );
    const hello = yield* client.agent
      .initialize({
        protocolVersion: 2,
        clientInfo: { name: "workloom", version: "1.0" },
        clientCapabilities: {},
      })
      .pipe(
        Effect.timeout("20 seconds"),
        Effect.mapError(() =>
          failure(
            /unknown (flag|command)|unrecognized arguments/i.test(
              sanitizeAcpStderrExcerpt(tail, input.cwd),
            )
              ? "CLI 版本不支持 ACP"
              : "ACP 握手失败，请检查 CLI 路径与版本",
          ),
        ),
      );
    if (![1, 2].includes(hello.protocolVersion))
      return yield* Effect.fail(failure("不支持的 ACP 版本"));
    return { client, hello, disconnected: Deferred.await(disconnected) };
  });
}
