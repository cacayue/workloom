import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { threads } from "./api";
import { mergeInspectionPage, originalMessage, type InspectionOrigin, type InspectionSource } from "./run-evidence";
import { RunInspection } from "./run-inspection";
import { ContextHistory } from "./run-relationships";
import { RuntimeRequestView } from "./runtime-request-card";
import { RunDetails } from "./turn-run-details";

async function readSource(threadId: string, source: InspectionSource, signal: AbortSignal) {
  try {
    if (source.kind === "member") {
      const { member, readable, runs } = await threads.memberDetail(source.parentId, source.id, signal);
      const task = member.tasks.find(task => task.delegationId === source.delegationId);
      if (!readable || member.childThreadId !== source.id || member.parentThreadId !== source.parentId ||
          !task || task.boundRunId !== source.runId) return null;
      // A later follow-up can be the newest task of the same member. Never show it in place of this one.
      const run = runs.find(run => run.runId === source.runId);
      return { kind: "member" as const, id: member.childThreadId, run };
    }
    const target = { by: "run" as const, id: source.id, limit: 500 };
    const first = await threads.runDetails(target, signal);
    if (first === "unavailable") return null;
    // Read the existing Run and pending approvals only; never open a native history session.
    const snapshot = await threads.snapshot(threadId, signal, false);
    const run = snapshot.runs.find(run => run.id === source.id);
    if (!run || run.threadId !== threadId) return null;
    const attempts = snapshot.attempts.filter(attempt => attempt.runId === run.id);
    if (source.kind === "approval") {
      if (!source.attemptId || !attempts.some(attempt => attempt.id === source.attemptId)) return null;
      const requests = snapshot.pendingRequests.filter(request =>
        request.kind === "approval" && request.attemptId === source.attemptId);
      return requests.length ? { kind: "approval" as const, requests } : null;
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

function LocatedRecord({ threadId, source, back, button }: {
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
      data.kind === "approval" ? data.requests.map(request => <RuntimeRequestView key={request.id} threadId={threadId} disabled request={request} />) :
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
export function LiveRunInspection({ threadId, revision, children }: {
  threadId: string | undefined; revision: string; children: ReactNode;
}) {
  const client = useQueryClient();
  const origin = useRef<InspectionOrigin | null>(null);
  const locationRef = useRef<HTMLButtonElement>(null);
  const [source, setSource] = useState<InspectionSource>();
  const location = source && threadId && <LocatedRecord threadId={threadId} source={source} button={locationRef} back={() => {
    setSource(undefined);
    if (origin.current) originalMessage(origin.current)?.focus();
  }} />;
  return <RunInspection revision={revision} locationRef={locationRef} onBegin={from => { origin.current = from; setSource(undefined); }}
    onLocate={setSource} read={(query, signal) => client.fetchQuery({
      queryKey: ["inspection-page", query], gcTime: 0, retry: false, networkMode: "always",
      queryFn: () => threads.runDetails(query, signal),
    })}>
    <Location.Provider value={location}>{children}</Location.Provider>
  </RunInspection>;
}
