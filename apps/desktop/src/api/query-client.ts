import { QueryClient } from "@tanstack/react-query";

export const queryKeys = { health: ["health"], providers: ["providers"] } as const;

export function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });
}
