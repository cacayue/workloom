import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select } from "@/components/ui/select";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/banner";
import { Kbd } from "@/components/ui/kbd";
import { Choices, ReviewFrame } from "./review-frame";
import { field, reviewLabel } from "./review-options";

const commands = [
  ["项目与待办","design-only-pm--goals-and-inbox"],["打开知识库","design-only-knowledge-base--domain"],
  ["搜索 Pull requests","design-only-pull-requests--list"],["画布分屏","design-only-canvas-split--prototype"],
  ["新建对话","features-conversation--empty"],["终端抽屉","design-only-thread-tools--bottom-terminal"],
];
function ReviewModal({ kind = "Usage", tab = "额度" }: { kind?: string; tab?: string }) {
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState(tab);
  const [query, search] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const palette = kind === "全局命令面板";
  const rows = commands.filter(([name]) => name!.toLowerCase().includes(query.toLowerCase()));
  function go(id: string) {
    const url = new URL("iframe.html", location.href); url.searchParams.set("id", id);
    url.searchParams.set("globals", "theme:" + document.documentElement.dataset.theme); location.assign(url.href);
  }
  useEffect(() => {
    if (!palette) return;
    function shortcut(e: KeyboardEvent) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(o => !o); } }
    window.addEventListener("keydown",shortcut); return () => window.removeEventListener("keydown",shortcut);
  }, [palette]);
  return <ReviewFrame title={kind}><div className="p-5"><Button variant="outline" onClick={() => setOpen(true)}>打开{kind}{palette && <Kbd>⌘K</Kbd>}</Button></div>
    <Dialog title={kind} description={reviewLabel} size="md" open={open} onOpenChange={setOpen} initialFocus={input}>
      {palette ? <><input ref={input} aria-label="搜索命令" placeholder="输入命令或目的地…" value={query} className={field + " w-full"} onChange={e => { search(e.target.value); setActive(0); }}
        onKeyDown={e => { if (!rows.length) return; if (e.key === "Enter") go(rows[active]![1]!);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive((active + rows.length + (e.key === "ArrowDown" ? 1 : -1)) % rows.length); } }} />
        <div>{rows.map(([label,id],i) => <Button className="w-full justify-between aria-current:bg-active" key={id} aria-current={i === active ? "true" : undefined} onClick={() => go(id!)}>{label}{i === active && <Kbd>↵</Kbd>}</Button>)}{!rows.length && <p>无匹配命令</p>}</div>
      </> : kind === "Usage" ? <><Choices label="用量维度" options={["费用","Tokens","额度"]} value={page} onChange={setPage} />
        {page === "额度" ? <><p className="flex items-center gap-2 font-semibold"><ProviderGlyph driver="codex" className="size-4" />Codex · 每周额度</p><div className="flex items-center gap-4"><strong className="font-mono-code text-3xl">58%</strong><progress aria-label="剩余额度" value={58} max={100} className="h-2 min-w-0 flex-1 accent-sage" /></div>
          <p className="text-xs text-secondary">剩余 · 4 天 1 小时后重置</p><Banner tone="amber">Pi 在本地运行；Claude 额度将在首次调用后同步。</Banner></>
          : <dl className="divide-y divide-hairline">{(page === "费用" ? [["本周估算费用","$4.82"],["66Cafe / fix/partial-refund","$3.64"],["通用会话与文档检索","$1.18"]] : [["Input Tokens","1.42M"],["Cached Read","980K"],["Output Tokens","186K"]]).map(([key,value]) =>
            <div key={key} className="flex items-center justify-between gap-3 py-3"><dt className="text-secondary">{key}</dt><dd className="font-mono-code text-lg">{value}</dd></div>)}</dl>}</>
        : <><Choices label="设置分区" value={page} options={["通用","外观","提供方","快捷键"]} onChange={setPage} />
          {page === "通用" ? <div className="space-y-4"><label htmlFor="review-notifications" className="flex items-center justify-between gap-3"><span className="shrink-0">线程通知</span><Select id="review-notifications" className={field} defaultValue="仅待决策/验收" options={["关闭", "仅待决策/验收", "全部事件"].map(value => ({ value, label: value }))} /></label>
            {["应用内通知","显示工作集"].map(item => <label className="block" key={item}><input type="checkbox" defaultChecked /> {item}</label>)}</div>
            : page === "提供方" ? <ul className="space-y-2"><li>Local Host · FTS5 Synced</li>{[["codex","Codex · 58% left"],["claude","Claude · ready"],["pi","Pi · idle"]].map(([driver,label]) => <li key={driver} className="flex items-center gap-2"><ProviderGlyph driver={driver} className="size-4" />{label}</li>)}</ul>
            : page === "外观" ? <p>Loom Obsidian / Loom Vellum · 在 Storybook 主题栏切换预览。</p>
            : <div className="space-y-2">{[["搜索命令","⌘K"],["切换侧栏","⌘B"],["切换终端","⌘J"]].map(([name,key]) => <p key={key}>{name}　<Kbd>{key}</Kbd></p>)}</div>}</>}
    </Dialog></ReviewFrame>;
}
export default { title: "Design-Only/Modals", component: ReviewModal, parameters: { layout: "fullscreen" } } satisfies Meta<typeof ReviewModal>;
type Story = StoryObj<typeof ReviewModal>;
export const UsageLimits: Story = {};
export const UsageCost: Story = { args: { tab: "费用" } };
export const UsageTokens: Story = { args: { tab: "Tokens" } };
export const CommandPalette: Story = { args: { kind: "全局命令面板" } };
export const Preferences: Story = { args: { kind: "工作台偏好", tab: "通用" } };
