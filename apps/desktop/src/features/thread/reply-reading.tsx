import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Expand, WrapText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { CopyText } from "./code-block";
import { FenceCode } from "./fence-code";

// Only overflowing regions need a tab stop for keyboard scrolling.
function syncScrollFocus(element: HTMLElement) {
  if (element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight && getComputedStyle(element).overflowY === "auto") {
    element.tabIndex = 0;
  } else {
    element.removeAttribute("tabindex");
  }
}

function useEnglish() {
  return useTranslation().i18n.language.startsWith("en");
}

// Remember manual choices, not source text or DOM nodes, across thread switches.
const preferences = new Map<string, { wrap: boolean; open: boolean }>();

export function ReadingFence({ source, language, partial = false, identity, reveal = false }: {
  source: string; language: string; partial?: boolean; identity?: string; reveal?: boolean;
}) {
  const en = useEnglish();
  const plain = /^(text|plaintext)$/i.test(language);
  const [wrap, setWrap] = useState(() => (identity ? preferences.get(identity)?.wrap : undefined) ?? plain);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(() => identity ? !!preferences.get(identity)?.open : false);
  function remember(next: { wrap: boolean; open: boolean }) {
    if (!identity) return;
    preferences.delete(identity);
    preferences.set(identity, next);
    if (preferences.size > 512) preferences.delete(preferences.keys().next().value!);
  }
  const body = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const count = source.split("\n").length;
  // Only the first settled layout decides whether to offer a disclosure.
  useLayoutEffect(() => {
    const pre = body.current?.querySelector("pre");
    if (!pre || partial) return;
    const height = Number.parseFloat(getComputedStyle(pre).lineHeight);
    setLong(pre.scrollHeight > height * 24);
  }, [partial]);
  useLayoutEffect(() => {
    const pre = body.current?.querySelector("pre");
    if (!pre) return;
    const observer = new ResizeObserver(() => syncScrollFocus(pre));
    observer.observe(pre);
    syncScrollFocus(pre);
    return () => observer.disconnect();
  }, [wrap, source, open]);
  const closed = !reveal && !partial && long && !open;
  // Browser find can select a clipped line without going through thread search.
  const match = useRef<Range | null>(null);
  useLayoutEffect(() => {
    const container = body.current;
    if (!container) return;
    const doc = container.ownerDocument;
    if (!closed) {
      const range = match.current;
      match.current = null;
      if (!range || !container.contains(range.startContainer)) return;
      // Wait for the transcript to measure the expanded block before positioning
      // the match. The composer is outside the reading viewport.
      const frame = requestAnimationFrame(() => {
        const selection = doc.getSelection();
        if (!selection?.rangeCount || selection.getRangeAt(0) !== range) return;
        const rect = range.getBoundingClientRect();
        const pre = container.querySelector("pre");
        if (pre) {
          const bounds = pre.getBoundingClientRect();
          if (rect.left < bounds.left || rect.right > bounds.right) {
            pre.scrollLeft += rect.left - bounds.left - pre.clientWidth / 2;
          }
        }
        const reader = container.closest<HTMLElement>("[data-reading-viewport]");
        if (!reader) range.startContainer.parentElement?.scrollIntoView({ block: "nearest" });
        const viewport = reader ?? doc.scrollingElement;
        if (!viewport) return;
        const top = reader?.getBoundingClientRect().top ?? 0;
        viewport.scrollBy({ top: range.getBoundingClientRect().top - top - viewport.clientHeight / 2, behavior: "instant" });
      });
      return () => cancelAnimationFrame(frame);
    }
    const revealSelection = () => {
      const selection = doc.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed || !container.contains(selection.focusNode)) return;
      const range = selection.getRangeAt(0);
      if (range.getBoundingClientRect().bottom <= container.getBoundingClientRect().bottom) return;
      match.current = range;
      setOpen(true);
    };
    doc.addEventListener("selectionchange", revealSelection);
    return () => doc.removeEventListener("selectionchange", revealSelection);
  }, [closed]);
  const label = en ? "Wrap lines" : "自动换行";
  const copy = partial ? (en ? "Copy current content" : "复制当前内容") : (en ? "Copy full text" : "复制全文");
  return <section data-reading-block="" className="min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface">
    <div className="flex h-9 items-center gap-1 bg-subtle pl-3 pr-1 text-xs text-secondary">
      <span className="mr-auto truncate font-medium">{plain ? (en ? "Plain text" : "纯文本") : language || (en ? "Code" : "代码")}</span>
      {partial && <span>{en ? "Partial" : "未完成"}</span>}
      <Button native ref={toggle} size="icon" title={label} aria-label={label} aria-pressed={wrap}
        className="aria-pressed:bg-hover aria-pressed:text-primary" onClick={() => { remember({ wrap: !wrap, open }); setWrap(!wrap); }}><WrapText /></Button>
      <CopyText compact text={source} label={copy} />
    </div>
    <div ref={body} className="px-3 py-2 [&_pre]:m-0 [&_pre]:p-0 [&_pre]:overflow-x-auto [&_pre]:overflow-y-hidden"
      data-wrap={wrap} data-closed={closed}>
      <div className={wrap ? "[&_pre]:whitespace-pre-wrap [&_pre]:[overflow-wrap:anywhere]" : "[&_pre]:whitespace-pre"}>
        <div className={closed ? "[&_pre]:max-h-[12lh]" : ""}>
          {plain ? <pre className="font-sans text-[15px] leading-6">{source}</pre> :
            <div className="[&_pre]:text-sm [&_pre]:leading-[22px]"><FenceCode source={source} language={language} /></div>}
        </div>
      </div>
    </div>
    {long && !partial && !reveal && <Button native size="md" className="w-full rounded-none border-t border-hairline" aria-expanded={open}
      onClick={() => {
        remember({ wrap, open: !open });
        setOpen(!open);
        if (open) {
          toggle.current?.focus({ preventScroll: true });
          toggle.current?.scrollIntoView({ block: "nearest" });
        }
      }}>{open ? (en ? "Collapse" : "收起") : (en ? `Expand · ${count} lines` : `展开全文 · 共 ${count} 行`)}</Button>}
  </section>;
}

export function ReadingTable({ markdown, children, dimensions, partial }: {
  markdown: string; children: ReactNode; dimensions: string; partial?: boolean;
}) {
  const en = useEnglish();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [more, setMore] = useState(false);
  const port = useRef<HTMLElement>(null);
  const zoom = useRef<HTMLButtonElement>(null);
  const title = en ? "Table" : "表格";
  const expand = en ? "Enlarge table" : "放大表格";
  useLayoutEffect(() => {
    const el = port.current!;
    const measure = () => {
      syncScrollFocus(el);
      setWide(el.scrollWidth > el.clientWidth);
      setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 2);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, []);
  const table = <table className="w-full border-collapse text-left text-sm leading-6 tabular-nums [&_th]:whitespace-nowrap [&_th]:sticky [&_th]:top-0 [&_th]:bg-subtle [&_td]:break-normal [&_td]:border-t [&_td]:border-hairline [&_:is(th,td)]:min-w-[calc(8ch+1rem)] [&_:is(th,td)]:px-2 [&_:is(th,td)]:py-2 [&_:is(th,td)]:[overflow-wrap:anywhere]">{children}</table>;
  return <section data-reading-block="" className="overflow-hidden rounded-lg border border-hairline bg-surface">
    <div className="flex h-9 items-center gap-1 pl-3 pr-1 text-xs text-secondary">
      <span className="mr-auto">{title}　{dimensions}</span>
      {more && <span>{en ? "Scroll right →" : "向右滚动 →"}</span>}
      {wide && <Button native ref={zoom} size="icon" title={expand} aria-label={expand} onClick={() => setOpen(true)}><Expand /></Button>}
      <CopyText compact text={markdown} label={partial ? (en ? "Copy current content" : "复制当前内容") : (en ? "Copy Markdown" : "复制 Markdown")} />
    </div>
    <section ref={port} aria-label={title} className="overflow-x-auto">{table}</section>
    <Dialog size="xl" open={open} onOpenChange={setOpen} title={title} closeLabel={en ? "Close" : "关闭"} finalFocus={() => zoom.current}>
      <div className="max-h-[70vh] overflow-auto" ref={el => {
        if (el && port.current) {
          el.scrollLeft = port.current.scrollLeft;
          syncScrollFocus(el);
        }
      }}>{table}</div>
    </Dialog>
  </section>;
}
