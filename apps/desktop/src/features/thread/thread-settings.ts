import { createContext, useContext } from "react";
import type { SettingsSnapshot } from "@workloom/contracts";

export const ThreadSettings = createContext<SettingsSnapshot["settings"] | undefined>(undefined);
export const useThreadSettings = () => useContext(ThreadSettings);
