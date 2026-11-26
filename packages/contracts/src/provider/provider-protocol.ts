import type { ServerProvider } from "./server-provider.ts";

export interface ProvidersListResponse {
  readonly providers: ReadonlyArray<ServerProvider>;
}
