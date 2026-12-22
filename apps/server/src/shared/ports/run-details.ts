import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";

/** A live, Host-issued capability. Never decoded from a query or a cursor. */
interface RunDetailsReader {
  readonly key: string;
  readonly threadId: string;
  readonly canRead: (threadId: string) => boolean;
  readonly recheck: () => void;
}

export type QueryRunDetails = (
  target: Pick<RunDetailsQuery, "by" | "id">,
  cursor?: string,
  limit?: number,
  reader?: RunDetailsReader,
) => Promise<RunDetailsPage>;
