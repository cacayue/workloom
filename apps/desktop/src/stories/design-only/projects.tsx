import { Select } from "@/components/ui/select";
import { useState } from "react";
import { CircleCheck, GitBranch, Send } from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Choices, ReviewFrame } from "./review-frame";
import { branches, field } from "./review-options";
import { goalsData } from "./project-data";

const status: Record<string, string> = { todo: "待派发", running: "运行中", review: "待验收", decision: "待决策", done: "完成" };
export function DecisionInbox({ project = "66Cafe", initialFilter = "全部", slot = "全部" }: { initialFilter?: string; slot?: string; project?: string }) {
  const [scope, setScope] = useState("全部项目");
  const [filter, setFilter] = useState(initialFilter);
  const [choice, setChoice] = useState("复合幂等键");
  const [decision, decide] = useState("");
  const [review, accept] = useState("");
  return <section className="space-y-4 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">待我处理</h2>
      <Select className={field} aria-label="收件范围" value={scope} onValueChange={value => setScope(value)} options={["全部项目", "当前项目"].map(value => ({ value, label: value }))} /></header>
    <Choices label="处理类型" options={["全部", "待决策", "待验收"]} value={filter} onChange={setFilter} />
    {(scope === "当前项目" && project !== "66Cafe") || (slot !== "全部" && !slot.startsWith("wt-1 ")) ? <p className="text-secondary">当前项目没有待处理事项</p> : <>
      {filter !== "待验收" && <Card surface="instrument"><CardHeader><Badge tone={decision ? "sage" : "amber"}>{decision ? "已决策" : "待决策"}</Badge>
        <CardTitle className="mt-2 flex items-center gap-2"><span className="size-2 rounded-full bg-[var(--accent-signal)]" />部分退款的幂等键</CardTitle></CardHeader><CardContent>
          <p className="font-mono-code text-xs text-secondary">66Cafe · wt-1 · fix/partial-refund · codex</p>
          {decision ? <p>已采用：{decision}</p> : <><p>单一订单键会拦住同一订单的第二笔部分退款。</p>
            <div className="grid grid-cols-2 gap-2">{[
              ["复合幂等键", "订单 + 退款项", "重试不重复冲正", "需迁移旧键"],
              ["独立请求号", "每笔退款单独编号", "支持多次部分退款", "调用方须保留请求号"],
            ].map(([name, scope, benefit, cost]) => <button key={name} aria-pressed={choice === name} onClick={() => setChoice(name!)} className="rounded-lg border border-hairline bg-canvas material-recessed p-2.5 text-left aria-pressed:border-[var(--accent-signal)]">
              <strong>{name}</strong><small className="mt-2 block text-secondary">{scope}</small><small className="block">{benefit}</small><small className="block text-secondary">{cost}</small></button>)}</div>
            <div className="flex flex-wrap items-center justify-between gap-2"><a className="text-xs underline" href="iframe.html?id=design-only-thread-tools--decision-and-evidence">进入对话 →</a><Button variant="ink" onClick={() => decide(choice)}>采用{choice}</Button></div></>}
        </CardContent></Card>}
      {filter !== "待决策" && <Card surface="instrument"><CardHeader><Badge tone="sage">{review || "待验收"}</Badge><CardTitle className="mt-2">财务台账冲正凭证</CardTitle></CardHeader><CardContent>
        <p className="font-mono-code text-xs text-secondary">66Cafe · wt-1 · fix/partial-refund · pi</p>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-hairline bg-subtle">{[["单测","14/14 通过"],["截图","2 张"],["Design Lint","未检查"],["CandidateRef","wt-1 @ uncommitted"]].map(([k,v]) => <div key={k} className="min-w-0 bg-canvas p-2"><dt className="text-xs text-secondary">{k}</dt><dd className="break-words font-mono-code text-xs">{v}</dd></div>)}</dl>
        <details><summary>查看 Diff · refund.md　+3 −1</summary><p className="mt-2 text-sage">+ 累计退款不超过实付总额。</p></details>
        {!review && <div className="flex gap-2"><Button variant="ink" onClick={() => accept("已验收")}>验收通过</Button><Button variant="danger" onClick={() => accept("已回滚文档")}>回滚文档</Button></div>}
      </CardContent></Card>}
    </>}
  </section>;
}

export function Projects({ dispatchOpen = false, initialFilter = "全部" }: { initialFilter?: string; dispatchOpen?: boolean }) {
  const [project, setProject] = useState("66Cafe");
  const [slot, setSlot] = useState("全部");
  const [dispatch, setDispatch] = useState(dispatchOpen ? "t-4" : "");
  const [mode, setMode] = useState("复用 Worktree");
  const [sent, setSent] = useState<string[]>([]);
  const [goals, setGoals] = useState(goalsData);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  return <ReviewFrame title="项目与待办" tools={<Select className={field} aria-label="当前项目" value={project} onValueChange={value => { setProject(value); setSlot("全部"); setDispatch(""); }} options={Object.keys(branches).map(value => ({ value, label: value }))} />}>
    <div className="grid min-h-[calc(100dvh-48px)] lg:h-[calc(100dvh-48px)] lg:grid-cols-[minmax(0,1fr)_400px] lg:[&>*]:overflow-y-auto">
      <section className="min-w-0 px-4 py-5 sm:px-7"><header className="mb-4 flex items-center justify-between"><h2 className="text-display tracking-tight">目标清单</h2>
        <Button variant="outline" onClick={() => setAdding(!adding)}>添加目标</Button></header>
        {adding && <form className="mb-4 flex gap-2" onSubmit={e => { e.preventDefault(); if (title.trim()) { setGoals([...goals, { id: crypto.randomUUID(), project, title, expanded: true, domain: "Local MD", items: [] }]); setAdding(false); setTitle(""); } }}>
          <input className={field} aria-label="大目标" value={title} onChange={e => setTitle(e.target.value)} required /><Button type="submit">保存</Button></form>}
        <div className="mb-6 flex flex-wrap items-center gap-2"><GitBranch className="size-4 text-muted" /><Choices label="活跃 Worktree 槽位" value={slot} options={["全部", ...branches[project]!]} onChange={setSlot} /></div>
        {goals.filter(g => g.project === project).map(goal => {
          const items = goal.items.filter(i => slot === "全部" || slot.split(" ")[0] === i.worktreeId);
          if (slot !== "全部" && !items.length) return null;
          return <details key={goal.id} open={goal.expanded} className="border-t border-hairline py-3">
            <summary className="cursor-pointer font-semibold">{goal.title} <span className="ml-2 font-mono-code text-xs font-normal text-secondary">{goal.domain}</span></summary>
            <ul className="mt-2 ml-2 border-l border-hairline pl-3">{items.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
              <CircleCheck className="size-3.5 text-muted" /><span className="min-w-0 flex-1">{item.title}<small className="block text-secondary">{item.source}</small></span>
              <Badge tone={item.status === "decision" ? "amber" : "neutral"}>{sent.includes(item.id) ? "已派发" : status[item.status]}</Badge>
              {item.status === "todo" && !sent.includes(item.id) && <Popover.Root open={dispatch === item.id} onOpenChange={open => setDispatch(open ? item.id : "")}>
                <Popover.Trigger render={<Button variant="outline" size="sm" />}><Send />派发</Popover.Trigger>
                <Popover.Portal><Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-10"><Popover.Popup className="w-[min(320px,94vw)] space-y-3 rounded-lg border border-strong bg-surface p-4">
                  <Popover.Title className="font-semibold">派发 Agent</Popover.Title><p>{item.title}</p>
                  <Choices value={mode} options={["复用 Worktree", "新建分支"]} onChange={setMode} label="派发目标" />
                  {mode === "新建分支" ? <input aria-label="分支名" className={field} defaultValue="feat/refund-export" /> : <Select aria-label="可写工作树" className={field} key={project} defaultValue={branches[project]!.find(branch => branch !== "main")} options={branches[project]!.filter(b => b !== "main").map(value => ({ value, label: value }))} />}
                  <div><Button variant="ink" onClick={() => { setSent([...sent, item.id]); setDispatch(""); }}>确认派发</Button></div>
                </Popover.Popup></Popover.Positioner></Popover.Portal></Popover.Root>}
            </li>)}</ul></details>;
        })}
      </section><aside className="min-w-0 border-t border-hairline bg-subtle lg:border-t-0 lg:border-l"><DecisionInbox initialFilter={initialFilter} slot={slot} project={project} /></aside>
    </div></ReviewFrame>;
}
