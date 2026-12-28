import { invalidateUsage } from "@/api/usage-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiQuery } from "@/api/orpc-client.ts";

export function useRefreshProviders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (target?: string | { instanceId: string; model: string }) => target
      ? api.providers.refreshInstance({ body: typeof target === "string" ? { instanceId: target } : target })
      : api.providers.refresh(),
    onSettled: async () => {
      // A late mutation may contain a catalog for an instance that has since been replaced.
      await client.invalidateQueries({ queryKey: apiQuery.providers.list.key() });
      await invalidateUsage(client);
    },
  });
}
