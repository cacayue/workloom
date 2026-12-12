import type {
  SettingsSnapshot,
  SettingsPatch,
  RuntimeMode,
  ThreadEnvMode,
} from "@workloom/contracts";
import type { SavedPreferences } from "./settings-model-picker";

export function savedModelPreferences(
  s: SettingsSnapshot["settings"],
  update: (patch: SettingsPatch) => void,
): SavedPreferences {
  const prefs = s.providerModelPreferences;
  const overrides = s.projectOverrides;
  const values: SavedPreferences["values"] = {
    global: s.defaultModelSelection,
  };
  const favorites: Record<string, boolean> = {},
    hidden: Record<string, boolean> = {},
    modes: Record<string, string> = {};
  for (const [id, p] of Object.entries(prefs)) {
    values["provider:" + id] = p.defaultModelSelection;
    for (const slug of p.favoriteModels) favorites[id + ":" + slug] = true;
    for (const slug of p.hiddenModels) hidden[id + ":" + slug] = true;
  }
  for (const [id, p] of Object.entries(overrides)) {
    values["project:" + id] = p.defaultModelSelection ?? null;
    modes[id + ":env"] = p.defaultThreadEnvMode ?? "";
    modes[id + ":mode"] = p.defaultRuntimeMode ?? "";
  }
  const pref = (id: string) =>
    prefs[id] ?? {
      defaultModelSelection: null,
      favoriteModels: [],
      hiddenModels: [],
    };
  return {
    values,
    favorites,
    hidden,
    modes,
    select(scope, v) {
      const value = v
        ? ({
            ...v,
            ...(v.options && { options: [...v.options] }),
          } as NonNullable<typeof s.defaultModelSelection>)
        : null;
      if (scope === "global") return update({ defaultModelSelection: value });
      const id = scope.slice(scope.indexOf(":") + 1);
      if (scope.startsWith("project:"))
        update({
          projectOverrides: {
            ...overrides,
            [id]: { ...overrides[id], defaultModelSelection: value },
          },
        });
      else
        update({
          providerModelPreferences: {
            ...prefs,
            [id]: { ...pref(id), defaultModelSelection: value },
          },
        });
    },
    flag(key, field) {
      const i = key.indexOf(":"),
        id = key.slice(0, i),
        slug = key.slice(i + 1),
        k = field === "favorites" ? "favoriteModels" : "hiddenModels";
      const p = pref(id),
        list = p[k];
      update({
        providerModelPreferences: {
          ...prefs,
          [id]: {
            ...p,
            [k]: list.includes(slug)
              ? list.filter((s) => s !== slug)
              : [...list, slug],
          },
        },
      });
    },
    hideModels(id, slugs) {
      const current = pref(id);
      update({ providerModelPreferences: { ...prefs,
        [id]: { ...current, hiddenModels: [...new Set([...current.hiddenModels, ...slugs])] },
      } });
    },
    mode(key, v) {
      const id = key.slice(0, key.lastIndexOf(":"));
      update({
        projectOverrides: {
          ...overrides,
          [id]: {
            ...overrides[id],
            ...(key.endsWith(":env")
              ? { defaultThreadEnvMode: (v as ThreadEnvMode) || null }
              : { defaultRuntimeMode: (v as RuntimeMode) || null }),
          },
        },
      });
    },
  };
}
