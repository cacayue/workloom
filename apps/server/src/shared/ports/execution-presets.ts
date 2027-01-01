import type {
  AgentPreset,
  Crew,
  IsoDateTime,
  ProjectId,
  SaveAgentPresetBody,
  SaveCrewBody,
} from "@workloom/contracts";

export type Mutable<T> = T extends readonly (infer Item)[]
  ? Mutable<Item>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

type SaveCrewStoreResult =
  | { readonly status: "saved"; readonly crew: Mutable<Crew> }
  | { readonly status: "crew_not_found" }
  | { readonly status: "forbidden_preset_scope" }
  | { readonly status: "preset_not_found"; readonly presetId: string };

export interface ExecutionPresetsStore {
  readonly listVisiblePresets: (scopeProjectId?: ProjectId | null) => Mutable<AgentPreset>[];
  readonly getPresetById: (presetId: string) => Mutable<AgentPreset> | null;
  readonly getPresetsByIds: (presetIds: readonly string[]) => Map<string, Mutable<AgentPreset>>;
  readonly savePreset: (body: SaveAgentPresetBody, at: IsoDateTime, confirmedRuntimeMode?: boolean) => Mutable<AgentPreset> | null;
  readonly deletePreset: (presetId: string) => boolean;
  readonly listVisibleCrews: (scopeProjectId?: ProjectId | null) => Mutable<Crew>[];
  readonly getCrewById: (crewId: string) => Mutable<Crew> | null;
  readonly saveCrew: (body: SaveCrewBody, at: IsoDateTime) => SaveCrewStoreResult;
  readonly deleteCrew: (crewId: string) => boolean;
}
