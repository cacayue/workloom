import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";

/** A live, Host-issued capability. Never decoded from a query or a cursor. */
export interface RunDetailsReader {
  readonly key: string;
  readonly threadId: string;
  readonly canRead: (threadId: string) => boolean;
  readonly recheck: () => void;
}

export type QueryRunDetails = (
  target: Pick<RunDetailsQuery, "by" | "id">,
  cursor?: string,
  limit?: number,
) => Promise<RunDetailsPage>;

export type ReadAsAgent = (session: {
  readonly sessionKey: string;
  readonly threadId: string;
  readonly instanceId: string;
  readonly providerSessionId: string;
  readonly scope: "parent" | "root" | "board";
  readonly assertLive: () => void;
}, query: RunDetailsQuery) => Promise<RunDetailsPage>;
