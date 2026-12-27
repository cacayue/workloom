import type { Meta, StoryObj } from "@storybook/react-vite";
import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThreadLifecycleAction } from "@/features/thread/thread-lifecycle-action";
import { WorkbenchTopBar } from "./workbench-top-bar";
import "./paper-scale.css";

const normal = { project: "门店结算", title: "四月对账与交易明细" };
const long = {
  project: "华东门店运营中心 · North A07",
  title: "四月对账与交易明细 · North A07 — 复核 12,438.50 元与 refund_total，找出 2026-04-30 的跨月冲销单",
};
const noop = () => {};

function Preview({ next, example, settled, blocked, onChange, sample }: {
  next: boolean;
  example: string;
  settled: boolean;
  blocked: boolean;
  onChange: () => void;
  sample: typeof normal;
}) {
  const { t } = useTranslation("workbench");
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const mount = useCallback((slot: HTMLDivElement | null) => {
    // Each copy owns its action slot. Shell navigation is outside this preview.
    for (const button of slot?.parentElement?.querySelectorAll("button") ?? []) {
      if (!slot?.contains(button)) {
        button.inert = true;
        button.removeAttribute("id");
      }
    }
    setTarget(slot);
  }, []);
  const action = t(settled ? "unsettle" : "settle");
  const reason = blocked ? t("settleBlocked") : undefined;
  return <div className="min-h-[54px]">
    <WorkbenchTopBar threadTitle threadKey="bilingual-preview" title={sample.title}
      projectId="april-settlement" projectName={sample.project} sidebarOpen={false} onLifecycleTarget={mount}
      toggleSidebar={noop} toggleSurface={noop} onFocusTarget={node => {
        if (node) node.ariaLabel = `${next ? "V1" : "优化前"} · ${example} · ${sample.project} / ${sample.title}`;
      }} />
    {target && createPortal(next
      ? <ThreadLifecycleAction title={sample.title} settled={settled} disabled={false} blocked={blocked} onChange={onChange} />
      : <Button size="xs" disabled={blocked} title={reason} aria-description={reason}
        aria-label={t("namedAction", { action, title: sample.title })} onClick={onChange}>{action}</Button>, target)}
  </div>;
}

function Comparison() {
  const [width, setWidth] = useState(360);
  const [stress, setStress] = useState(false);
  const [settled, setSettled] = useState([false, true, false]);
  return <TooltipProvider>
    <main className="paper-scale min-h-screen bg-canvas px-3 py-7 text-primary">
      <div className="mx-auto mb-8 flex max-w-[1080px] flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading">会话标题与收尾操作</h1>
        <div className="flex flex-wrap gap-1">
          {[320, 360, 400, 560].map(size => <Button key={size} size="sm" aria-pressed={width === size}
            variant={width === size ? "secondary" : "ghost"} onClick={() => setWidth(size)}>{size}px</Button>)}
          <Button size="sm" variant={stress ? "secondary" : "ghost"} aria-pressed={stress}
            onClick={() => setStress(!stress)}>长标题</Button>
          <Button size="sm" onClick={() => setSettled([false, true, false])}>复原</Button>
        </div>
      </div>
      <div className="mx-auto flex flex-wrap justify-center gap-8">
        {[false, true].map(next => <section key={String(next)} aria-label={next ? "候选版" : "原版"}
          className="min-w-0 max-w-full" style={{ width: width - 44 }}>
          <h2 className="mb-6 text-page-title font-semibold">{next ? "V1" : "优化前"}</h2>
          {settled.map((value, index) => <div key={index} className="mb-6">
            <p className="mb-2 text-meta text-secondary">{index === 2 ? "运行中" : value ? "已收尾" : "未收尾"}</p>
            <Preview next={next} example={index === 0 ? "收尾示例" : index === 1 ? "恢复示例" : "运行中"}
              sample={stress ? long : normal} settled={value} blocked={index === 2}
              onChange={() => setSettled(rows => rows.map((state, i) => i === index ? !state : state))} />
          </div>)}
        </section>)}
      </div>
    </main>
  </TooltipProvider>;
}

export default {
  title: "Design-Only/Bilingual Thread Header",
  component: Comparison,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Comparison>;

export const BeforeAfter: StoryObj<typeof Comparison> = {};
