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

export interface ExecutionPresetsStore {
  readonly listVisiblePresets: (scopeProjectId?: ProjectId | null) => Mutable<AgentPreset>[];
  readonly getPresetById: (presetId: string) => Mutable<AgentPreset> | null;
  readonly getPresetsByIds: (presetIds: readonly string[]) => Map<string, Mutable<AgentPreset>>;
  readonly savePreset: (body: SaveAgentPresetBody, at: IsoDateTime) => Mutable<AgentPreset>;
  readonly deletePreset: (presetId: string) => boolean;
  readonly listVisibleCrews: (scopeProjectId?: ProjectId | null) => Mutable<Crew>[];
  readonly getCrewById: (crewId: string) => Mutable<Crew> | null;
  readonly saveCrew: (body: SaveCrewBody, at: IsoDateTime) => Mutable<Crew>;
  readonly deleteCrew: (crewId: string) => boolean;
}
