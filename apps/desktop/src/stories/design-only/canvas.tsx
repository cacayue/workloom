import { useState } from "react";
import { Columns2, Component, MessageSquare, PanelLeft, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Choices, ReviewFrame } from "./review-frame";
import { field } from "./review-options";

export function RefundPreview({ state = "默认", variant = "ink" }: { state?: string; variant?: "ink" | "outline" }) {
  const [amount, setAmount] = useState(state === "超额" ? "180.00" : "45.00");
  const [submitted, setSubmitted] = useState(false);
  const invalid = Number(amount) > 128 || Number(amount) <= 0;
  return <Card className="mx-auto w-full max-w-sm"><CardHeader><div className="mb-3 font-mono-code text-xs text-secondary">#66-20261119-0842</div><CardTitle>退款审核</CardTitle></CardHeader>
    <CardContent><label className="block space-y-1 text-secondary">退款金额（元）<input type="number" className={field + " block w-full"} value={amount} onChange={e => { setAmount(e.target.value); setSubmitted(false); }} /></label>
      <p className="text-xs text-secondary">可退余额 ¥128.00</p>{invalid && <Banner tone="amber" role="alert">金额须大于零且不超过可退余额。</Banner>}
      <Banner tone="amber">复合幂等键保护已启用<p className="font-mono-code text-xs">ord_0842:item_2 · 超时标记 Unknown</p></Banner>
      <label className="flex items-center gap-2 py-2"><input type="checkbox" defaultChecked />同步冲正财务台账</label>
      <Button variant={variant} disabled={invalid || submitted || state === "提交中"} onClick={() => setSubmitted(true)}>{submitted ? "已提交示例" : state === "提交中" ? "提交中…" : "确认部分退款"}</Button></CardContent></Card>;
}
const catalog = ["Button","Input","AlertBanner","Switch","Badge"];
function Gallery({ name }: { name: string }) {
  return <Card className="mx-auto max-w-md"><CardHeader><CardTitle>{name}</CardTitle></CardHeader><CardContent>
    {name === "Button" ? <div className="flex flex-wrap gap-2"><Button variant="ink">确认</Button><Button variant="outline">取消</Button><Button disabled>不可用</Button></div>
      : name === "Input" ? <input aria-label="退款金额" className={field} defaultValue="18.00" /> : name === "Badge" ? <Badge tone="sage">已就绪</Badge>
      : name === "Switch" ? <label><input type="checkbox" defaultChecked /> 同步台账</label> : <Banner tone="amber">金额超出可退余额。</Banner>}
  </CardContent></Card>;
}
export function Canvas({ source = "原型", initialRail = "属性", library = false, clean = false }: { source?: string; initialRail?: string; library?: boolean; clean?: boolean }) {
  const [view, setView] = useState(source);
  const [revision, setRevision] = useState(4);
  const [revisions, saveRevisions] = useState<Record<number, { variant: "ink" | "outline"; lint: boolean; note: string }>>({
    1: { variant: "outline", lint: true, note: "" }, 2: { variant: "ink", lint: true, note: "" },
    3: { variant: "outline", lint: true, note: "标明可退余额。" }, 4: { variant: "ink", lint: !clean, note: "提交前应说明可退余额。" },
  });
  const latest = Math.max(...Object.keys(revisions).map(Number));
  const [lint, setLint] = useState(!clean);
  const [drawer, setDrawer] = useState(library);
  const [rail, setRail] = useState(initialRail);
  const [selected, select] = useState("Button");
  const [pills, setPills] = useState<string[]>([]);
  const [filter, search] = useState("");
  const [state, setState] = useState("默认");
  const [width, setWidth] = useState("Desktop");
  const [horizontal, split] = useState(false);
  const [variant, setVariant] = useState<"ink" | "outline">("ink");
  const [applied, apply] = useState(variant);
  const [resolved, resolve] = useState(false);
  const [note, setNote] = useState("提交前应说明可退余额。");
  const [message, send] = useState("");
  const [input, type] = useState("");
  const [handoff, transfer] = useState(false);
  return <ReviewFrame title="画布分屏" tools={<Button size="xs" variant="outline" aria-pressed={horizontal} onClick={() => split(!horizontal)}><Columns2 />{horizontal ? "左右分屏" : "上下分屏"}</Button>}>
    <div className={horizontal ? "grid lg:grid-cols-[58fr_42fr]" : "grid"}>
    <section className="min-w-0 border-b border-hairline"><div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-surface px-3 py-2">
      <Button size="sm" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><PanelLeft />组件库</Button>
      <Choices label="画布来源" value={view} options={["原型","画廊","实页"]} onChange={setView} />
      <span className="font-mono-code text-xs">RefundModal.tsx</span><select aria-label="Revision" className={field} value={revision} onChange={e => {
        if (e.target.value === "save") { saveRevisions({ ...revisions, [latest+1]: { variant: applied, lint, note } }); setRevision(latest+1); }
        else { const id = Number(e.target.value); const saved = revisions[id]!; setRevision(id); setVariant(saved.variant); apply(saved.variant); setLint(saved.lint); setNote(saved.note); transfer(false); }
      }}>{Array.from({ length: latest }, (_,i) => <option key={i} value={latest-i}>#r{latest-i}</option>)}<option value="save">保存当前快照</option></select>
      <Badge>DESIGN.md</Badge><Badge tone={lint ? "amber" : "sage"}>Lint {lint ? 1 : 0}</Badge>
      <Button className="ml-auto" size="sm" variant="ink" disabled={lint} onClick={() => transfer(true)}>转入研发 →</Button></div>
      <div className="flex min-h-[49dvh] flex-wrap md:flex-nowrap">
        {drawer && <aside className="w-full space-y-2 border-r border-hairline bg-surface p-3 md:w-[200px]">
          <input className={field + " w-full"} aria-label="筛选组件" placeholder="筛选组件…" value={filter} onChange={e => search(e.target.value)} />
          {catalog.filter(c => c.toLowerCase().includes(filter.toLowerCase())).map(c => <Button key={c} className="w-full justify-start aria-pressed:bg-active" aria-pressed={selected === c} onClick={() => { select(c); setView("画廊"); }}><Component />{c}</Button>)}<Button size="xs" variant="outline" onClick={() => setPills([...new Set([...pills, selected])])}>引用 {selected}</Button></aside>}
        <div className="min-w-0 flex-1 bg-subtle p-3 sm:p-5">
          <div className="mb-4 flex flex-wrap justify-end gap-2"><Choices label="预览尺寸" value={width} options={["Desktop","Mobile"]} onChange={setWidth} />
            <Choices label="画布工具" value={rail} options={["属性","批注"]} onChange={setRail} /></div>
          <div className={width === "Mobile" ? "mx-auto max-w-[320px]" : ""}>
          {view === "画廊" ? <Gallery name={selected} /> : <>{view === "实页" && <div className="mx-auto mb-2 max-w-sm rounded-md bg-canvas p-3"><strong>门店订单详情</strong><p className="text-xs text-secondary">66Cafe · 已支付 · 2 件商品</p></div>}
            <RefundPreview key={revision + state} state={state} variant={applied} /></>}</div>
        </div>
        <aside className="w-full space-y-3 border-l border-hairline bg-surface p-3 md:w-[210px] xl:w-[248px]">
          <h2 className="font-semibold">{rail === "属性" ? "节点属性" : "画布批注"}</h2>
          {rail === "属性" ? <><label className="block text-xs text-secondary">选中节点<select className={field + " mt-1 block w-full"} value={selected} onChange={e => select(e.target.value)}>{catalog.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="block text-xs text-secondary">提交按钮变体<select className={field + " mt-1 block w-full"} value={variant} onChange={e => setVariant(e.target.value === "ink" ? "ink" : "outline")}><option>ink</option><option>outline</option></select></label>
            <Choices label="业务状态" options={["默认","超额","提交中"]} value={state} onChange={setState} />
            <div className="flex flex-wrap gap-1"><Button variant="outline" onClick={() => { apply(variant); setLint(false); }}>写入节点属性</Button><Button onClick={() => { setVariant(applied); setState("默认"); }}>重置</Button></div>
          </> : <><Badge tone={resolved ? "sage" : "amber"}>{resolved ? "已解决" : "待处理"} · #1</Badge><p>RefundModal.tsx / Input</p>
            <textarea className={field + " w-full"} aria-label="批注内容" value={note} onChange={e => setNote(e.target.value)} /><Button variant="outline" onClick={() => resolve(!resolved)}>{resolved ? "重新打开" : "解决批注"}</Button></>}
        </aside></div></section>
    <section className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4 p-5"><h2 className="flex items-center gap-2 font-semibold"><MessageSquare className="size-4" />退款审核弹窗</h2>
      <p className="w-fit rounded-lg bg-subtle p-3">检查退款金额超限时的提示与提交按钮。</p>
      <p>RefundModal.tsx #r{revision} · {lint ? "检测到 1 项 Token 约束违规。" : "设计门禁已通过，可选择交接方式。"}</p>
      {handoff && <div className="flex flex-wrap gap-2">{["在当前对话直接实现","携定稿开新线程实现 (wt-1)"].map(s => <Button key={s} variant="outline" onClick={() => { send(s + " · #r" + revision); transfer(false); }}>{s}</Button>)}</div>}
      <div className="flex flex-wrap gap-1 empty:hidden">{pills.map(p => <Button key={p} size="xs" variant="outline" onClick={() => setPills(pills.filter(x => x !== p))}>@{p} ×</Button>)}</div>
      {message && <output>{message}</output>}<form className="flex gap-2 rounded-composer border border-hairline bg-surface p-2" onSubmit={e => { e.preventDefault(); send(input); type(""); }}>
        <input className="min-w-0 flex-1 bg-transparent px-2" aria-label="画布反馈" placeholder="反馈选中节点或当前版本…" value={input} onChange={e => type(e.target.value)} /><Button variant="ink" type="submit" size="icon" aria-label="发送反馈" disabled={!input.trim()}><Send /></Button></form>
    </section></div></ReviewFrame>;
}
