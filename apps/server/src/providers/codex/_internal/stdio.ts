import * as NodeUtil from "node:util";

import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import type { ChildProcessSpawner } from "effect/process";

import {
  CodexAppServerProcessExitedError,
  CodexAppServerProtocolError,
  type CodexAppServerError,
} from "../errors.ts";

// 来源：T3 `_internal/stdio.ts:55-136`
const STDERR_TAIL_MAX_CHARS = 8_192;
const STDERR_EXCERPT_MAX_CHARS = 512;
export const EXIT_STATUS_GRACE: Duration.Input = "250 millis";

const ERROR_LINE_PATTERN = /^(?:[a-z]*error|fatal)(?: ?\[[^\]]+\])?:\s*\S/i;
const EXIT_SUMMARY_PATTERN = /\b(?:exit status|exit code|exited with code)\s+\d+\.?$/i;

export function appendStderrTail(current: string, chunk: string): string {
  const next = `${current}${chunk}`;
  return next.length <= STDERR_TAIL_MAX_CHARS ? next : next.slice(-STDERR_TAIL_MAX_CHARS);
}

export function stderrExcerpt(tail: string): string | undefined {
  const lines = NodeUtil.stripVTControlCharacters(tail)
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter((line) => line.length > 0);
  const errorIndex = lines.findLastIndex((candidate) => ERROR_LINE_PATTERN.test(candidate));
  const lineIndex =
    errorIndex === -1 || EXIT_SUMMARY_PATTERN.test(lines.at(-1) ?? "")
      ? lines.length - 1
      : errorIndex;
  const line = lines[lineIndex];
  if (line === undefined) {
    return undefined;
  }
  const excerpt = EXIT_SUMMARY_PATTERN.test(line)
    ? lines.slice(Math.max(0, lineIndex - 2), lineIndex + 1).join(" | ")
    : line;
  if (excerpt.length <= STDERR_EXCERPT_MAX_CHARS) {
    return excerpt;
  }
  return excerpt !== line
    ? `…${excerpt.slice(-(STDERR_EXCERPT_MAX_CHARS - 1))}`
    : `${excerpt.slice(0, STDERR_EXCERPT_MAX_CHARS - 1)}…`;
}

export const makeStderrTail = (
  stderr: ChildProcessSpawner.ChildProcessHandle["stderr"],
): Effect.Effect<
  {
    readonly read: Effect.Effect<string>;
    readonly awaitDrained: Effect.Effect<void>;
  },
  never,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const tail = yield* Ref.make("");
    const drainFiber = yield* stderr.pipe(
      Stream.decodeText(),
      Stream.runForEach((chunk) =>
        Ref.update(tail, (current) => appendStderrTail(current, chunk)),
      ),
      Effect.ignore,
      Effect.forkScoped,
    );
    return {
      read: Ref.get(tail),
      awaitDrained: Fiber.join(drainFiber).pipe(
        Effect.timeout(EXIT_STATUS_GRACE),
        Effect.ignore,
      ),
    };
  });

export const readProcessTerminationError = (
  handle: Pick<ChildProcessSpawner.ChildProcessHandle, "exitCode" | "pid">,
  stderrTail: Effect.Effect<string>,
): Effect.Effect<CodexAppServerError> =>
  Effect.matchEffect(handle.exitCode, {
    onFailure: (cause) =>
      Effect.succeed(
        new CodexAppServerProtocolError({
          operation: "read-process-exit-status",
          cause,
        }),
      ),
    onSuccess: (code) =>
      Effect.map(stderrTail, (tail) => {
        const stderr = stderrExcerpt(tail);
        return new CodexAppServerProcessExitedError({
          code,
          pid: handle.pid,
          ...(stderr === undefined ? {} : { stderr }),
        });
      }),
  });