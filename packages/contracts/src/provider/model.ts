export interface ProviderOptionChoice {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly isDefault?: boolean;
}

interface ProviderOptionDescriptorBase {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
}

export interface SelectProviderOptionDescriptor extends ProviderOptionDescriptorBase {
  readonly type: "select";
  readonly options: ReadonlyArray<ProviderOptionChoice>;
  readonly currentValue?: string;
  readonly promptInjectedValues?: ReadonlyArray<string>;
  /** Marks the reasoning control when its id is an agent's own, such as an ACP `thought_level`. */
  readonly role?: "reasoning";
}

export interface BooleanProviderOptionDescriptor extends ProviderOptionDescriptorBase {
  readonly type: "boolean";
  readonly currentValue?: boolean;
}

export type ProviderOptionDescriptor =
  | SelectProviderOptionDescriptor
  | BooleanProviderOptionDescriptor;

export interface ModelCapabilities {
  readonly optionDescriptors?: ReadonlyArray<ProviderOptionDescriptor>;
}

export interface CustomModelEntry {
  readonly slug: string;
  readonly name?: string;
  readonly capabilities?: ModelCapabilities;
}

export type CustomModelSetting = string | CustomModelEntry;

export type ProviderOptionSelectionValue = string | boolean;

export interface ProviderOptionSelection {
  readonly id: string;
  readonly value: ProviderOptionSelectionValue;
}

export type ProviderOptionSelections = ReadonlyArray<ProviderOptionSelection>;
