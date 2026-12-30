import { Effect } from "effect";
import type { ServerProviderModel } from "@workloom/contracts";
import type { SessionConfigOption } from "../acp/protocol/compat.ts";
import type { AcpClient } from "../acp/protocol/client.ts";
import { failure } from "../acp/session.ts";
type Options = ReadonlyArray<SessionConfigOption>;
function modelOption(options: Options) {
  return options.find(option => option.id === "model");
}
function thoughtOption(options: Options) {
  return options.find(option => option.category === "thought_level");
}
function choices(option?: SessionConfigOption) {
  return option?.type === "select"
    ? option.options.flatMap((entry) =>
        "value" in entry ? [entry] : entry.options,
      )
    : [];
}
export function isCompatibleSessionMode(session: {
  modes?: { currentModeId: string } | null;
  configOptions?: Options | null;
}) {
  const mode = session.configOptions?.find((o) => o.category === "mode");
  // Client decisions require ACP default. Reject inherited or conflicting native modes.
  const current = session.modes?.currentModeId;
  const configured = mode?.type === "select" ? mode.currentValue : undefined;
  return (current ?? configured) === "default" &&
    (configured === undefined || configured === "default");
}
export function models(options: Options): ServerProviderModel[] {
  const model = modelOption(options);
  const thinking = choices(thoughtOption(options)).map((o) => ({ id: o.value, label: o.name }));
  return choices(model).map((o) => ({
    slug: o.value,
    name: o.name,
    isDefault: model?.type === "select" && model.currentValue === o.value,
    isCustom: false,
    ...(model?.type === "select" && model.currentValue !== o.value && { optionsPending: true }),
    capabilities:
      model?.type === "select" &&
      model.currentValue === o.value &&
      thinking.length
        ? {
            optionDescriptors: [
              {
                type: "select",
                id: "thinking",
                role: "reasoning",
                label: "Thinking",
                options: thinking,
              },
            ],
          }
        : null,
  }));
}
export function configure(
  client: AcpClient["Service"],
  sessionId: string,
  initial: Options,
  model: string,
  thinking: string | undefined,
) {
  return Effect.gen(function* () {
    let options = initial;
    for (const [find, value] of [
      [modelOption, model],
      [thoughtOption, thinking],
    ] as const) {
      if (!value) continue;
      const option = find(options);
      const error = failure("当前账号不支持所选模型或思考档位：" + value);
      if (
        option?.type !== "select" ||
        !choices(option).some((o) => o.value === value)
      )
        return yield* Effect.fail(error);
      if (option.currentValue === value) continue;
      options = (yield* client.agent
        .setSessionConfigOption({ sessionId, configId: option.id, value })
        .pipe(Effect.mapError(() => error))).configOptions;
      if (
        !options.some(
          (o) =>
            o.id === option.id &&
            o.type === "select" &&
            o.currentValue === value,
        )
      )
        return yield* Effect.fail(error);
    }
    const finalModel = modelOption(options);
    const finalThinking = thoughtOption(options);
    if (finalModel?.type !== "select" || finalModel.currentValue !== model ||
        (thinking && (finalThinking?.type !== "select" || finalThinking.currentValue !== thinking)))
      return yield* Effect.fail(failure("原生模型或思考档位与请求不一致"));
    return options;
  });
}
