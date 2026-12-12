import { Effect } from "effect";
import type { ServerProviderModel } from "@workloom/contracts";
import type { SessionConfigOption } from "../acp/protocol/compat.ts";
import type { AcpClient } from "../acp/protocol/client.ts";
import { failure } from "../acp/session.ts";
type Options = ReadonlyArray<SessionConfigOption>;
function choices(option?: SessionConfigOption) {
  return option?.type === "select"
    ? option.options.flatMap((entry) =>
        "value" in entry ? [entry] : entry.options,
      )
    : [];
}
export function approvalMode(session: {
  modes?: { currentModeId: string } | null;
  configOptions?: Options | null;
}) {
  const mode = session.configOptions?.find((o) => o.category === "mode");
  return (
    (session.modes?.currentModeId ??
      (mode?.type === "select" ? mode.currentValue : undefined)) === "default"
  );
}
export function models(options: Options): ServerProviderModel[] {
  const model = options.find((o) => o.id === "model");
  const thinking = choices(
    options.find((o) => o.category === "thought_level"),
  ).map((o) => ({ id: o.value, label: o.name }));
  return choices(model).map((o) => ({
    slug: o.value,
    name: o.name,
    isDefault: model?.type === "select" && model.currentValue === o.value,
    isCustom: false,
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
    for (const [key, value] of [
      ["model", model],
      ["thought_level", thinking],
    ] as const) {
      if (!value) continue;
      const option = options.find((o) =>
        key === "model" ? o.id === key : o.category === key,
      );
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
  });
}
