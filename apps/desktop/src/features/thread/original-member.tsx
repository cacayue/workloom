import { skipToken, useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { isAccessDenied } from "./thread-failure";
import { threads } from "./api";
import { originalMessage, type InspectionOrigin, type InspectionSource } from "./run-evidence";
import { RunDetails } from "./turn-run-details";

type Source = Extract<InspectionSource, { kind: "member" }>;
type Visit = { source: Source; origin: InspectionOrigin; key: string };

export async function readOriginalMember(source: Source, signal: AbortSignal) {
  return matchOriginalMember(source, await threads.memberDetail(source.parentId, source.id, signal));
}

export function matchOriginalMember(source: Source, { member, readable, runs }: Awaited<ReturnType<typeof threads.memberDetail>>) {
  const task = member.tasks.find(item => item.delegationId === source.delegationId);
  if (!readable || member.parentThreadId !== source.parentId || member.childThreadId !== source.id ||
      !task || task.boundRunId !== source.runId || task.boundAttemptId !== source.attemptId) return null;
  const run = runs.find(item => item.runId === source.runId);
  if (source.attemptId && !run?.attempts.some(item => item.id === source.attemptId)) return null;
  return { kind: "member" as const, id: member.childThreadId, name: task.title || task.role || task.handle, task, run };
}

async function readVisit(source: Source, signal: AbortSignal, revoke: (id: string) => void) {
  try {
    const response = await threads.memberDetail(source.parentId, source.id, signal);
    if (!response.readable || response.member.reuse.reasonCode === "caller_not_authorized") {
      if (!signal.aborted) revoke(source.id);
      return null;
    }
    const detail = matchOriginalMember(source, response);
    if (!detail) return null;
    // The desktop result endpoint uses readonly_view, not the Agent's read/consume path.
    const result = detail.task.resultReady && source.runId
      ? await threads.delegationResult(source.parentId, source.delegationId, source.runId, signal)
      : undefined;
    return { ...detail, result };
  } catch (error) {
    if (isAccessDenied(error)) {
      if (!signal.aborted) revoke(source.id);
      return null;
    }
    if (error instanceof ApiClientError && error.status === 404) return null;
    throw error;
  }
}

// A historical visit temporarily takes precedence over the regular member picker.
// Both readers lose their previous data together on selection, denial or failure.
export function useOriginalMember(threadId: string | undefined, active: boolean, restricted: ReadonlySet<string>, revoke: (id: string) => void) {
  const [visit, setVisit] = useState<Visit>();
  const restore = useRef<InspectionOrigin | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = visit && active && visit.source.parentId === threadId ? visit : undefined;
  if (visit && !current) setVisit(undefined);
  const blocked = !!current && restricted.has(current.source.id);
  const query = useQuery({
    queryKey: ["original-member", current?.key, blocked],
    queryFn: current && !blocked ? ({ signal }) => readVisit(current.source, signal, revoke) : skipToken,
    enabled: query => !!current && !blocked && query.state.data !== null,
    gcTime: 0, retry: false, refetchInterval: 3000,
  });
  useLayoutEffect(() => {
    const from = restore.current;
    restore.current = null;
    if (!from || !active) return;
    const trigger = originalMessage(from);
    const viewport = trigger?.closest<HTMLElement>("[data-reading-viewport]");
    if (trigger && viewport && from.offset !== undefined) {
      viewport.scrollTop += trigger.getBoundingClientRect().top - viewport.getBoundingClientRect().top - from.offset;
      trigger.focus({ preventScroll: true });
    } else trigger?.focus();
  }, [current, active]);
  return {
    open(source: Source, origin: InspectionOrigin) {
      setVisit({ source, origin, key: crypto.randomUUID() });
    },
    clear() { setVisit(undefined); },
    pin: current && {
      key: current.key, button,
      data: query.isError ? undefined : query.data,
      failed: query.isError, pending: !blocked && query.isPending, retry: query.refetch,
      back() {
        restore.current = current.origin;
        setVisit(undefined);
      },
    },
  };
}

export type OriginalMember = ReturnType<typeof useOriginalMember>;
export type MemberPin = NonNullable<OriginalMember["pin"]>;

export function OriginalRun({ pin }: { pin: MemberPin }) {
  const { t } = useTranslation("workbench");
  if (pin.pending) return <output>{t("inspectReading")}</output>;
  if (pin.failed) return <>
    <output>{t("inspectError")}</output>
    <Button variant="outline" onClick={() => void pin.retry()}>{t("inspectRetry")}</Button>
  </>;
  if (!pin.data) return <output>{t("inspectUnavailable")}</output>;
  const { id, run } = pin.data;
  return <>
    <h2 className="break-all text-section">{id}</h2>
    {run ? <RunDetails run={run} attempts={run.attempts} /> : <output>{t("inspectNoRun")}</output>}
  </>;
}
