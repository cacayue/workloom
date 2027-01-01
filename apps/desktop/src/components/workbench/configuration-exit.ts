import { createContext, useContext, useLayoutEffect } from "react";

type Parts = {
  assistant: { dirty: boolean; pending: boolean };
  form: { dirty: boolean; saving: boolean; name: string; unknown: boolean };
  back: () => void;
};

export function createExitRegistry() {
  const parts: Partial<Parts> = {};
  return {
    parts,
    register<K extends keyof Parts>(key: K, value: Parts[K]) {
      parts[key] = value;
      return () => { delete parts[key]; };
    },
  };
}

export const ConfigurationExit = createContext<ReturnType<typeof createExitRegistry> | null>(null);

export function useExitPart<K extends keyof Parts>(key: K, value: Parts[K]) {
  const registry = useContext(ConfigurationExit);
  useLayoutEffect(() => registry?.register(key, value), [registry, key, value]);
}
