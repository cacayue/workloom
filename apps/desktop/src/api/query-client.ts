import { QueryClient } from "@tanstack/react-query";

export function createQueryClient() {
  // The Renderer talks to the local Host, including when the OS has no external network.
  return new QueryClient({ defaultOptions: { queries: { networkMode: "always", retry: 1, refetchOnWindowFocus: false } } });
}
