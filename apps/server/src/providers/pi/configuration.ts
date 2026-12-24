import { Effect } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelSelection } from "@workloom/contracts";
import { configureModel } from "./models.ts";
import { connect, failure, record, task, type Launch } from "./rpc.ts";
import { modelError, textContent } from "./turn.ts";

export function generateConfiguration(launch: Launch) {
  return (selection: ModelSelection, prompt: string, signal: AbortSignal) => Effect.runPromise(
    Effect.scoped(Effect.gen(function* () {
      const cwd = yield* Effect.acquireRelease(
        task(() => mkdtemp(join(tmpdir(), "workloom-configuration-"))),
        path => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const rpc = yield* connect(launch, cwd, "configuration");
      yield* task(() => configureModel(rpc, selection));
      return yield* task(() => new Promise<string>((resolve, reject) => {
        rpc.watchDisconnect(() => reject(failure("Pi 连接中断")));
        rpc.listen(frame => {
          if (frame.type !== "message_end") return;
          const message = record(frame.message);
          if (message.role !== "assistant") return;
          if (message.stopReason !== "stop") reject(failure(modelError(message)));
          else resolve(textContent(message));
        });
        rpc.call("prompt", { message: prompt }).catch(reject);
      }));
    })), { signal },
  );
}
