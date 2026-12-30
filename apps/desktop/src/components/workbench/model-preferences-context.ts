import { createContext, useContext, useState } from "react";
import type { ModelSelection, SettingsSnapshot } from "@workloom/contracts";
import type { ProvidersSettingsState } from "./settings-types";

type ProjectDefaults = SettingsSnapshot["settings"]["projectOverrides"][string];

export interface SavedPreferences {
  projectDefaults?: {
    values: Record<string, ProjectDefaults>;
    replace(id: string, value?: ProjectDefaults): void;
  };
  teams?: {
    global: string | null;
    projects: Record<string, string | null | undefined>;
    change: (projectId: string | null, value: string | null | undefined) => void;
  };
  values: Record<string, ModelSelection | null>;
  favorites: Record<string, boolean>;
  hidden: Record<string, boolean>;
  modes: Record<string, string>;
  select(scope: string, value: ModelSelection | null): void;
  flag(key: string, field: "favorites" | "hidden"): void;
  hideModels(id: string, slugs: string[]): void;
  mode(key: string, value: string): void;
}

export function usePreferences(
  state: ProvidersSettingsState,
  saved?: SavedPreferences,
) {
  const [values, setValues] = useState<Record<string, ModelSelection | null>>({
    global: state.defaultModel,
  });
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const models = state.instances.filter(instance => instance.enabled)
    .flatMap((instance) => [
      ...state.availableModels.filter(
        (m) => m.instanceId === instance.instanceId,
      ),
      ...instance.customModels.map((entry) => {
        const m = typeof entry === "string" ? { slug: entry } : entry;
        return {
          key: instance.instanceId + ":" + m.slug,
          instanceId: instance.instanceId,
          model: m.slug,
          isDefault: false,
          label: m.name ?? m.slug,
          descriptors: m.capabilities?.optionDescriptors ?? [],
        };
      }),
    ])
    .sort(
      (a, b) =>
        Number(!!(saved ?? { favorites }).favorites[b.key]) -
        Number(!!(saved ?? { favorites }).favorites[a.key]),
    );
  return {
    models,
    instances: state.instances,
    ...(saved ?? {
      values,
      favorites,
      hidden,
      modes,
      select: (scope: string, value: ModelSelection | null) =>
        setValues((p) => ({ ...p, [scope]: value })),
      flag: (key: string, field: "favorites" | "hidden") =>
        (field === "favorites" ? setFavorites : setHidden)((p) => ({
          ...p,
          [key]: !p[key],
        })),
      hideModels: (id: string, slugs: string[]) => setHidden(prev => ({
        ...prev, ...Object.fromEntries(slugs.map(slug => [id + ":" + slug, true])),
      })),
      mode: (key: string, value: string) =>
        setModes((p) => ({ ...p, [key]: value })),
    }),
  };
}
export const ModelPreferencesContext = createContext<ReturnType<typeof usePreferences> | null>(null);
export function useModelPreferences() {
  const value = useContext(ModelPreferencesContext);
  if (!value) throw new Error("Missing model preferences");
  return value;
}
