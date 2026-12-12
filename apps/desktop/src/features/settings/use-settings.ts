import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client";
import type { SettingsPatch } from "@workloom/contracts";

export function useSettings() {
  const client = useQueryClient();
  const options = apiQuery.settings.get.queryOptions();
  const snapshot = useQuery(options);
  const change = useMutation({
    mutationFn: (body: SettingsPatch) => api.settings.update({ body }),
    onSuccess: data => client.setQueryData(options.queryKey, data),
  });
  return { snapshot, change };
}
