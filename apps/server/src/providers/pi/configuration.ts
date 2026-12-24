import { Effect } from "effect";
import { configurationGenerator } from "../configuration.ts";
import { configureModel } from "./models.ts";
import { connect, failure, record, task, type Launch } from "./rpc.ts";
import { modelError, textContent } from "./turn.ts";

export function generateConfiguration(launch: Launch) {
  return configurationGenerator((cwd, selection, prompt) => Effect.gen(function* () {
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
  }));
}
