import { Button } from "@/components/ui/button";

const parts = [
  ["instructions", "指令与工具定义", "bg-secondary"],
  ["history", "历史对话", "bg-blue"],
  ["results", "工具结果", "bg-sage"],
  ["digest", "压缩摘要", "bg-amber"],
  ["prompt", "本轮输入", "bg-stale"],
] as const;

export type Composition = Record<typeof parts[number][0], number>;
const total = (data: Composition) => parts.reduce((sum, [key]) => sum + data[key], 0);
const number = (count: number) => count.toLocaleString("zh-CN");
const delta = (count: number) => (count > 0 ? "+" : "") + number(count);

function ContextBreakdown({ data, previous, round }: { round?: number; data: Composition; previous?: Composition | undefined }) {
  const size = total(data);
  return <section className="space-y-3" aria-label="上下文组成">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h3 className="font-medium">{round && "第 " + round + " 轮 · "}上下文组成</h3>
      <span className="text-meta text-secondary">约 {number(size)} Token</span>
    </div>
    <div className="flex h-3 overflow-hidden rounded-sm" aria-hidden="true">
      {parts.map(([key, , color]) => <span key={key} className={color} style={{ width: data[key] / Math.max(1, size) * 100 + "%" }} />)}
    </div>
    <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-meta tabular-nums">
      <span className="text-secondary">末次请求</span><span className="text-right text-secondary">占用</span>
      <span className="text-right text-secondary">{previous ? "较上轮" : "占比"}</span>
      {parts.map(([key, label, color]) => <div className="contents" key={key}>
        <span className="flex items-center gap-2"><span className={"size-2 rounded-sm " + color} />{label}</span>
        <span className="text-right">{number(data[key])}</span>
        <span className="text-right text-secondary">{previous ? delta(data[key] - previous[key]) : Math.round(100 * data[key] / Math.max(1, size)) + "%"}</span>
      </div>)}
    </div>

  </section>;
}

export function ContextEvolution({ samples, selected, choose, capacity }: {
  capacity?: number | undefined;
  samples: Composition[]; selected: number; choose: (index: number) => void;
}) {
  const peak = Math.max(1, ...samples.map(total));
  const latest = total(samples.at(-1)!);
  const percent = capacity && Math.round(latest / capacity * 100);
  return <section className="space-y-5">
    <div>
      <div className="flex justify-between text-meta text-secondary"><span>最新上下文 · 第 {samples.length} 轮</span><span>示例估算</span></div>
      <div className="mt-1 flex items-baseline justify-between">
        <span><strong className="text-page-title tabular-nums">{number(latest)}</strong>
          <span className="text-secondary">{capacity ? " / " + number(capacity) : ""} Token</span></span>
        {percent !== undefined && <span className="font-medium">{percent}%</span>}
      </div>
      {percent !== undefined && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-sage" style={{width: percent + "%"}} /></div>}
    </div>
    <div className="flex items-baseline justify-between">
      <h3 className="font-medium">上下文演进</h3><span className="text-meta text-secondary">各轮末次请求</span>
    </div>
    <div className="flex gap-1 overflow-auto">
      {samples.map((sample, index) => <Button key={index} data-bar={index} aria-current={index === selected}
        onClick={() => choose(index)} className="h-auto min-w-12 flex-1 flex-col gap-2 px-1 py-2 text-meta aria-current:bg-subtle aria-current:text-primary">
        {number(total(sample))}
        <span className="flex h-20 w-7 flex-col-reverse" aria-hidden="true">
          {parts.map(([key, , color]) => <span className={color} key={key} style={{ height: sample[key] * 100 / peak + "%" }} />)}
        </span>
        第 {index + 1} 轮
      </Button>)}
    </div>

    <ContextBreakdown round={selected + 1} data={samples[selected]!} previous={samples[selected - 1]} />
  </section>;
}

export function ContextChange({ data, previous }: { data: Composition; previous?: Composition | undefined }) {
  const change = previous ? total(data) - total(previous) : undefined;
  const changes = parts.map(([key, label]) => ({ label, value: data[key] - (previous?.[key] ?? 0) }))
    .filter(item => item.value !== 0).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return <details className="py-4">
    <summary className="cursor-pointer marker:text-secondary">
      <span className="inline-flex w-[94%] justify-between font-medium">
        <span>{previous ? "上下文变化" : "上下文组成"}</span>
        <span className="tabular-nums">{change === undefined ? number(total(data)) : delta(change)} Token</span>
      </span>
      <span className="mt-1 block text-meta text-secondary">示例估算 · {previous ? "主要变化：" : ""}{changes.length ? changes.slice(0, 2).map(item =>
        item.label + " " + (previous ? delta(item.value) : number(item.value))).join(" · ") : "与上一轮相同"}</span>
    </summary>
    <div className="pt-4"><ContextBreakdown data={data} previous={previous} /></div>
  </details>;
}
