import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client";
import { defaultServerSettings, type ModelSelection, type SettingsPatch } from "@workloom/contracts";

type SettingsChange = SettingsPatch | "reload" | "overwriteDefaults" | "restoreGeneral";

async function applyChange(change: SettingsChange) {
  switch (change) {
    case "reload":
      return api.settings.reload();
    case "overwriteDefaults":
      return api.settings.overwriteDefaults({ body: { confirm: true } });
    case "restoreGeneral": {
      const snapshot = await api.settings.resetWorkbench();
      const { continueThreadsAfterRestart } = defaultServerSettings;
      return snapshot.settings.continueThreadsAfterRestart === continueThreadsAfterRestart
        ? snapshot
        : api.settings.update({ body: { continueThreadsAfterRestart } });
    }
    default:
      return api.settings.update({ body: change });
  }
}

export function useSettingsChange() {
  const client = useQueryClient();
  const options = apiQuery.settings.get.queryOptions();
  return useMutation({
    scope: { id: "settings" },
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

export function useSettings() {
  const snapshot = useQuery(apiQuery.settings.get.queryOptions());
  const change = useSettingsChange();
  return { snapshot, change };
}
