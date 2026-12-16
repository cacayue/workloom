import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client";
import { defaultServerSettings, type SettingsPatch } from "@workloom/contracts";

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

export function useSettings() {
  const client = useQueryClient();
  const options = apiQuery.settings.get.queryOptions();
  const snapshot = useQuery(options);
  const change = useMutation({
    mutationFn: applyChange,
    onSuccess: async (data, change) => {
      client.setQueryData(options.queryKey, data);
      if (change === "overwriteDefaults" || change === "reload" ||
          (typeof change === "object" && change.providerInstances)) {
        await client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      }
    },
  });
  return { snapshot, change };
}
