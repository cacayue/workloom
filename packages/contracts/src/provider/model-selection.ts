import type { ProviderOptionSelections } from "./model.ts";
import type { ProviderInstanceId } from "./provider-instance.ts";

export interface ModelSelection {
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly options?: ProviderOptionSelections;
}