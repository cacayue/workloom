import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { sampleTime } from "./run-insight-model";
import type { HistoryPoint } from "./session-insight-series";

const plotWidth = 300;
const plotHeight = 126;
const top = 21;
const bottom = 120;

function occupied({ sample }: HistoryPoint) {
  return sample.kind === "window" ? sample.used : null;
}

function axisCeiling(value: number) {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(10, value)));
  return ([1, 2, 5, 10].find(step => step * magnitude >= value) ?? 10) * magnitude;
}

export function SessionInsightTrend({ points, segments, lost, renderSelection }: {
  points: readonly HistoryPoint[]; segments: readonly HistoryPoint[][]; lost: boolean;
  renderSelection?: (selection: ReactNode, label: string) => ReactNode;
}) {
  const { t, i18n } = useTranslation("workbench");
  const title = useId();
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const items = [...points].sort((a, b) => a.time - b.time || a.seq - b.seq);
  const selectedIndex = items.findIndex(point => point.seq === selectedSeq);
  const index = selectedIndex < 0 ? items.length - 1 : selectedIndex;
  const current = items[index];
  if (!current) return null;
  const selected = selectedIndex >= 0 ? current : null;
  const first = items[0]!;
  const last = items.at(-1)!;
  const range = last.time - first.time;
  const hasValues = items.some(point => occupied(point) !== null);
  const hasCompaction = items.some(({ sample }) => sample.kind === "compaction");
  const hasModelChange = items.some(point => point.modelChanged);
  const max = axisCeiling(Math.max(...items.map(point => occupied(point) ?? 0)));
  const x = (point: HistoryPoint) => range ? 6 + (plotWidth - 12) * (point.time - first.time) / range : plotWidth / 2;
  const y = (value: number) => bottom - (bottom - top) * value / max;
  const hitY = (point: HistoryPoint) => {
    if (point.sample.kind === "compaction") return 7;
    if (point.modelChanged) return 16;
    const used = occupied(point);
    return used === null ? bottom : y(used);
  };
  const locale = i18n.resolvedLanguage;
  const number = new Intl.NumberFormat(locale);
  const axisNumber = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" });
  const sameDay = date.format(first.time) === date.format(last.time);
  const clock = new Intl.DateTimeFormat(locale, {
    ...(!sameDay && { month: "numeric", day: "numeric" }),
    hour: "2-digit", minute: "2-digit", ...(range < 120_000 && { second: "2-digit" }),
  });
  const eventText = (point: HistoryPoint) => point.sample.kind === "compaction"
    ? t(point.sample.phase === "completed" ? "reviewSessionCompacted" : "reviewSessionCompactionStarted")
    : [point.boundary && t(point.boundary),
      point.modelChanged && point.boundary !== "reviewSessionModelChanged" && t("reviewSessionModelChanged")].filter(Boolean).join(" ");
  const readingText = ({ sample }: HistoryPoint) => {
    if (sample.kind !== "window") return null;
    if (sample.used === null) return sample.capacity === null ? t("reviewWindowUnknown") :
      t("reviewWindowCapacityOnly", { capacity: number.format(sample.capacity) });
    const tokens = number.format(sample.used) + (sample.capacity === null ? "" : " / " + number.format(sample.capacity)) + " Token";
    return sample.precision === "estimated" ? tokens + " · " + t("reviewWindowEstimate") : tokens;
  };
  const time = sampleTime(current.sample.at, locale);
  const reading = readingText(current);
  const event = eventText(current);
  const summary = [reading, event, current.modelChanged && current.sample.model].filter(Boolean).join(" · ");
  const label = [time, summary].filter(Boolean).join(" · ");

  function selectAt(event: PointerEvent<HTMLInputElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - bounds.left) / bounds.width * plotWidth;
    const py = (event.clientY - bounds.top) / bounds.height * plotHeight;
    // Time is the primary target; the vertical lane breaks ties for dense or simultaneous events.
    const distance = (point: HistoryPoint) => Math.abs(x(point) - px) + Math.abs(hitY(point) - py) * 0.18;
    const nearest = items.reduce((best, point) => distance(point) < distance(best) ? point : best, first);
    setSelectedSeq(nearest.seq);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && selected) {
      event.preventDefault();
      setSelectedSeq(null);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setSelectedSeq(items[index]!.seq);
    }
  }

  return <section className="space-y-2" aria-labelledby={title}>
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 id={title} className="font-medium">{t("reviewSessionTrend")}
        {hasValues && <span className="ml-2 text-meta text-secondary">Token</span>}
      </h3>
      {(hasCompaction || hasModelChange) && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-secondary">
        {hasCompaction && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rotate-45 bg-amber" />{t("reviewSessionCompactionMarker")}</span>}
        {hasModelChange && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 border border-blue" />{t("reviewSessionModelMarker")}</span>}
      </div>}
    </div>
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)]">
      <div aria-hidden="true" className="relative h-[126px] text-meta tabular-nums text-secondary">
        {hasValues && [max, max / 2, 0].map(tick => <span key={tick} style={{ top: y(tick) }}
          className="absolute right-2 -translate-y-1/2">{axisNumber.format(tick)}</span>)}
      </div>
      <div className="relative h-[126px] rounded-sm has-[:focus-visible]:[outline:1.5px_solid_var(--text-secondary)] has-[:focus-visible]:outline-offset-2">
        <svg aria-hidden="true" viewBox={`0 0 ${plotWidth} ${plotHeight}`} preserveAspectRatio="none" className="block size-full overflow-visible">
          {hasValues && [max, max / 2, 0].map(tick => <line key={tick} x1="0" x2={plotWidth} y1={y(tick)} y2={y(tick)}
            className="stroke-strong" vectorEffect="non-scaling-stroke" />)}
          {segments.filter(segment => segment.length > 1).map(segment => <polyline key={segment[0]!.seq}
            points={segment.map(point => `${x(point)},${y(occupied(point)!)}`).join(" ")}
            className="fill-none stroke-sage" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
          {selected && <line x1={x(selected)} x2={x(selected)} y1="0" y2={bottom}
            className="stroke-secondary" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
          {items.map(point => {
            const px = x(point);
            const used = occupied(point);
            const active = selected?.seq === point.seq;
            return <g key={point.seq} data-history-point={point.seq}>
              {point.sample.kind === "compaction" && <>
                <line x1={px} x2={px} y1="12" y2={bottom} className="stroke-amber" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
                <path d={`M ${px} 1 l 6 6 -6 6 -6 -6 Z`} className={active ? "fill-amber stroke-primary" : "fill-amber"} />
              </>}
              {point.modelChanged && <>
                <line x1={px} x2={px} y1="20" y2={bottom} className="stroke-blue" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                <rect x={px - 4} y="12" width="8" height="8" className={active ? "fill-blue stroke-primary" : "fill-surface stroke-blue"}
                  strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              </>}
              {used !== null && <circle cx={px} cy={y(used)} r={active ? 5 : 3} className={active ? "fill-surface stroke-sage" : "fill-sage"}
                strokeWidth="2" vectorEffect="non-scaling-stroke" />}
            </g>;
          })}
        </svg>
        <input type="range" aria-label={t("reviewSessionPick")} aria-valuetext={label} data-session-plot=""
          min={1} max={items.length} value={index + 1} onChange={event => setSelectedSeq(items[event.currentTarget.valueAsNumber - 1]!.seq)}
          onKeyDown={handleKey}
          onPointerDown={event => { event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); }}
          onPointerUp={selectAt}
          className="absolute inset-0 m-0 size-full cursor-crosshair touch-pan-y opacity-0" />
      </div>
      <div aria-hidden="true" className="col-start-2 grid grid-cols-[1fr_auto_1fr] gap-x-1 pt-1.5 text-meta tabular-nums text-secondary">
        {range > 0 ? <>
          <time dateTime={first.sample.at}>{clock.format(first.time)}</time>
          <span>{sameDay && range >= 240_000 && clock.format(first.time + range / 2)}</span>
          <time dateTime={last.sample.at} className="text-right">{clock.format(last.time)}</time>
        </> : <time dateTime={first.sample.at} className="col-start-2">{clock.format(first.time)}</time>}
      </div>
    </div>
    {lost && <p className="text-meta text-secondary">{t("reviewSessionUnlocatedLoss")}</p>}
    {renderSelection ? renderSelection(
      <span data-session-selection="" className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
        <time className="text-meta text-secondary" dateTime={current.sample.at}>{time}</time>
        <span className="text-ui text-primary [overflow-wrap:anywhere]">{summary}</span>
      </span>, label,
    ) : selected && <div data-session-selection="" className="space-y-1 rounded-md bg-subtle px-3 py-2 [overflow-wrap:anywhere]">
      <time dateTime={selected.sample.at} className="block text-meta tabular-nums text-secondary">{time}</time>
      {reading && <p className="font-medium tabular-nums">{reading}</p>}
      {event && <p className={selected.sample.kind === "compaction" ? "font-medium" : "text-meta text-secondary"}>{event}</p>}
      {selected.modelChanged && <p className="text-meta text-secondary">{selected.sample.model}</p>}
    </div>}
  </section>;
}
