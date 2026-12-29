import { createContext, useContext, useLayoutEffect } from "react";

import { ApiClientError } from "@/api/orpc-client";

export function saveUnconfirmed(error: unknown) {
  return error instanceof ApiClientError && (error.errorInfo.code === "Client:NetworkError" ||
    (error.errorInfo.code === "Client:InvalidResponse" && error.status !== undefined && error.status >= 200 && error.status < 300));
}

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
