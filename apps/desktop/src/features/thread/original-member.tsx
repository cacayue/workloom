import { RUNTIME_ERROR_CODES, type MemberRunAttemptDetail } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { isAccessDenied } from "./thread-failure";
import { threads } from "./api";
import type { InspectionSource } from "./run-evidence";
import { MemberDisposition } from "./member-disposition";
import { matchOriginalMember } from "./member-projection";

type Source = Extract<InspectionSource, { kind: "member" }>;
async function readMember(source: Source, signal: AbortSignal) {
  try {
    const response = await threads.memberDetail(source.parentId, source.id, signal);
    if (!response.readable || response.member.reuse.reasonCode === "caller_not_authorized") return "denied" as const;
    return matchOriginalMember(source, response);
  } catch (error) {
    if (isAccessDenied(error) || (error instanceof ApiClientError && error.status === 409 &&
        error.errorInfo.code === RUNTIME_ERROR_CODES.ThreadReadOnly)) return "denied" as const;
    throw error;
  }
}

async function readVisit(source: Source, signal: AbortSignal) {
  try {
    const detail = await readMember(source, signal);
    if (!detail || detail === "denied") return detail;
    // The desktop result endpoint uses readonly_view, not the Agent's read/consume path.
    const result = detail.task.resultReady && source.runId
      ? await threads.delegationResult(source.parentId, source.delegationId, source.runId, signal)
      : undefined;
    return { ...detail, result };
  } catch (error) {
    if (isAccessDenied(error)) return "denied" as const;
    if (error instanceof ApiClientError && error.status === 404) return null;
    throw error;
  }
}

export function OriginalRun({ source, onDenied, children }: {
  source: Source; onDenied?: ((id: string) => void) | undefined; children: (run: MemberRunAttemptDetail) => ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const session = useId();
  const query = useQuery({
    queryKey: ["original-member", session, source],
    queryFn: ({ signal }) => readVisit(source, signal),
    enabled: query => query.state.data !== null && query.state.data !== "denied",
    gcTime: 0, retry: false, refetchInterval: 3000,
  });
  useLayoutEffect(() => {
    if (query.data === "denied") onDenied?.(source.id);
  }, [query.data, onDenied, source.id]);
  const data = !query.isError && query.data !== "denied" ? query.data : undefined;
  return <>
    <div className="space-y-2 px-4 py-3 sm:px-6">
      {query.isPending ? <output>{t("inspectReading")}</output> : query.isError ? <>
        <output>{t("inspectError")}</output>
        <Button variant="outline" onClick={() => void query.refetch()}>{t("inspectRetry")}</Button>
      </> : !data ? <output>{t("inspectUnavailable")}</output> : <>
        <h3 className="break-words text-section">{data.name}</h3>
        {data.result?.resultDisposition && <MemberDisposition disposition={data.result.resultDisposition} />}
        {data.result?.body && <details>
          <summary className="cursor-pointer">{t("decisionOriginal")}</summary>
          <p data-i18n-preserve className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words">{data.result.body}</p>
        </details>}
        {!data.run && <output>{t(data.task.status === "queued" ? "queued" : "inspectNoRun")}</output>}
      </>}
    </div>
    {data?.run && children(data.run)}
  </>;
}
