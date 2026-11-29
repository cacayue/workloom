import type { ModelSelection } from "./model-selection.ts";
import type { ServerProviderModel } from "./server-provider.ts";
import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const optionFields = {
  id: z.string(),
  label: z.string(),
  description: z.string().exactOptional(),
};

const providerOptionChoiceSchema = z.object({
  ...optionFields,
  isDefault: z.boolean().exactOptional(),
});

export const providerOptionDescriptorSchema = z.discriminatedUnion("type", [
  z.object({
    ...optionFields,
    type: z.literal("select"),
    options: z.array(providerOptionChoiceSchema),
    currentValue: z.string().exactOptional(),
    promptInjectedValues: z.array(z.string()).exactOptional(),
    // Marks an agent's own reasoning control, such as ACP thought_level.
    role: z.literal("reasoning").exactOptional(),
  }),
  z.object({
    ...optionFields,
    type: z.literal("boolean"),
    currentValue: z.boolean().exactOptional(),
  }),
]);

export const modelCapabilitiesSchema = z.object({
  optionDescriptors: z.array(providerOptionDescriptorSchema).exactOptional(),
});

export type ProviderOptionChoice = DeepReadonly<z.infer<typeof providerOptionChoiceSchema>>;
export type ProviderOptionDescriptor = DeepReadonly<z.infer<typeof providerOptionDescriptorSchema>>;
export type SelectProviderOptionDescriptor = Extract<ProviderOptionDescriptor, { type: "select" }>;
export type BooleanProviderOptionDescriptor = Extract<ProviderOptionDescriptor, { type: "boolean" }>;
export type ModelCapabilities = DeepReadonly<z.infer<typeof modelCapabilitiesSchema>>;

export interface CustomModelEntry {
  readonly slug: string;
  readonly name?: string;
  readonly capabilities?: ModelCapabilities;
}

export type CustomModelSetting = string | CustomModelEntry;

const providerOptionSelectionValueSchema = z.union([z.string(), z.boolean()]);
const providerOptionSelectionSchema = z.object({
  id: z.string(),
  value: providerOptionSelectionValueSchema,
});
export const providerOptionSelectionsSchema = z.array(providerOptionSelectionSchema);

export type ProviderOptionSelectionValue = DeepReadonly<z.infer<typeof providerOptionSelectionValueSchema>>;
export type ProviderOptionSelection = DeepReadonly<z.infer<typeof providerOptionSelectionSchema>>;
export type ProviderOptionSelections = DeepReadonly<z.infer<typeof providerOptionSelectionsSchema>>;

export function normalizeModelSelection(selection: ModelSelection, model: ServerProviderModel | undefined): ModelSelection {
  const options: ProviderOptionSelection[] = [];
  for (const descriptor of model?.capabilities?.optionDescriptors ?? []) {
    const chosen = selection.options?.find(option => option.id === descriptor.id)?.value;
    const value = descriptor.type === "boolean"
      ? typeof chosen === "boolean" ? chosen : descriptor.currentValue
      : descriptor.options.find(choice => choice.id === chosen)?.id
        ?? descriptor.options.find(choice => choice.isDefault)?.id
        ?? descriptor.options.find(choice => choice.id === descriptor.currentValue)?.id;
    if (value !== undefined) options.push({ id: descriptor.id, value });
  }
  return { instanceId: selection.instanceId, model: selection.model, ...(options.length && { options }) };
}

export function mergeModelOptionSelection(options: ProviderOptionSelections | undefined, id: string, value: ProviderOptionSelectionValue): ProviderOptionSelections {
  return [...(options ?? []).filter(option => option.id !== id), { id, value }];
}
