import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { Select } from "@/components/ui/select";
import { useState } from "react";
import { FileText, GitBranch, Mic, Paperclip, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DecisionInbox } from "./projects";
import { RefundPreview } from "./canvas";
import { Choices, ReviewFrame } from "./review-frame";
import { field } from "./review-options";
import { kbDocs } from "./knowledge-data";
import { workspaceFiles, workspaceSkills, slashCommands, sampleAttachments } from "./composer-data";

function TerminalDrawer() {
  const [lines, setLines] = useState(["$ pnpm --filter @66cafe/order test","✓ RefundServiceTests.cs (8 passed)","✓ LedgerReconcileTests.cs (6 passed)","Tests: 14 passed (14) · 1.38s"]);
  const [command, type] = useState("");
  return <section className="min-w-0 space-y-2 border-t border-hairline bg-surface p-3">
    <h3 className="flex items-center gap-2 font-medium"><Terminal className="size-4" />终端 <small className="text-secondary">66Cafe / fix/partial-refund</small></h3>
    <pre className="whitespace-pre-wrap break-words font-mono-code text-xs text-secondary">{lines.join("\n")}</pre>
    <form onSubmit={e => { e.preventDefault(); const value = command.trim(); if (!value) return;
      setLines(value === "clear" ? [] : [...lines, "$ " + value, value === "git status" ? "On branch fix/partial-refund" : "离线预览支持 git status、clear"]); type("");
    }}><input className={field + " w-full"} aria-label="模拟终端命令" placeholder="git status / clear" value={command} onChange={e => type(e.target.value)} /></form></section>;
}
const surfaces = ["工具入口","UI/UX 预览","Diff 审查","关联知识","终端","子 Agent"];
export function ThreadTools({ initial = "工具入口", bottom = false, initialTab = "部分退款与幂等校验" }: { initial?: string; bottom?: boolean; initialTab?: string }) {
  const [surface, show] = useState(initial);
  const [terminal, toggle] = useState(bottom);
  const [mode, setMode] = useState("预览");
  const [file, setFile] = useState("refund.md");
  const [tab, setTab] = useState(initialTab);
  const [done, setDone] = useState(false);
  return <ReviewFrame title="对话与执行" tools={<Button size="sm" onClick={() => toggle(!terminal)}><Terminal />终端 ⌘J</Button>}>
    <div className="flex flex-wrap gap-1 border-b border-hairline px-3 py-1">
      <Choices label="辅助对象与历史标签" value={tab} options={["部分退款与幂等校验","研发决策与证据","关联文档"]} onChange={setTab} /></div>
    <div className="grid min-h-[52dvh] lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 p-4 sm:p-7"><div className="mx-auto max-w-2xl space-y-5">
        <p className="font-mono-code text-xs text-secondary">66Cafe / fix/partial-refund (wt-1)</p>
        {tab === "关联文档" ? <pre className="whitespace-pre-wrap">{kbDocs.refund.source}</pre> : <>
          <h2 className="text-lg font-semibold">{tab}</h2><details><summary>已采用上下文 · 2 条规则 / 1 个技能 / 2 项检查</summary><p className="py-2 font-mono-code text-xs">refund.md · ledger-contract.md · tdd · order test</p></details>
          <p className="ml-auto w-fit rounded-lg bg-subtle px-3 py-2">落实部分退款与幂等校验，遇到分歧先让我决策。</p>
          <p>已梳理 Coffee.Order 退款链路。请核对规则差量与财务台账证据。</p>
          <div className="flex flex-wrap gap-1">{["关联知识","Diff 审查","子 Agent"].map(s => <Button key={s} variant="outline" onClick={() => show(s)}>{s} →</Button>)}</div>
          {tab === "研发决策与证据" ? <DecisionInbox /> : <section className="space-y-2"><h3 className="text-xs text-secondary">下一步</h3><Button variant="outline" onClick={() => setTab("研发决策与证据")}>澄清边界与验收</Button>
          <a className="ml-2 text-xs text-blue underline" href={"iframe.html?id=design-only-canvas-split--prototype&globals=theme:" + document.documentElement.dataset.theme}>绘制原型 →</a></section>}</>}
      </div></div>
      <aside className="min-w-0 space-y-3 border-l border-hairline bg-surface material-specular p-3"><div className="flex items-center justify-between"><h2 className="font-semibold">Surface</h2><Select className={field} value={surface} aria-label="Surface 工具" onValueChange={value => show(value)} options={surfaces.map(value => ({ value, label: value }))} /></div>
        {surface === "工具入口" ? surfaces.slice(1).map(s => <Button key={s} className="w-full justify-start border-b border-hairline" onClick={() => show(s)}>{s}</Button>)
          : surface === "UI/UX 预览" ? <RefundPreview /> : surface === "终端" ? <TerminalDrawer />
          : surface === "子 Agent" ? <><Badge tone="sage"><ProviderGlyph driver="pi" className="mr-1 size-3" />pi · {done ? "已验收" : "待验收"}</Badge><h3>财务对账单测</h3><p>Worked for 34s · 14/14 passed</p><Button variant="outline" onClick={() => setDone(true)} disabled={done}>验收通过</Button></>
          : surface === "Diff 审查" ? <><Choices options={["refund.md","RefundService.cs"]} value={file} onChange={setFile} label="差量文件" />
            <pre className="whitespace-pre-wrap break-words text-xs text-sage">{file === "refund.md" ? kbDocs.refund.diff.map(d => d.text).join("\n") : "- RefundFullAsync(order.Id)\n+ InsertPartialAsync(order, key)"}</pre></>
          : <><Choices value={mode} label="文档模式" options={["预览","源码"]} onChange={setMode} /><p className="text-xs text-secondary">{kbDocs.refund.path}</p><pre className="whitespace-pre-wrap text-xs">{mode === "源码" ? kbDocs.refund.source : kbDocs.refund.source.split("# 部分退款与幂等校验")[1]}</pre></>}
      </aside></div>{terminal && <TerminalDrawer />}</ReviewFrame>;
}

const catalogs: Record<string, string[]> = { "@": workspaceFiles.map(f => f.path), "$": workspaceSkills.map(s => s.name), "/": slashCommands.map(c => c.cmd), "[[": Object.values(kbDocs).map(d => d.title), "附件": sampleAttachments.map(a => a.name) };
export function ComposerExtras({ initial = "@" }: { initial?: string }) {
  const [kind, setKind] = useState(initial);
  const [text, type] = useState(initial in catalogs && initial !== "附件" ? initial : "");
  const [picked, pick] = useState<string[]>([]);
  const [voice, record] = useState(false);
  const [index, highlight] = useState(0);
  const [branch, setBranch] = useState("");
  const [speed, setSpeed] = useState("Standard");
  const [added, setAdded] = useState("");
  const items = (catalogs[kind] ?? []).filter(s => s.toLowerCase().includes(text.slice(text.lastIndexOf(kind) + kind.length).toLowerCase()));
  function choose(item: string) { pick([...new Set([...picked,item])]); type(""); setKind(""); }
  return <ReviewFrame title="对话扩展"><div className="mx-auto flex min-h-[70dvh] max-w-3xl flex-col justify-end gap-2 p-4">
    {kind === "Worktree" && <form className="space-y-2 rounded-lg border border-hairline bg-surface p-3" onSubmit={e => { e.preventDefault(); setAdded(branch); setKind(""); }}>
      <h2 className="font-semibold">新建 Worktree</h2><input required aria-label="分支名" placeholder="feat/refund-export" className={field} value={branch} onChange={e => setBranch(e.target.value)} />
      <input aria-label="Feature 说明" className={field} placeholder="一句话说明" /><Button type="submit" variant="outline">创建槽位</Button></form>}
    {kind in catalogs && <section className="space-y-1 rounded-lg border border-hairline bg-surface p-2"><h2 className="px-2 text-xs text-secondary">{kind === "附件" ? "附件快速选择" : kind + " · 补全"}</h2>
      {items.map((s,i) => <Button key={s} className="w-full justify-start aria-current:bg-active" aria-current={index === i ? "true" : undefined} onClick={() => choose(s)}><FileText />{s}</Button>)}
      {!items.length && <p>无匹配项</p>}</section>}
    <div className="space-y-2 rounded-composer border border-hairline bg-surface p-3">
      <div className="flex flex-wrap gap-1">{picked.map(s => <Button key={s} size="xs" variant="outline" aria-label={"移除 " + s} onClick={() => pick(picked.filter(p => p !== s))}>{s} ×</Button>)}</div>
      <textarea className="block w-full resize-none bg-transparent" aria-label="扩展输入框" placeholder="输入 @、$、/ 或 [[…" value={text} onChange={e => { const v = e.target.value; type(v); setKind(v.match(/(?:^|\s)(@|\$|\/|\[\[)[^\s]*$/)?.[1] ?? ""); highlight(0); }}
        onKeyDown={e => { if (!(kind in catalogs)) return; if (e.key === "Escape") setKind("");
          if (items.length && e.key === "Enter") { e.preventDefault(); choose(items[index]!); }
          if (items.length && ["ArrowDown","ArrowUp"].includes(e.key)) { e.preventDefault(); highlight((index+items.length+(e.key === "ArrowDown"?1:-1))%items.length); } }} />
      <div className="flex flex-wrap items-center gap-2"><Button aria-label="附件" size="icon" onClick={() => { type(""); setKind(kind === "附件" ? "" : "附件"); }}><Paperclip /></Button>
        <Choices label="服务速度" options={["Standard","Fast"]} value={speed} onChange={setSpeed} /><Button className="ml-auto" aria-pressed={voice} onClick={() => record(!voice)}><Mic />{voice ? "录音中 · 模拟" : "语音"}</Button></div>
    </div><Button className="self-start" onClick={() => setKind("Worktree")}><GitBranch />{added || "新建 Worktree"}</Button></div></ReviewFrame>;
}
