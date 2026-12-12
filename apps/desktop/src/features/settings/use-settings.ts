import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client";
import type { SettingsPatch } from "@workloom/contracts";

export function useSettings() {
  const client = useQueryClient();
  const options = apiQuery.settings.get.queryOptions();
  const snapshot = useQuery(options);
  const change = useMutation({
    mutationFn: (body: SettingsPatch) => api.settings.update({ body }),
    onSuccess: async (data, patch) => {
      client.setQueryData(options.queryKey, data);
      if (patch.providerInstances) {
        await client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      }
    },
  });
  return { snapshot, change };
}
