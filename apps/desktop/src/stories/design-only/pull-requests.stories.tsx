import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { GitPullRequest } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { prsData } from "./project-data";
import { Choices, ReviewFrame } from "./review-frame";
import { field } from "./review-options";

function PullRequests({ selected = 0 }: { selected?: number }) {
  const [id, setId] = useState(selected);
  const [query, search] = useState("");
  const [filter, setFilter] = useState("全部");
  const [sort, setSort] = useState(false);
  const rows = prsData.filter(p => (p.title + p.repo + p.id).toLowerCase().includes(query.toLowerCase()) && (filter === "全部" || p.checks === (filter === "检查通过" ? "pass" : "warn")));
  if (sort) rows.sort((a,b) => a.id-b.id);
  return <ReviewFrame title="Pull requests"><div className="mx-auto max-w-5xl space-y-6 p-5">
    <div className="flex flex-wrap items-center gap-2"><input className={field} aria-label="搜索 PR" placeholder="搜索标题、仓库或编号" value={query} onChange={e => search(e.target.value)} />
      <Choices value={filter} options={["全部","检查通过","需复核"]} label="检查状态" onChange={setFilter} /><Button variant="outline" onClick={() => setSort(!sort)}>{sort ? "编号排序" : "最近更新"}</Button></div>
    {["authored","others"].map(group => <section key={group}><h2 className="mb-2 text-sm font-semibold">{group === "authored" ? "我发起的" : "其他人发起的"}</h2>
      {rows.filter(p => p.group === group).map(p => <div key={p.id} className="border-t border-hairline">
        <button className="flex w-full items-start gap-3 py-4 text-left hover:bg-hover" aria-expanded={id === p.id} onClick={() => setId(id === p.id ? 0 : p.id)}>
          <GitPullRequest className={p.checks === "pass" ? "mt-0.5 size-4 shrink-0 text-sage" : "mt-0.5 size-4 shrink-0 text-amber"} /><span className="min-w-0 flex-1"><strong className="font-medium">#{p.id}　{p.title}</strong>
          <small className="mt-1 block break-all font-mono-code text-secondary">{p.author} · {p.repo} · {p.host}</small></span><span className="text-right text-xs"><span className="text-sage">+{p.add}</span> <span className="text-danger">−{p.del}</span><small className="block text-secondary">{p.time}</small></span></button>
        {id === p.id && <div className="mb-3 flex flex-wrap gap-3 rounded-lg border border-hairline bg-canvas material-recessed p-3"><Badge tone={p.checks === "pass" ? "sage" : "amber"}>{p.checks === "pass" ? "检查通过" : "检查需复核"}</Badge><span>审查：等待评审</span></div>}
      </div>)}</section>)}{!rows.length && <p>无匹配的 Pull requests</p>}
    </div></ReviewFrame>;
}
export default { title: "Design-Only/Pull Requests", component: PullRequests, parameters: { layout: "fullscreen" } } satisfies Meta<typeof PullRequests>;
export const List: StoryObj<typeof PullRequests> = {};
export const ChecksAndReview: StoryObj<typeof PullRequests> = { args: { selected: 246 } };
