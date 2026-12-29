import { Select } from "@/components/ui/select";
import { useState } from "react";
import Markdown from "react-markdown";
import { BookOpen, GitBranch, Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Choices, ReviewFrame } from "./review-frame";
import { branches, field } from "./review-options";
import { dddDomains, globalDocs, kbDocs } from "./knowledge-data";

const docs = Object.values(kbDocs);
const global = Object.values(globalDocs).map(d => ({ ...d, outlinks: [] as string[], backlinks: [] as string[], relations: [] as {threadId: string; label: string}[], diff: [] as {type: string; text: string}[] }));
type Doc = typeof docs[number] | typeof global[number];
const domains = Object.values(dddDomains);
const titleOf = (id: string) => docs.find(d => d.id === id)?.title ?? id;
export function Knowledge({ initial = "概览" }: { initial?: string }) {
  const [project, setProject] = useState("66Cafe");
  const [branch, setBranch] = useState(branches["66Cafe"]![0]!);
  const [scope, setScope] = useState(initial === "全局" ? "全局经验库" : "项目知识");
  const [tree, setTree] = useState("领域树");
  const [domainId, setDomainId] = useState("Coffee.Order");
  const [docId, setDocId] = useState(initial === "概览" ? "" : initial === "全局" ? global[0]!.id : "refund");
  const [mode, setMode] = useState(initial === "Diff" ? "Diff" : "预览");
  const [query, search] = useState("");
  const [thread, setThread] = useState("");
  const [directory, toggleDirectory] = useState(false);
  const globals = scope === "全局经验库";
  const domain = domains.find(d => d.id === domainId)!;
  const available = domains.filter(d => d.id.startsWith(project === "66Cafe" ? "Coffee." : "Workloom."));
  const doc: Doc | undefined = (globals ? global : docs).find(d => d.id === docId);
  const matches = (d: Doc) => [d.title, d.path, ...d.aliases, d.source].some(t => t.toLowerCase().includes(query.trim().toLowerCase()));
  function select(id: string) {
    const next = docs.find(d => d.id === id);
    if (next) setDomainId(next.domainId);
    setDocId(id); toggleDirectory(false); setMode("预览"); setThread("");
  }
  const leaf = (d: Doc) => <Button key={d.id} size="sm" className="h-auto w-full justify-start whitespace-normal py-1 text-left aria-pressed:bg-active" aria-pressed={docId === d.id}
    onClick={() => select(d.id)}>{tree === "文件目录" ? d.path.split("/").at(-1) : d.title}{"dirty" in d && d.dirty && branch !== "main" && <span className="text-amber" title="未提交">•</span>}</Button>;
  const filtered = globals ? global.filter(matches) : docs.filter(d => available.some(v => v.id === d.domainId) && matches(d));
  return <ReviewFrame title="领域知识库" tools={<Button size="xs" variant="outline" className="md:hidden" aria-expanded={directory} onClick={() => toggleDirectory(!directory)}>知识目录</Button>}><div className="grid min-h-[calc(100dvh-48px)] md:grid-cols-[228px_minmax(0,1fr)] xl:grid-cols-[228px_minmax(0,1fr)_230px]">
    <aside className={(directory ? "flex" : "hidden") + " min-w-0 flex-col gap-3 border-b border-hairline bg-surface p-3 md:flex md:border-r md:border-b-0"}>
      <Choices options={["项目知识", "全局经验库"]} value={scope} label="知识范围" onChange={v => { setScope(v); setDocId(v === "全局经验库" ? global[0]!.id : ""); search(""); setThread(""); }} />
      {!globals && <div className="grid grid-cols-2 gap-1"><Select className={field} value={project} aria-label="项目" onValueChange={value => {
        const p = value; setProject(p); setBranch(branches[p]![0]!); setDomainId(p === "66Cafe" ? "Coffee.Order" : "Workloom.Core"); select("");
      }} options={Object.keys(branches).map(value => ({ value, label: value }))} />
        <Select className={field} value={branch} aria-label="Worktree" onValueChange={value => setBranch(value)} options={branches[project]!.map(value => ({ value, label: value }))} /></div>}
      <input type="search" className={field} aria-label="FTS5 检索" placeholder="搜索文档、别名或路径…" value={query} onChange={e => search(e.target.value)} />
      {!globals && <Choices value={tree} options={["领域树", "文件目录"]} label="目录结构" onChange={setTree} />}
      <nav aria-label="知识目录" className="space-y-2">
        {globals || tree === "文件目录" ? [...new Set(filtered.map(d => globals ? d.categoryName : d.path.split("/").slice(0,-1).join("/")))].map(group =>
          <details key={group} open><summary className="text-xs text-secondary">{group}</summary>{filtered.filter(d => globals ? d.categoryName === group : d.path.startsWith(group + "/")).map(leaf)}</details>
        ) : available.map(v => {
          const children = docs.filter(d => d.domainId === v.id && matches(d));
          return children.length > 0 && <details key={v.id} open={v.id === domainId || !!query}>
            <summary><Button size="xs" onClick={() => { setDomainId(v.id); select(""); }}>{v.name}</Button></summary>
            <div className="ml-2 space-y-1 border-l border-[var(--tree-guide)] pl-2">{v.categories.map(c => {
              const leaves = children.filter(d => c.docIds.includes(d.id));
              return leaves.length > 0 && <details open key={c.key}><summary className="cursor-pointer py-1 text-xs text-secondary">{c.name}</summary><div className="ml-2 border-l border-[var(--tree-guide)] pl-1">{leaves.map(leaf)}</div></details>;
            })}</div></details>;
        })}
        {!filtered.length && <p className="text-xs text-secondary">无匹配文档</p>}
      </nav>
      {!globals && project === "66Cafe" && <Button className="mt-auto justify-start text-amber" onClick={() => { search(""); select("reconciliation"); }}><Link2 />断链 (1) · gateway-v2-error</Button>}
    </aside>
    <article className="min-w-0 space-y-6 px-5 py-7 lg:px-9">
      <div className="flex flex-wrap items-center gap-2 text-xs text-secondary"><BookOpen className="size-4" />{globals ? scope : domain.code}
        <GitBranch className="ml-2 size-3" />{globals ? "全局" : branch === "main" ? "只读 HEAD" : branch}</div>
      <h2 className="text-display tracking-tight">{doc?.title ?? domain.name}</h2>
      {doc ? <><p className="break-all font-mono-code text-xs text-secondary">{doc.path}</p>
        <Choices value={mode} label="文档模式" options={["预览", "源码", "Diff"]} onChange={setMode} />
        {mode === "源码" ? <pre className="whitespace-pre-wrap break-words rounded-lg bg-subtle p-3 text-xs">{doc.source}</pre>
          : mode === "Diff" ? <div className="space-y-2 rounded-lg border border-hairline p-3 font-mono-code text-xs">{"diff" in doc && doc.diff.length && branch !== "main"
            ? doc.diff.map(line => <p key={line.text} className={line.type === "add" ? "text-sage" : line.type === "del" ? "text-danger" : "text-secondary"}>{line.text}</p>) : "没有工作区差量"}</div>
          : <div className="space-y-3 leading-7 [&_li]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"><Markdown>{doc.source.replace(/^---[\s\S]*?---\n/, "").replace(/^# [^\n]+\n/,"")}</Markdown></div>}
        <Button variant="outline" onClick={() => setThread("新对话 · " + doc.title)}>以此文档发起对话</Button>
      </> : <><p className="max-w-prose leading-7">{domain.summary}</p>
        <dl className="flex flex-wrap gap-5 rounded-lg border border-hairline bg-surface material-specular p-4">{[["聚合根",domain.aggregates],["上游",domain.upstream],["下游",domain.downstream]].map(([label, vals]) =>
          <div key={String(label)}><dt className="text-xs text-secondary">{label}</dt><dd>{Array.isArray(vals) ? vals.join(" · ") : vals}</dd></div>)}</dl>
        {domain.categories.map(c => <section key={c.key}><h3 className="mb-1 text-xs font-semibold text-secondary">{c.name}</h3>
          {docs.filter(d => c.docIds.includes(d.id)).map(d => <button key={d.id} className="flex w-full flex-wrap justify-between gap-2 border-b border-hairline py-2 text-left hover:bg-hover" onClick={() => select(d.id)}>{d.title}<small className="break-all font-mono-code text-secondary">{d.path}</small></button>)}</section>)}</>}
      {thread && <output className="block border-l border-[var(--tree-guide)] pl-3">{thread}</output>}
    </article>
    <aside className="min-w-0 space-y-6 border-hairline bg-subtle p-4 md:col-start-2 xl:col-start-auto xl:border-l">
      {(["出链","反链"] as const).map(group => <section key={group}><h3 className="mb-2 font-semibold">{group}</h3>
        {doc && "outlinks" in doc && (group === "出链" ? doc.outlinks : doc.backlinks).length
          ? (group === "出链" ? doc.outlinks : doc.backlinks).map(id => <Button key={id} className="block" onClick={() => select(id)}>{titleOf(id)}</Button>)
          : <p className="text-xs text-secondary">暂无{group}</p>}</section>)}
      <section><h3 className="mb-2 font-semibold">关联线程</h3>{(doc && "relations" in doc ? doc.relations : globals ? [] : domain.relations).map(r =>
        <Button key={r.threadId} className="block h-auto py-1 text-left" onClick={() => setThread(r.label)}>{r.label}</Button>)}</section>
      {!globals && <Badge>{project}</Badge>}
    </aside></div></ReviewFrame>;
}
