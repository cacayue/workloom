import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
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
  const detail = await readMember(source, signal);
  return detail === "denied" ? null : detail;
}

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

export function matchOriginalMember(source: Source, { member, readable, runs }: Awaited<ReturnType<typeof threads.memberDetail>>) {
  const task = member.tasks.find(item => item.delegationId === source.delegationId);
  if (!readable || member.parentThreadId !== source.parentId || member.childThreadId !== source.id ||
      !task || task.boundRunId !== source.runId || task.boundAttemptId !== source.attemptId) return null;
  const settlement = runs.find(item => item.runId === source.runId);
  if (source.runId && !settlement) return null;
  if (task.executionRunId && (!source.attemptId || !task.followUpInputId || settlement?.inputId !== task.followUpInputId ||
      !member.tasks.some(owner => owner.boundRunId === task.executionRunId && owner.boundAttemptId === source.attemptId &&
        owner.delegationId !== task.delegationId && owner.resultReady))) return null;
  const run = task.executionRunId ? runs.find(item => item.runId === task.executionRunId) : settlement;
  if (source.attemptId && !run?.attempts.some(item => item.id === source.attemptId)) return null;
  return { kind: "member" as const, id: member.childThreadId, name: task.title || task.role || task.handle, task, run };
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

// A historical visit temporarily takes precedence over the regular member picker.
// Both readers lose their previous data together on selection, denial or failure.
export function useOriginalMember(threadId: string | undefined, active: boolean, restricted: ReadonlySet<string>, revoke: (id: string) => void) {
  const [visit, setVisit] = useState<Visit>();
  const restore = useRef<InspectionOrigin | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = visit && active && visit.source.parentId === threadId ? visit : undefined;
  const blocked = !!current && restricted.has(current.source.id);
  if (visit && (!current || blocked)) setVisit(undefined);
  const query = useQuery({
    queryKey: ["original-member", current?.key, blocked],
    queryFn: current && !blocked ? ({ signal }) => readVisit(current.source, signal) : skipToken,
    enabled: query => !!current && !blocked && query.state.data !== null && query.state.data !== "denied",
    gcTime: 0, retry: false, refetchInterval: 3000,
  });
  useLayoutEffect(() => {
    if (current && query.data === "denied") revoke(current.source.id);
  }, [current, query.data, revoke]);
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
      data: query.isError || query.data === "denied" ? undefined : query.data,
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
