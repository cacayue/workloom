import { useEffect, useEffectEvent, useState } from "react";
import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { mergeInspectionPage } from "./run-evidence";

export type ReviewPageReader = (query: RunDetailsQuery, signal: AbortSignal) => Promise<RunDetailsPage | "unavailable">;
type ReadResult = { status: "ready" | "error" | "unavailable"; request: number; revision: string | number | undefined };

// The caller keys the mounted reader by thread and Run. One panel, one active cursor.
export function useRunReviewPage(target: RunDetailsQuery, read: ReviewPageReader, revision?: string | number) {
  const [page, setPage] = useState<RunDetailsPage>();
  const [result, settle] = useState<ReadResult>();
  const [request, setRequest] = useState(0);
  const { by, id, limit } = target;
  const load = useEffectEvent(async (signal: AbortSignal) => {
    if (result?.status === "unavailable") return;
    try {
      const next = await read({ by, id, ...(limit !== undefined && { limit }), ...(page && { cursor: page.cursor }) }, signal);
      if (signal.aborted) return;
      if (next === "unavailable") {
        setPage(undefined);
        settle({ status: "unavailable", request, revision });
      } else {
        setPage(previous => mergeInspectionPage(previous, next));
        settle({ status: "ready", request, revision });
      }
    } catch {
      if (!signal.aborted) settle({ status: "error", request, revision });
    }
  });
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return load(controller.signal);
    });
    return () => controller.abort();
  }, [request, revision]);
  const status = result?.status === "unavailable" || (result?.request === request && result.revision === revision)
    ? result.status : "loading";
  return { page, status, reload: () => setRequest(value => value + 1) };
}
