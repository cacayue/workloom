import type { PendingRequest, RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { DelegationContext } from "./delegation-context";
import { OriginalRun, readOriginalMember } from "./original-member";
import { threads } from "./api";
import { mergeInspectionPage, originalMessage, type InspectionOrigin, type InspectionSource } from "./run-evidence";
import { RunInspection } from "./run-inspection";
import { ContextHistory } from "./run-relationships";
import { ApprovalPreview } from "./runtime-request-card";
import { RunDetails } from "./turn-run-details";

async function readSource(threadId: string, source: InspectionSource, signal: AbortSignal) {
  try {
    if (source.kind === "member") return await readOriginalMember(source, signal);
    const target = { by: "run" as const, id: source.id, limit: 500 };
    const first = await threads.runDetails(target, signal);
    if (first === "unavailable") return null;
    // Read the existing Run and pending approvals only; never open a native history session.
    const snapshot = await threads.snapshot(threadId, signal, false);
    const run = snapshot.runs.find(run => run.id === source.id);
    if (snapshot.thread.id !== threadId || !run || run.threadId !== threadId) return null;
    const attempts = snapshot.attempts.filter(attempt => attempt.runId === run.id);
    if (source.kind === "approval") {
      if (!source.attemptId || !attempts.some(attempt => attempt.id === source.attemptId)) return null;
      const requests = snapshot.pendingRequests.filter(request =>
        request.kind === "approval" && request.attemptId === source.attemptId);
      return { kind: "approval" as const, requests };
    }
    let page = first;
    while (page.hasMore) {
      const next = await threads.runDetails({ ...target, cursor: page.cursor }, signal);
      if (next === "unavailable") return null;
      page = mergeInspectionPage(page, next);
      if (next.mode === "replace") break;
    }
    return { kind: "run" as const, run, attempts, page };
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 403 || error.status === 404)) return null;
    throw error;
  }
}

function LocatedRecord({ threadId, source, back, button, originals }: {
  originals: readonly PendingRequest[];
  threadId: string; source: InspectionSource; back: () => void; button: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation("workbench");
  const [session] = useState(() => crypto.randomUUID());
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ["inspection-source", session], queryFn: ({ signal }) => readSource(threadId, source, signal),
    gcTime: 0, retry: false, refetchOnWindowFocus: true,
    enabled: query => query.state.data !== null,
    refetchInterval: 3000,
  });
  return <section className="space-y-2 border-t border-hairline pt-4">
    {isPending ? <output>{t("inspectReading")}</output> : isError ? <>
      <output>{t("inspectError")}</output>
      <Button variant="outline" onClick={() => void refetch()}>{t("inspectRetry")}</Button>
    </> : !data ? <output>{t("inspectUnavailable")}</output> :
      data.kind === "approval" ? originals.length ? originals.map(request =>
        <ApprovalPreview key={request.id} pending={data.requests} request={request} />)
        : <output>{t("inspectRequestUnavailable")}</output> :
      data.kind === "member" ? <>
        <h2 className="break-all text-section">{data.id}</h2>
        {data.run ? <RunDetails run={data.run} attempts={data.run.attempts} /> : <output>{t("inspectNoRun")}</output>}
      </> : <>
        <h2 className="text-section">{t("inspectPrevious")}</h2>
        <RunDetails run={data.run} attempts={data.attempts} />
        <ContextHistory page={data.page} locate={undefined} />
      </>}
    <Button ref={button} variant="outline" onClick={back}>{t("inspectBack")}</Button>
  </section>;
}

const Location = createContext<ReactNode>(null);
export function InspectionLocation() {
  return useContext(Location);
}

// Keep the session above the queue and message rows: neither trigger is stable across dispatch.
export function LiveRunInspection({ threadId, revision, children, requests, onReviewed }: {
  onReviewed?: ((target: RunDetailsQuery, page: RunDetailsPage) => void) | undefined;
  requests: readonly PendingRequest[];
  threadId: string | undefined; revision: string; children: ReactNode;
}) {
  const client = useQueryClient();
  const { t } = useTranslation("workbench");
  const member = useContext(DelegationContext)?.originalMember;
  const pin = member?.pin;
  const origin = useRef<InspectionOrigin | null>(null);
  const locationRef = useRef<HTMLButtonElement>(null);
  // Pin before the async details read: a replacement may arrive even before Locate.
  const opened = useRef<{ threadId: string | undefined; requests: readonly PendingRequest[] }>(undefined);
  const [visit, setVisit] = useState<{ source: InspectionSource; threadId: string; originals: readonly PendingRequest[] }>();
  const location = pin ? <section className="space-y-2 border-t border-hairline pt-4">
    <OriginalRun pin={pin} />
    <Button ref={locationRef} variant="outline" onClick={pin.back}>{t("inspectBack")}</Button>
  </section> : visit && visit.threadId === threadId && <LocatedRecord key={JSON.stringify([threadId, visit.source])}
    threadId={visit.threadId} source={visit.source} originals={visit.originals} button={locationRef} back={() => {
    setVisit(undefined);
    if (origin.current) originalMessage(origin.current)?.focus();
  }} />;
  return <RunInspection presentation="fixed" revision={revision} onReviewed={(target, page) => {
      if (threadId && opened.current?.threadId === threadId) onReviewed?.(target, page);
    }} locationRef={pin?.button ?? locationRef} onBegin={from => {
      opened.current = { threadId, requests };
      const viewport = from.button.closest<HTMLElement>("[data-reading-viewport]");
      origin.current = viewport
        ? { ...from, offset: from.button.getBoundingClientRect().top - viewport.getBoundingClientRect().top }
        : from;
      setVisit(undefined);
      member?.clear();
    }}
    onLocate={next => {
      if (next.kind === "member" && member && next.parentId === threadId && origin.current) {
        member.open(next, origin.current);
      } else if (threadId && opened.current?.threadId === threadId) {
        const originals = next.kind === "approval" ? opened.current.requests.filter(request =>
          request.kind === "approval" && !!next.attemptId && request.attemptId === next.attemptId) : [];
        setVisit({ source: next, threadId, originals });
      }
    }} read={(query, signal) => client.fetchQuery({
      queryKey: ["inspection-page", query], gcTime: 0, retry: false, networkMode: "always",
      queryFn: () => threads.runDetails(query, signal),
    })}>
    <Location.Provider value={location}>{children}</Location.Provider>
  </RunInspection>;
}
