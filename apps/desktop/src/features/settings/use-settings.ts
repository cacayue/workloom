import { reportSettingFailure } from "./settings-feedback";
import { comparison, guardedChange } from "@/api/guarded-change";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client";
import { defaultServerSettings, type ModelSelection, type SettingsPatch } from "@workloom/contracts";

type SettingsChange = SettingsPatch | "reload" | "overwriteDefaults" | "restoreGeneral";

export function useSettingsChange(inSettings = true) {
  const client = useQueryClient();
  const options = apiQuery.settings.get.queryOptions();
  async function applyChange(change: SettingsChange) {
    if (change === "reload") return api.settings.reload();
    const { workbench, continueThreadsAfterRestart } = defaultServerSettings;
    const patch = change === "restoreGeneral" ? { workbench, continueThreadsAfterRestart }
      : change === "overwriteDefaults" ? defaultServerSettings : change;
    const keys = Object.keys(patch) as (keyof SettingsPatch)[];
    const fields = Object.keys(patch.workbench ?? {});
    const configs = Object.fromEntries(Object.entries((patch as SettingsPatch).providerInstances ?? {}).map(([id, instance]) =>
      [id, instance.config === undefined ? null : Object.keys(instance.config)]));
    const target = { keys, fields, configs, token: await comparison(patch), overwrite: change === "overwriteDefaults" };
    return guardedChange("settings", target, () => change === "overwriteDefaults"
      ? api.settings.overwriteDefaults({ body: { confirm: true } })
      : api.settings.update({ body: patch as SettingsPatch }), () => "", async original => {
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      const data = await client.fetchQuery({ ...options, staleTime: 0, retry: false });
      if (original.overwrite && data.diagnostics.length) return false;
      const values = Object.fromEntries(original.keys.map(key => [key, key === "workbench"
        ? Object.fromEntries(Object.entries(data.settings.workbench).filter(([k]) => original.fields.includes(k)))
        : data.settings[key]]));
      if (original.keys.includes("providerInstances")) {
        values.providerInstances = Object.fromEntries(Object.entries(data.settings.providerInstances).map(([id, instance]) => {
          const { config, ...entry } = instance;
          const selected = original.configs[id];
          return [id, selected ? { ...entry, config: Object.fromEntries(Object.entries(config ?? {})
            .filter(([field]) => selected.includes(field))) } : entry];
        }));
        await client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      }
      return await comparison(values) === original.token;
    });
  }
  return useMutation({
    scope: { id: "settings" },
    onError: error => { if (!inSettings) reportSettingFailure(error); },
    mutationFn: (change: SettingsChange | { remember: ModelSelection }) => {
      if (typeof change !== "object" || !("remember" in change)) return applyChange(change);
      // Read at execution time so quick switches retain the preceding provider's choice.
      const prefs = client.getQueryData(options.queryKey)!.settings.providerModelPreferences;
      const { instanceId, model, options: selectedOptions } = change.remember;
      return applyChange({ providerModelPreferences: {
        ...prefs,
        [instanceId]: {
          ...(prefs[instanceId] ?? { favoriteModels: [], hiddenModels: [] }),
          defaultModelSelection: { instanceId, model, ...(selectedOptions && { options: [...selectedOptions] }) },
        },
      } });
    },
    onSuccess: async (data, change) => {
      // A read started before the write must not restore the previous defaults.
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      client.setQueryData(options.queryKey, data);
      if (change === "overwriteDefaults" || change === "reload" ||
          (typeof change === "object" && "providerInstances" in change && change.providerInstances)) {
        await client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      }
    },
  });
}

export function useSettings(inSettings = false) {
  const snapshot = useQuery(apiQuery.settings.get.queryOptions());
  const change = useSettingsChange(inSettings);
  return { snapshot, change };
}
