import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { ProviderSessionError, type ProviderInstance } from "@workloom/provider-core";
import type { ModelSelection } from "@workloom/contracts";

export function configurationGenerator(
  run: (cwd: string, selection: ModelSelection, prompt: string) => Effect.Effect<string, unknown, Scope.Scope>,
): NonNullable<ProviderInstance["generateConfiguration"]> {
  return (selection, prompt, signal) => Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const cwd = yield* Effect.acquireRelease(
      Effect.tryPromise(() => mkdtemp(join(tmpdir(), "workloom-configuration-"))),
      path => Effect.promise(() => rm(path, { recursive: true, force: true })),
    );
    return yield* run(cwd, selection, prompt);
  })).pipe(Effect.mapError(error => error instanceof ProviderSessionError ? error :
    new ProviderSessionError({ code: "configuration.failed", message: "无法完成受限配置请求，请检查当前服务商。" }))), { signal });
}
