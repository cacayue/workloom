import { createContext, useContext } from "react";
import type { ModelSelection, SettingsSnapshot } from "@workloom/contracts";

export const ThreadSettings = createContext<SettingsSnapshot["settings"] | undefined>(undefined);
export const useThreadSettings = () => useContext(ThreadSettings);
export const RememberModel = createContext<((selection: ModelSelection) => void) | undefined>(undefined);
