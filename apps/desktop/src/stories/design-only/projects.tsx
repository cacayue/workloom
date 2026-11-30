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
export function DecisionInbox({ project = "66Cafe" }: { project?: string }) {
  const [scope, setScope] = useState("全部项目");
  const [filter, setFilter] = useState("全部");
  const [choice, setChoice] = useState("复合幂等键");
  const [decision, decide] = useState("");
  const [review, accept] = useState("");
  return <section className="space-y-4 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">待我处理</h2>
      <select className={field} aria-label="收件范围" value={scope} onChange={e => setScope(e.target.value)}><option>全部项目</option><option>当前项目</option></select></header>
    <Choices label="处理类型" options={["全部", "待决策", "待验收"]} value={filter} onChange={setFilter} />
    {scope === "当前项目" && project !== "66Cafe" ? <p className="text-secondary">当前项目没有待处理事项</p> : <>
      {filter !== "待验收" && <Card><CardHeader><Badge tone={decision ? "sage" : "amber"}>{decision ? "已决策" : "待决策"}</Badge>
        <CardTitle className="mt-2">部分退款的幂等键</CardTitle></CardHeader><CardContent>
          <p className="font-mono-code text-xs text-secondary">66Cafe · wt-1 · fix/partial-refund · codex</p>
          {decision ? <p>已采用：{decision}</p> : <><p>单一订单键会拦住同一订单的第二笔部分退款。</p>
            <Choices label="幂等策略" value={choice} options={["复合幂等键", "独立请求号"]} onChange={setChoice} />
            <div><Button variant="ink" onClick={() => decide(choice)}>采用{choice}</Button></div></>}
        </CardContent></Card>}
      {filter !== "待决策" && <Card><CardHeader><Badge tone="sage">{review || "待验收"}</Badge><CardTitle className="mt-2">财务台账冲正凭证</CardTitle></CardHeader><CardContent>
        <p className="font-mono-code text-xs text-secondary">66Cafe · wt-1 · fix/partial-refund · pi</p>
        <p>工具已检查：14/14 单测 · 2 张截图</p>
        <details><summary>refund.md　+3 −1</summary><p className="mt-2 text-sage">+ 累计退款不超过实付总额。</p></details>
        {!review && <div className="flex gap-2"><Button variant="ink" onClick={() => accept("已验收")}>验收通过</Button><Button onClick={() => accept("已回滚文档")}>回滚文档</Button></div>}
      </CardContent></Card>}
    </>}
  </section>;
}

export function Projects({ dispatchOpen = false }: { dispatchOpen?: boolean }) {
  const [project, setProject] = useState("66Cafe");
  const [slot, setSlot] = useState("全部");
  const [dispatch, setDispatch] = useState(dispatchOpen ? "t-4" : "");
  const [mode, setMode] = useState("复用 Worktree");
  const [sent, setSent] = useState<string[]>([]);
  const [goals, setGoals] = useState(goalsData);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  return <ReviewFrame title="项目与待办" tools={<select className={field} aria-label="当前项目" value={project} onChange={e => { setProject(e.target.value); setSlot("全部"); setDispatch(""); }}>
    {Object.keys(branches).map(p => <option key={p}>{p}</option>)}</select>}>
    <div className="grid min-h-[calc(100dvh-48px)] lg:grid-cols-[minmax(0,1fr)_400px]">
      <section className="min-w-0 px-4 py-5 sm:px-7"><header className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">目标清单</h2>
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
                  {mode === "新建分支" ? <input aria-label="分支名" className={field} defaultValue="feat/refund-export" /> : <select aria-label="可写工作树" className={field}>{branches[project]!.filter(b => b !== "main").map(b => <option key={b}>{b}</option>)}</select>}
                  <div><Button variant="ink" onClick={() => { setSent([...sent, item.id]); setDispatch(""); }}>确认派发</Button></div>
                </Popover.Popup></Popover.Positioner></Popover.Portal></Popover.Root>}
            </li>)}</ul></details>;
        })}
      </section><aside className="min-w-0 border-t border-hairline bg-subtle lg:border-t-0 lg:border-l"><DecisionInbox project={project} /></aside>
    </div></ReviewFrame>;
}
