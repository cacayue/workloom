import { Collapsible } from "@base-ui/react/collapsible";
import type { RunDetailsPage } from "@workloom/contracts";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { clock, elapsed, stageName, type Observation } from "./run-evidence";

const primary = new Set(["admission", "preflight", "session_resume", "session_open", "session_reuse", "context",
  "dispatch", "dispatch_failed", "tool", "approval", "member_wait", "user_input", "settlement", "compaction"]);
const wait = new Set(["approval", "user_input", "member_wait"]);
const tracks = "grid grid-cols-[6.25rem_minmax(0,1fr)_5.25rem] items-center gap-2 @min-[28rem]:grid-cols-[9rem_minmax(0,1fr)_6rem]";

function Rail({ item, min, max }: { item: Observation; min: number; max: number }) {
  const { t } = useTranslation("workbench");
  const { point, durationMs, evidence, gap } = item;
  const start = point.monotonicMs - (durationMs ?? 0);
  const left = max === min ? 0 : (start - min) / (max - min) * 100;
  const width = max === min ? 0 : (durationMs ?? 0) / (max - min) * 100;
  const label = evidence === "backfill" ? t("inspectBackfill") : gap === "missing_start" ? t("inspectMissingStart")
    : gap === "missing_end" ? t("inspectMissingEnd") : gap ? t("inspectGap")
    : durationMs === undefined ? t("inspectObservedOnly") : elapsed(durationMs);
  const measured = !gap && evidence === "measured";
  return <Collapsible.Root>
    <Collapsible.Trigger className={cn(tracks, "group min-h-8 w-full rounded-md text-left text-meta hover:bg-hover")}>
      <span className="flex items-center gap-1">
        <ChevronRight className="size-3.5 shrink-0 text-muted motion-chevron group-data-[panel-open]:rotate-90" aria-hidden="true" />
        {stageName(point.stage, t)}
      </span>
      <span aria-hidden="true" className="relative flex h-8 items-center border-x border-hairline">
        <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-hairline" />
        <span style={{ left: `min(${left}%, calc(100% - 4px))`, width: width + "%" }}
          className={cn("absolute min-w-1 rounded-sm", !measured ? "h-3 border border-dashed border-amber"
            : durationMs === undefined ? "h-3 bg-secondary"
            : wait.has(point.stage) ? "h-2 bg-amber" : point.stage === "tool" ? "h-2 bg-blue" : "h-2 bg-sage")} />
      </span>
      <span className={cn("text-right", measured ? "text-secondary" : "text-amber", durationMs !== undefined && "font-mono-code tabular-nums")}>
        {label}
      </span>
    </Collapsible.Trigger>
    <CollapsiblePanel className="rounded-md bg-subtle px-3 py-2 text-meta text-secondary">
      <p>{t(point.source === "provider" ? "inspectProvider" : "inspectRuntime")} · {label}
        {point.edge !== "point" && ` · ${t(point.edge === "end" ? "inspectEnd" : "inspectStart")}`}</p>
      <p>{t("inspectObserved")} <code>{clock(point.receivedAtMs)}</code>
        {point.sourceAtMs !== undefined && <> · {t("inspectTime")} <code>{clock(point.sourceAtMs)}</code></>}</p>
      <p className="break-all">{t("inspectEvent")} <code>{point.eventId}</code></p>
      {point.attemptId && <p className="break-all">{t("inspectTry")} <code>{point.attemptId}</code></p>}
    </CollapsiblePanel>
  </Collapsible.Root>;
}

// Horizontal positions use one clock generation. Only Host-projected durations form bars.
function ClockTracks({ events, index }: { events: Observation[]; index: number }) {
  const { t } = useTranslation("workbench");
  const rows = events.filter(e => primary.has(e.point.stage) && (e.point.edge !== "start" ||
    (e.gap && !events.some(other => other.point.spanId === e.point.spanId && other.point.edge === "end"))));
  if (!rows.length) return null;
  rows.sort((a, b) => (a.point.monotonicMs - (a.durationMs ?? 0)) - (b.point.monotonicMs - (b.durationMs ?? 0)));
  const min = Math.min(...events.map(e => e.point.monotonicMs - (e.durationMs ?? 0)));
  const max = Math.max(...events.map(e => e.point.monotonicMs));
  return <div>
    <div className={cn(tracks, "text-meta text-secondary")}>
      <span>{index ? t("inspectClock", { number: index }) : t("inspectHost")}</span>
      <span className="flex justify-between font-mono-code tabular-nums">
        <span>0</span><span>{elapsed(max - min)}</span>
      </span>
      <span className="text-right">{t("inspectMeasure")}</span>
    </div>
    {rows.map(item => <Rail key={item.key} item={item} min={min} max={max} />)}
  </div>;
}

export function RunTimeline({ page, observations }: { page: RunDetailsPage; observations: Observation[] }) {
  const { t } = useTranslation("workbench");
  const clocks = new Map<string, Observation[]>();
  for (const event of observations) {
    const { source, generation } = event.point;
    if (source !== "runtime" && source !== "provider") continue;
    if (!clocks.has(generation)) clocks.set(generation, []);
    clocks.get(generation)!.push(event);
  }
  const waits = page.timings.filter(row => row.stage === "combined_wait");
  const tools = page.timings.filter(row => row.stage === "tool");
  const missing = t(page.hasMore ? "inspectNotLoaded" : "inspectNotMeasured");
  const visible = page.clickToVisible;
  return <div className="@container space-y-4">
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-hairline pb-3 text-meta text-secondary">
      <div><dt>{t("inspectWait")}</dt>
        <dd className="mt-1 text-heading text-primary">
          {waits.length ? waits.map(row => <p key={JSON.stringify([row.generation, row.runId, row.attemptId])}>
            <span className="font-mono-code tabular-nums">{elapsed(row.wallMs)}</span>
            {waits.length > 1 && <code className="block break-all text-meta">{row.attemptId ?? row.generation}</code>}
          </p>) : missing}
        </dd>
        {waits.length > 0 && <dd className="mt-1">{t("inspectUnion")}</dd>}
      </div>
      <div><dt>{t("inspectFirstVisible")}</dt>
        <dd className="mt-1 text-heading text-primary">
          {visible.length ? visible.map(row => <p key={row.requestId}>
            {row.durationMs !== undefined ? <span className="font-mono-code tabular-nums">{elapsed(row.durationMs)}</span> : t("inspectNotMeasured")}
            {visible.length > 1 && <code className="block break-all text-meta">{row.requestId}</code>}
          </p>) : missing}
        </dd>
        {visible.length > 0 && <dd className="mt-1">{t("inspectDesktop")}</dd>}
      </div>
      {tools.map(row => <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1"
        key={JSON.stringify([row.generation, row.runId, row.attemptId])}>
        <dt>{t("inspectTool")}{tools.length > 1 && <code className="break-all"> {row.attemptId ?? row.generation}</code>}</dt>
        <dd>{t("inspectWall")} <code className="text-primary">{elapsed(row.wallMs)}</code></dd>
        <dd>{t("inspectWork")} <code className="text-primary">{row.workMs === undefined ? t("inspectUnknown") : elapsed(row.workMs)}</code></dd>
      </div>)}
    </dl>
    {observations.some(e => primary.has(e.point.stage) && e.point.source !== "desktop")
      ? [...clocks].map(([generation, events], i) => <ClockTracks key={generation} events={events} index={clocks.size > 1 ? i + 1 : 0} />)
      : <p className="text-body text-secondary">{t(page.hasMore ? "inspectContinueReading" : "inspectNoTiming")}</p>}
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-hairline pt-4 text-meta text-secondary @min-[28rem]:grid-cols-4">
      {["activity", "first_token", "first_text", "visible"].map(stage => {
        const matches = observations.filter(e => e.point.stage === stage);
        return <div key={stage}>
          <dt>{stageName(stage, t)}</dt>
          <dd className="mt-1 text-primary">
            {matches.length ? matches.map(({ key, point }) => <p key={key}>
              <span className="font-mono-code tabular-nums">{clock(point.sourceAtMs ?? point.receivedAtMs)}</span>
              <span className="block text-secondary">{t(point.sourceAtMs === undefined ? "inspectHost" :
                point.source === "desktop" ? "inspectDesktop" : "inspectProvider")}</span>
            </p>) : stage === "first_token" && page.firstToken.some(token => token.evidence === "measured") ?
              t("inspectMeasured") : stage === "first_token" && !page.hasMore ? t("inspectUnknown") : missing}
          </dd>
        </div>;
      })}
    </dl>
  </div>;
}
