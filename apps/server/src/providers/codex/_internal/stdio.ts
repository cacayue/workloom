import * as NodeUtil from "node:util";

import * as Effect from "effect/Effect";
import type { ChildProcessSpawner } from "effect/process";

import {
  CodexAppServerProcessExitedError,
  CodexAppServerProtocolError,
  type CodexAppServerError,
} from "../errors.ts";

// 来源：T3 `_internal/stdio.ts:55-136`
const STDERR_EXCERPT_MAX_CHARS = 512;

const ERROR_LINE_PATTERN = /^(?:[a-z]*error|fatal)(?: ?\[[^\]]+\])?:\s*\S/i;
const EXIT_SUMMARY_PATTERN = /\b(?:exit status|exit code|exited with code)\s+\d+\.?$/i;

function stderrExcerpt(tail: string): string | undefined {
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