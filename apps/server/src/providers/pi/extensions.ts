import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";

// Each Pi extension lives for the lifetime of its connection, never in the Host bundle's directory.
export function writeExtension(name: string, source: string) {
  return Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.tryPromise(() => mkdtemp(join(tmpdir(), "workloom-pi-"))),
      path => Effect.promise(() => rm(path, { recursive: true, force: true })),
    );
    const file = join(dir, name + ".mjs");
    yield* Effect.tryPromise(() => writeFile(file, source, { mode: 0o400 }));
    return file;
  });
}
