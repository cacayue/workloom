import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { listProviders, refreshProviders } from "./requests.ts";

const providersQueryKey = ["providers"] as const;

export function providersQueryOptions() {
  return queryOptions({ queryKey: providersQueryKey, queryFn: ({ signal }) => listProviders(signal) });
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
