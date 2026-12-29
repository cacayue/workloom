import { createContext, useContext } from "react";
import type { ModelSelection, SettingsSnapshot } from "@workloom/contracts";

// A missing project field inherits. An explicit null disables a global team.
export function defaultCrew(settings: SettingsSnapshot["settings"] | undefined, projectId: string | null) {
  const override = projectId ? settings?.projectOverrides[projectId]?.defaultCrewId : undefined;
  return override === undefined ? settings?.defaultCrewId ?? null : override;
}

export const ThreadSettings = createContext<SettingsSnapshot["settings"] | undefined>(undefined);
export const useThreadSettings = () => useContext(ThreadSettings);
export const RememberModel = createContext<((selection: ModelSelection) => void) | undefined>(undefined);
