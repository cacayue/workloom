import type { ModelSelection, RuntimeMode } from "@workloom/contracts";

export interface HostInstructionBlock {
  readonly key: string;
  readonly kind: "runtime_info" | "workspace_context";
  readonly text: string;
}

export function selectionReasoningEffort(selection: ModelSelection): string | undefined {
  const value = selection.options?.find(({ id }) =>
    id === "reasoningEffort" || id === "effort" || id === "thinking",
  )?.value;
  return typeof value === "string" ? value : undefined;
}

const singleLine = (text = "") => text.replace(/[<>]/g, "").replace(/\s+/gu, " ").trim();

export function buildRuntimeInfoBlock(input: {
  readonly harness: string;
  readonly modelSlug: string;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  readonly runtimeMode: RuntimeMode;
}): HostInstructionBlock {
  const model = singleLine(input.modelSlug);
  const name = singleLine(input.modelName);
  const effort = singleLine(input.reasoningEffort);
  const label = name && name !== model ? `${name} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${label}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  return {
    key: "runtime_info",
    kind: "runtime_info",
    text: `<runtime_info>In case you're asked: you are running in Workloom through the ${singleLine(input.harness)} harness${modelInfo}${effortInfo}, with ${input.runtimeMode} runtime mode. No need to mention this otherwise.</runtime_info>`,
  };
}
