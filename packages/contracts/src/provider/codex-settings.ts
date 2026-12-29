import type { CustomModelSetting } from "./model.ts";

export interface CodexSettings {
  readonly setupMode?: "managed" | "existing";
  readonly enabled: boolean;
  readonly binaryPath: string;
  readonly homePath: string;
  readonly shadowHomePath: string;
  readonly launchArgs: string;
  readonly customModels: readonly CustomModelSetting[];
}
