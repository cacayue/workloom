import { type Dispatch, type SetStateAction, useLayoutEffect, useRef } from "react";
import { Collapsible } from "@base-ui/react/collapsible";
import type { RunDetailsPage } from "@workloom/contracts";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { memberTimeline, clock, elapsed, facts, type Fact, type Locate } from "./run-evidence";

type Props = { page: RunDetailsPage; locate: Locate | undefined };

export function ContextHistory({ page, locate }: Props) {
  const { t } = useTranslation("workbench");
  const inputs = facts(page, "input");
  const context = facts(page, "continuity").filter(f => f.marker_kind === "context_handoff" || f.marker_kind === "context_compaction");
  const changes = facts(page, "selection");
  const unknown = t("inspectUnknown");
  const status = (value: Fact[string] | undefined) => {
    switch (value) {
      case "delivered": return t("inspectDelivered");
      case "notSent": return t("inspectNotSent");
      case "rejected": return t("inspectRejected");
      case "withdrawn": return t("inspectWithdrawn");
      case "queued": return t("queued");
      default: return unknown;
    }
  };
  return <div className="space-y-4 text-body">
    {changes.length > 0 && <p className="text-amber">{t("inspectConfig")}</p>}
    {!context.length && <p className="text-secondary">{t(page.hasMore ? "inspectContinueReading" : "inspectNoContext")}</p>}
    {context.map(row => {
      const id = row.previous_run_id;
      const phase = row.phase;
      if (row.marker_kind === "context_compaction") return <p key={String(row.seq)} className="text-secondary">
        {t("inspectCompaction")} · {phase === "started" ? t("inspectStarted") : phase === "completed" ? t("completed") :
          phase === "failed" ? t("inspectFailedPhase") : phase === "cancelled" ? t("cancelled") : unknown}
        <code className="ml-2">#{row.seq}</code>
      </p>;
      return <div key={String(row.seq)} className="space-y-2">
        <h3 className="text-section">{t("inspectHandoff")} · {row.material_mode === "rebuild" ? t("inspectRebuild")
          : row.material_mode === "delta" ? t("inspectDelta") : row.material_mode === "continue" ? t("inspectContinue") : unknown}</h3>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-5 gap-y-2 text-ui [&_dt]:text-secondary">
          <dt>{t("inspectSession")}</dt>
          <dd>{row.session_reused === 1 ? t("inspectReuse") : row.session_reused === 0 ? t("inspectNew") : unknown}</dd>
          <dt>{t("inspectPrevious")}</dt>
          <dd className="flex flex-wrap items-center gap-1">
            {typeof id === "string" && locate ? <Button size="xs" onClick={event => locate({ kind: "run", id }, event.currentTarget)}>
              {t("inspectLink")} <ArrowUpRight aria-hidden="true" />
            </Button> : <code className="break-all">{id ?? unknown}</code>}
          </dd>
          <dt>{t("inspectCoverage")}</dt><dd className="break-all"><code>{row.covered_through_input_id ?? unknown}</code></dd>
          <dt>{t("inspectExtra")}</dt><dd><code>{row.non_contiguous_count ?? unknown}</code></dd>
          <dt>{t("inspectBreak")}</dt><dd><code>{row.compaction_seq ?? unknown}</code></dd>
          {row.attempt_id && <><dt>{t("inspectTry")}</dt><dd className="break-all"><code>{row.attempt_id}</code></dd></>}
        </dl>
      </div>;
    })}
    {inputs.length > 0 && <div className="space-y-2 border-t border-hairline pt-4">
      <h3 className="text-section">{t("inspectDelivery")}</h3>
      {inputs.map(input => <div key={String(input.id)} className="flex flex-wrap justify-between gap-2">
        <code className="break-all text-meta text-secondary">{input.id}</code>
        <span>{status(input.delivery)}</span>
      </div>)}
    </div>}
  </div>;
}

function MemberEvent({ fact, field }: { fact: Fact; field: "at" | "claimed_at" | "ended_at" }) {
  const { t } = useTranslation("workbench");
  const action = fact.kind === "read" || fact.kind === "consume";
  const time = (when: Fact[string] | undefined) => typeof when === "string" && <code className="text-secondary">{clock(when)}</code>;
  return <li className="space-y-1 break-words">
    {field === "at" && <p>{time(fact.at)} · {t(fact.kind === "read" ? "inspectRead" : fact.kind === "consume" ? "inspectConsume" :
      fact.kind === "question" ? "inspectAsked" : "inspectNotify")} <code className="break-all">{action ? fact.parent_run_id : fact.input_id}</code>
      {fact.bound_run_id && <span className="text-secondary"> · {t("inspectMemberRun")} <code className="break-all">{fact.bound_run_id}</code></span>}
    </p>}
    {field === "claimed_at" && <p>{time(fact.claimed_at)} · {t("inspectClaim")} <code>{fact.parent_run_id}</code>
      {fact.wake_run_id && <> · {t("inspectWake")} <code>{fact.wake_run_id}</code></>}</p>}
    {field === "ended_at" && <p>{time(fact.ended_at)} · {t(
      fact.reason === "cancelled" ? "inspectCancelled" : fact.reason === "invalidated" ? "inspectInvalidated" :
      fact.reason === "consumed" ? "inspectConsumed" : "inspectEnded")}
      {typeof fact.wait_ms === "number" && <code> · {elapsed(fact.wait_ms)}</code>}</p>}
  </li>;
}

// Retain only navigation state when leaving the result list. Reopened facts always come from the Host.
export type MemberReading = { expanded: ReadonlySet<string>; selected?: string };

export function MemberHistory({ page, locate, reading, setReading }: Props & {
  reading: MemberReading;
  setReading: Dispatch<SetStateAction<MemberReading>>;
}) {
  const previous = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    previous.current?.scrollIntoView({ block: "nearest" });
  }, [reading.selected]);
  const { t } = useTranslation("workbench");
  const links = facts(page, "delegation");
  const history = facts(page, "history");
  const dispositions = facts(page, "disposition");
  const runs = facts(page, "collaborationRun");
  const result = (value: Fact[string] | undefined) => t(value === "adopted" ? "delegationDispositionAdopted" :
    value === "rejected" ? "delegationDispositionRejected" :
    value === "pending_review" ? "delegationDispositionPending" : "inspectUndecided");
  if (!links.length) return <p className="text-body text-secondary">{t(page.hasMore ? "inspectContinueReading" : "inspectNoMembers")}</p>;
  return <div className="divide-y divide-hairline text-ui">
    {links.map(link => {
      const id = link.child_thread_id;
      const parentId = link.parent_thread_id;
      const delegationId = link.id;
      const events = history.filter(item => item.delegation_id === link.id);
      const notification = events.find(item => item.kind === "result" &&
        item.bound_run_id === link.bound_run_id && item.bound_attempt_id === link.bound_attempt_id);
      return <div key={String(link.id)} className="py-3 first:pt-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="min-w-0 break-words text-section">{typeof link.title === "string" && link.title || t("inspectMember")}</h3>
          {locate && typeof id === "string" && typeof parentId === "string" && typeof delegationId === "string" &&
            <Button size="xs" ref={reading.selected === delegationId ? previous : undefined} onClick={event => {
              setReading({ ...reading, selected: delegationId });
              locate({ kind: "member", id, parentId, delegationId,
                attemptId: typeof link.bound_attempt_id === "string" ? link.bound_attempt_id : null,
                runId: typeof link.bound_run_id === "string" ? link.bound_run_id : null }, event.currentTarget);
            }}>
            {t("inspectMember")} <ArrowUpRight aria-hidden="true" />
          </Button>}
        </div>
        <p className="break-words text-meta text-secondary">
          {t("inspectMemberRun")} <code>{link.bound_run_id ?? t("inspectUnknown")}</code>
          {notification && <> · {t("inspectRecipient")} <code>{link.parent_thread_id}</code></>}
          {notification?.wake_run_id && <> · {t("inspectWake")} <code>{notification.wake_run_id}</code></>}
        </p>
        <Collapsible.Root open={reading.expanded.has(String(delegationId))} onOpenChange={open => {
          const expanded = new Set(reading.expanded);
          if (open) expanded.add(String(delegationId));
          else expanded.delete(String(delegationId));
          setReading({ ...reading, expanded });
        }}>
          <Collapsible.Trigger className="group mt-1 flex min-h-8 w-full items-center gap-1 rounded-md text-left hover:bg-hover">
            <ChevronRight className="size-3.5 shrink-0 motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
            <span>{typeof link.read_count !== "number" ? t("inspectReadUnknown") :
              link.read_count === 0 ? t("inspectUnread") : t("inspectReads", { n: link.read_count })} · {" "}
              {typeof link.consume_count === "number" ? t("inspectConsumes", { n: link.consume_count }) : t("inspectConsumeUnknown")} · {" "}
              {result(link.disposition)}</span>
          </Collapsible.Trigger>
          <CollapsiblePanel className="ml-2 space-y-2 border-l border-hairline py-1 pl-3 text-meta">
            <ol className="space-y-2">
              {memberTimeline(events, dispositions.filter(item => item.delegation_id === link.id)).map(({ fact, field }) =>
                field === "created_at" ? <li key={String(fact.id)} className="break-words">
                  {typeof fact.created_at === "string" && <code>{clock(fact.created_at)}</code>} · {result(fact.disposition)}{" "}
                  <code>{fact.recorded_by_run_id ?? t("inspectUnknown")}</code>
                </li> : <MemberEvent key={field + ":" + fact.seq} fact={fact} field={field} />)}
            </ol>
          </CollapsiblePanel>
        </Collapsible.Root>
      </div>;
    })}
    {runs.length > 0 && <div className="space-y-2 pt-4">
      <h3 className="text-section">{t("inspectShared")}</h3>
      {runs.map(run => <p key={String(run.id)} className="flex flex-wrap justify-between gap-x-3 gap-y-1 font-mono-code text-meta tabular-nums">
        <span className="break-all">{run.id}</span>
        <span className="text-secondary">{typeof run.elapsed_ms === "number" ? elapsed(run.elapsed_ms) : t("inspectUnknown")} · {" "}
          {typeof run.total_tokens === "number" ? `${run.usage_status === "partial" ? "≥" : ""}${run.total_tokens} tokens` : t("inspectUnknown")}</span>
      </p>)}
    </div>}
  </div>;
}
