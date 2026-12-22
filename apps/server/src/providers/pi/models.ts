import type { ModelSelection, ServerProviderModel } from "@workloom/contracts";
import { ProviderSessionError, selectionReasoningEffort } from "@workloom/provider-core";
import { failure, list, record, type Rpc } from "./rpc.ts";

async function thinkingLevels(rpc: Rpc): Promise<string[]> {
  const { levels } = await rpc.call("get_available_thinking_levels");
  if (!Array.isArray(levels) || !levels.every(level => typeof level === "string")) {
    throw failure("Pi 未返回有效的推理档位");
  }
  return levels;
}

export async function discover(rpc: Rpc) {
  const models: ServerProviderModel[] = [];
  for (const model of list((await rpc.call("get_available_models")).models)) {
    if (typeof model.provider !== "string" || typeof model.id !== "string")
      continue;
    const slug = model.provider + "/" + model.id;
    const entry = {
      slug,
      name: model.provider + " · " + String(model.name ?? model.id),
      isCustom: false,
    };
    if (!model.reasoning) {
      models.push({ ...entry, capabilities: null });
      continue;
    }
    try {
      await rpc.call("set_model", {
        provider: model.provider,
        modelId: model.id,
      });
    } catch (error) {
      if (
        !(error instanceof ProviderSessionError) ||
        error.code !== "pi.modelUnavailable"
      )
        throw error;
      continue;
    }
    const options = (await thinkingLevels(rpc)).map(id => ({ id, label: id }));
    models.push({
      ...entry,
      capabilities: {
        optionDescriptors: [
          {
            type: "select",
            id: "thinking",
            role: "reasoning",
            label: "Thinking",
            options,
          },
        ],
      },
    });
  }
  return models;
}

export async function configureModel(rpc: Rpc, selection: ModelSelection) {
  const slash = selection.model.indexOf("/");
  if (slash < 1 || slash === selection.model.length - 1) throw failure("Pi 模型标识无效");
  const provider = selection.model.slice(0, slash);
  const modelId = selection.model.slice(slash + 1);
  await rpc.call("set_model", { provider, modelId });
  const level = selectionReasoningEffort(selection);
  if (level !== undefined) {
    if (!(await thinkingLevels(rpc)).includes(level)) throw failure("Pi 模型不支持所选推理档位");
    await rpc.call("set_thinking_level", { level });
  }
  const state = await rpc.call("get_state");
  const model = record(state.model);
  if (model.provider !== provider || model.id !== modelId ||
      (level !== undefined && state.thinkingLevel !== level)) {
    throw failure("Pi 模型或档位没有生效");
  }
}
