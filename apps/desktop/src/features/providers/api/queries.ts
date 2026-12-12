import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client.ts";


export function providersQueryOptions() {
  return apiQuery.providers.list.queryOptions({
    refetchInterval: ({ state }) => state.data?.providers.some((provider) =>
      provider.enabled && provider.status === "warning" &&
      !provider.installed && provider.auth.status === "unknown" && provider.version === null
    ) ? 1_000 : false,
  });
}

export function useRefreshProviders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (instanceId?: string) => instanceId
      ? api.providers.refreshInstance({ body: { instanceId } })
      : api.providers.refresh(),
    onSuccess: async data => {
      const queryKey = providersQueryOptions().queryKey;
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, data);
      await client.invalidateQueries({ queryKey: apiQuery.usage.summary.key() });
    },
  });
}
