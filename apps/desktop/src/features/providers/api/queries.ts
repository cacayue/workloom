import { apiQuery } from "@/api/orpc-client.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshProviders } from "./requests.ts";

const providersQueryKey = apiQuery.providers.list.queryKey();

export function providersQueryOptions() {
  return apiQuery.providers.list.queryOptions({
    refetchInterval: ({ state }) => state.data?.providers.some((provider) =>
      provider.enabled && provider.status === "warning" &&
      !provider.installed && provider.auth.status === "unknown" && provider.version === null
    ) ? 1_000 : false,
  });
}

export function useRefreshProviders(listDataUpdatedAt: number) {
  const client = useQueryClient();
  const refresh = useMutation({
    mutationFn: () => refreshProviders(),
    onSuccess: (data) => {
      client.setQueryData(providersQueryKey, data);
      refresh.reset();
    },
  });

  const refreshErrorActive = refresh.isError && refresh.failureCount > 0 && listDataUpdatedAt <= refresh.submittedAt;
  return { refresh, refreshErrorActive };
}
