import { Select } from "@/components/ui/select";
import { useEffect, useRef, useState } from "react";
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
function PngBoard({ label }: { label: string }) {
  const [image, setImage] = useState("");
  return <figure className="min-w-0 rounded-lg border border-hairline bg-surface material-specular p-3">
    <figcaption className="mb-3 font-semibold">{label}</figcaption>
    {image && <img className="mb-2 w-full" src={image} alt={label} />}
    <label className="text-xs text-secondary">载入 PNG<input type="file" accept="image/png" className="mt-2 block max-w-full" onChange={e => {
      const file = e.target.files?.[0]; if (!file || file.type !== "image/png") return;
      const reader = new FileReader(); reader.onload = () => setImage(String(reader.result)); reader.readAsDataURL(file);
    }} /></label></figure>;
}
const modes = ["画布态","审阅态","交互态"];
export function Canvas({ initialMode = "画布态", initialBoard = "HTML / CSS", initialHandoff = false }: { initialMode?: string; initialBoard?: string; initialHandoff?: boolean }) {
  const [mode, setMode] = useState(initialMode);
  const [board, setBoard] = useState(initialBoard);
  const [revision, setRevision] = useState("Current");
  const [handoff, showHandoff] = useState(initialHandoff);
  const [notes, annotate] = useState<{ target: string; left: number; top: number; width: number; height: number }[]>([]);
  const [offset, pan] = useState({ x: 0, y: 0 });
  const [zoom, scale] = useState(1);
  const [draft, edit] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, select] = useState<number | null>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
          target?.closest?.("input,textarea,select,[contenteditable]")) return;
      if (e.code === "Space") {
        const interactive = target?.closest?.(
          "button,a[href],summary,[role='button'],[role='radio'],[role='tab'],[role='menuitem'],[role='checkbox'],[role='switch'],[role='combobox']",
        );
        if (interactive && !interactive.hasAttribute("data-canvas-surface")) return;
        e.preventDefault();
        setMode("画布态");
      }
      if (e.key.toLowerCase() === "i") { e.preventDefault(); setMode("交互态"); }
    }
    window.addEventListener("keydown", shortcut);
    const doc = frame.current?.contentDocument;
    doc?.addEventListener("keydown", shortcut);
    const iframe = frame.current;
    const attach = () => iframe?.contentDocument?.addEventListener("keydown", shortcut);
    iframe?.addEventListener("load", attach);
    return () => { window.removeEventListener("keydown", shortcut); doc?.removeEventListener("keydown", shortcut);
      iframe?.contentDocument?.removeEventListener("keydown", shortcut); iframe?.removeEventListener("load", attach); };
  }, [board]);
  const sandbox = '<meta charset="utf-8"><style>:root{color-scheme:inherit;font:15px system-ui}body{margin:0;padding:24px}h2{margin:6px 0 18px}label{display:block;margin-top:12px}input[type=number]{box-sizing:border-box;display:block;width:100%;font:inherit;margin-top:6px;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--well);color:inherit}input[type=checkbox]{vertical-align:middle;margin-right:6px}body{background:var(--paper);color:var(--ink)}small{font-family:monospace}</style><main data-role="refund"><small>#66-20261119-0842</small><h2>退款审核</h2><label data-slot="amount">退款金额（元）<input type="number" value="45" min="1" max="128"></label>' + (revision === "Current" ? '<p data-slot="balance">可退余额 ¥128.00</p>' : '') + '<label><input type="checkbox" checked>同步冲正财务台账</label></main>';
  return <ReviewFrame title="design-studio"><div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-surface px-4 py-2">
    <Select aria-label="画板" className="w-auto" value={board} options={["HTML / CSS","PNG 对比"].map(value => ({ value, label: value }))} onValueChange={v => { setBoard(v); annotate([]); }} />
    {board === "HTML / CSS" && <Choices options={["Current","Previous"]} value={revision} label="L1 版本" onChange={v => { setRevision(v); annotate([]); }} />}
    <Choices options={modes} value={mode} label="画布模式" onChange={setMode} />
    <Button className="ml-auto" variant="ink" onClick={() => showHandoff(!handoff)}>交接包预览 →</Button></div>
    {handoff && <section className="border-b border-hairline bg-surface p-4"><h2 className="font-mono-code">design-handoff/refund/</h2><p className="mt-1 break-words font-mono-code text-xs text-secondary">spec.md · tokens.json · screens/refund.html · screens/refund.layers.json · previews/refund.png</p></section>}
    <div className="relative grid h-[52dvh] min-h-80 place-items-center overflow-hidden bg-subtle material-recessed p-4">
      <div ref={boardRef} style={{ transform: 'translate('+offset.x+'px,'+offset.y+'px) scale('+zoom+')' }} className={board === "HTML / CSS" ? "relative w-full max-w-sm" : "relative w-full max-w-2xl"}>
        <div hidden={board !== "PNG 对比"}><div className="grid grid-cols-2 gap-3"><PngBoard label="基准截图" /><PngBoard label="实页截图" /></div></div>
        {board === "HTML / CSS" && <iframe title="退款审核 · HTML/CSS 沙盒" sandbox="allow-same-origin" ref={frame} inert={mode !== "交互态"} className="mx-auto block h-72 w-full max-w-sm rounded-lg border border-hairline bg-surface material-specular" onLoad={e => {
          const iframe = e.currentTarget;
          const root = iframe.contentDocument?.documentElement;
          const tokens = getComputedStyle(iframe);
          for (const [name, token] of [["--paper","--bg-surface"],["--ink","--text-primary"],["--well","--bg-canvas"],["--line","--border-hairline"]] as const) root?.style.setProperty(name,tokens.getPropertyValue(token));
        }} srcDoc={sandbox} />}
        {mode === "审阅态" && notes.map((note, i) => <div key={i} aria-hidden="true"
          style={{ left: note.left+"%", top: note.top+"%", width: note.width+"%", height: note.height+"%" }}
          className={"pointer-events-none absolute min-h-1 min-w-1 border-2 " + (selected === i ? "border-signal bg-signal/10" : "border-strong")}>
          <span className="absolute left-0 top-0 rounded-sm bg-ink px-1 text-xs text-ink-fg">{i+1}</span></div>)}</div>
      {mode !== "交互态" && <button data-canvas-surface="" aria-label={mode === "画布态" ? "拖动画板，滚轮缩放" : "拾取节点或拖选批注区域"} className="absolute inset-0 touch-none" style={{ cursor: mode === "画布态" ? "grab" : "crosshair" }}
        onWheel={e => { if (mode === "画布态") scale(v => Math.max(0.5, Math.min(2, v - Math.sign(e.deltaY)*0.1))); }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={e => { const from = start.current; start.current = null; if (!from) return;
          const x = e.clientX-from.x, y = e.clientY-from.y;
          if (mode === "画布态") { pan(v => ({ x: v.x+x, y: v.y+y })); return; }
          const box = boardRef.current!.getBoundingClientRect();
          const percent = (v: number) => Math.min(100, Math.max(0, v * 100));
          let left = percent((Math.min(from.x,e.clientX)-box.left)/box.width);
          let top = percent((Math.min(from.y,e.clientY)-box.top)/box.height);
          let right = percent((Math.max(from.x,e.clientX)-box.left)/box.width);
          let bottom = percent((Math.max(from.y,e.clientY)-box.top)/box.height);
          let target = [left,top,right,bottom].map(v => (v/100).toFixed(2)).join(", ");
          if (Math.hypot(x,y) < 4) {
            const node = frame.current?.contentDocument?.elementFromPoint((e.clientX-box.left)/zoom,(e.clientY-box.top)/zoom)?.closest("[data-slot],[data-role]");
            if (!node) return;
            const bounds = node.getBoundingClientRect();
            left = percent(bounds.left*zoom/box.width); top = percent(bounds.top*zoom/box.height);
            right = percent(bounds.right*zoom/box.width); bottom = percent(bounds.bottom*zoom/box.height);
            target = node.getAttribute("data-slot") ?? node.getAttribute("data-role")!;
          }
          if (right <= left || bottom <= top) return;
          annotate(items => [...items, { target, left, top, width: right-left, height: bottom-top }]);
          select(notes.length);
        }} />}</div>
    <section className="mx-auto max-w-3xl space-y-3 p-5"><h2 className="text-heading">退款审核弹窗</h2>
      {notes.length > 0 && <p className="flex flex-wrap gap-2">{notes.map((n,i) => <Button key={i} size="xs" aria-pressed={selected === i} variant={selected === i ? "ink" : "outline"} onClick={() => select(i)}>#{i+1} {n.target}</Button>)}</p>}
      <textarea className={field+" w-full material-recessed"} aria-label="设计反馈草稿" placeholder="记录本轮设计反馈…" value={draft} onChange={e => edit(e.target.value)} />
      {notes.length > 0 && <Button variant="outline" onClick={() => { edit([draft,'@Node '+notes.map((n,i) => '#'+(i+1)+' '+n.target).join('; ')].filter(Boolean).join('\n')); annotate([]); }}>将批注加入草稿</Button>}
    </section></ReviewFrame>;
}
