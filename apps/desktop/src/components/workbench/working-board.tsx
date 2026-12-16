import type { BoardBlock, BoardView, ThreadSegment } from "@workloom/contracts";
import { BookOpen, ChevronDown, ChevronRight, X } from "lucide-react";
import { type ComponentProps, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { DelegationWorkbench } from "./delegation-workbench";

type Source = BoardBlock["sources"][number];
type BoardProps = {
  view: BoardView | "loading" | "error";
  retry: () => void;
  readSource: (source: Source) => Promise<ThreadSegment>;
};

export function WorkingBoardWorkbench({ board, ...workbench }: Omit<ComponentProps<typeof DelegationWorkbench>, "board"> & {
  board: BoardProps;
}) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    if (!open && restore.current) {
      trigger.current?.focus();
      restore.current = false;
    }
  }, [open]);

  return <DelegationWorkbench {...workbench} board={{
    close: () => setOpen(false),
    entry: compact => <div className={compact ? "" : "border-b border-hairline p-2"}>
      <Button ref={trigger} id="board-open" size="sm" aria-expanded={open}
        className={compact ? "" : "h-8 w-full justify-start gap-2 text-[13px] text-primary"}
        onClick={() => setOpen(true)}>
        <BookOpen aria-hidden="true" />{t(compact ? "boardShort" : "boardTitle")}
        {!compact && <ChevronRight aria-hidden="true" className="ml-auto size-3.5 text-secondary" />}
      </Button>
    </div>,
    panel: open && <BoardReader {...board} onClose={() => { restore.current = true; setOpen(false); }} />,
  }} />;
}

const labels = {
  decision: "boardDecision", proposal: "boardProposal", counterexample: "boardCounterexample",
  question: "boardQuestion", note: "boardNote",
} as const;

function BoardDocument({ view, readSource }: Pick<BoardProps, "readSource"> & { view: BoardView }) {
  const { t } = useTranslation("workbench");
  const current = (block: BoardBlock) => block.kind === "decision" && !block.superseded;
  const blocks = [...view.blocks].sort((a, b) => Number(current(b)) - Number(current(a)));
  if (!blocks.length) return <div className="space-y-2 py-8">
    <h3 className="font-semibold">{t("boardEmpty")}</h3>
    <p className="text-sm text-secondary">{t("boardEmptyHint")}</p>
  </div>;

  return <article className="space-y-8 [overflow-wrap:anywhere]">
    {blocks.map(block => <section key={block.blockId}>
      <p className={cn("mb-1.5 text-xs font-medium", current(block) ? "text-sage" : "text-secondary")}>
        {t(block.superseded ? "boardPrevious" : labels[block.kind])}
      </p>
      <h3 data-i18n-preserve className={cn("mb-2 font-semibold", current(block) ? "text-xl" : "text-base", block.superseded && "text-secondary")}>{block.title}</h3>
      <div data-i18n-preserve className={cn("space-y-2 text-[15px] leading-7 [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3",
        "[&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_pre]:whitespace-pre-wrap",
        "[&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:w-full [&_td]:p-1",
        !current(block) && "text-secondary")}>
        <Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
          h1: "h4", h2: "h4", h3: "h4", h4: "h4", h5: "h4", h6: "h4",
          a: ({ children }) => <span>{children}</span>, img: ({ alt }) => <span>{alt}</span>, input: ({ checked }) => checked ? "☑" : "☐",
        }}>{block.markdown}</Markdown>
      </div>
      <References block={block} readSource={readSource} />
    </section>)}
  </article>;
}

function sourceKey({ threadId, inputId, acceptedSeq }: Source) {
  return JSON.stringify([threadId, inputId, acceptedSeq]);
}

function References({ block, readSource }: Pick<BoardProps, "readSource"> & { block: BoardBlock }) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [changed, setChanged] = useState(false);
  // A projection may revoke a single input without changing the block revision.
  const allowed = expanded.filter(key => block.sources.some(source => sourceKey(source) === key));
  if (allowed.length !== expanded.length) {
    setExpanded(allowed);
    setChanged(true);
  }

  if (!block.sources.length && !changed) return null;
  return <div tabIndex={-1} className="mt-1.5 space-y-1">
    {block.sources.map((source, index) => {
      const key = sourceKey(source);
      const open = expanded.includes(key);
      return <Reference key={key} block={block} source={source} readSource={readSource}
        label={block.sources.length > 1 ? t("boardSource") + " " + (index + 1) : t("boardSource")}
        open={open} toggle={() => {
          setChanged(false);
          setExpanded(open ? expanded.filter(item => item !== key) : [...expanded, key]);
        }} />;
    })}
    {changed && <output className="text-sm text-secondary">{t("boardChanged")}</output>}
  </div>;
}

type ReferenceProps = Pick<BoardProps, "readSource"> & {
  block: BoardBlock; source: Source; label: string; open: boolean; toggle: () => void;
};

function Reference({ block, source, label, open, toggle, readSource }: ReferenceProps) {
  const { t } = useTranslation("workbench");
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const reveal = useRef<{ before: number; after: number }>(undefined);
  useLayoutEffect(() => {
    const row = container.current;
    return () => {
      if (row?.contains(document.activeElement)) row.parentElement?.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const row = container.current;
    const scroller = row?.closest<HTMLElement>("[data-board-document]");
    if (!open || !row || !scroller) return;
    // Only reveal the quote while the reader is still at its trigger. Leave room for the paragraph.
    const observer = new ResizeObserver(() => {
      if (document.activeElement !== button.current) return;
      const bounds = row.getBoundingClientRect();
      const viewport = scroller.getBoundingClientRect();
      if (bounds.top < viewport.top || bounds.top >= viewport.bottom) return;
      const bottom = Math.min(bounds.bottom + 16, bounds.top + viewport.height / 2);
      if (bottom <= viewport.bottom) return;
      const before = reveal.current?.after === scroller.scrollTop ? reveal.current.before : scroller.scrollTop;
      scroller.scrollTop += bottom - viewport.bottom;
      reveal.current = { before, after: scroller.scrollTop };
    });
    observer.observe(row);
    return () => {
      observer.disconnect();
      if (scroller.scrollTop === reveal.current?.after) scroller.scrollTop = reveal.current.before;
      reveal.current = undefined;
    };
  }, [open]);

  return <div ref={container}>
    <Button size="sm" ref={button} data-board-source={block.blockId} className="-ml-2 h-8 text-[13px]"
      aria-expanded={open} aria-controls={id} onClick={toggle}
      aria-label={label + " · " + block.title + " · " + t("boardPosition", { seq: source.acceptedSeq })}>
      {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}{label}
    </Button>
    <div id={id} hidden={!open} aria-live="polite">
      {open && <Original source={source} readSource={readSource} onRetry={() => button.current?.focus({ preventScroll: true })} />}
    </div>
  </div>;
}

function Original({ source, readSource, onRetry }: Pick<BoardProps, "readSource"> & { source: Source; onRetry: () => void }) {
  const { t } = useTranslation("workbench");
  const [attempt, setAttempt] = useState(0);
  const [original, setOriginal] = useState<{ prompt: string; user: boolean } | "failed" | "unavailable">();
  const { threadId, inputId, acceptedSeq } = source;
  useEffect(() => {
    let active = true;
    void readSource({ threadId, inputId, acceptedSeq }).then(page => {
      if (!active) return;
      if (!("view" in page) || page.view !== "input" || page.threadId !== threadId) return setOriginal("unavailable");
      const input = [page.first, ...page.supplements].find(item => item.inputId === inputId && item.acceptedSeq === acceptedSeq);
      const prompt = page.inputs.find(item => item.inputId === input?.inputId)?.prompt;
      setOriginal(input && prompt ? { prompt, user: input.sourceKind === "user" } : "unavailable");
    }, () => { if (active) setOriginal("failed"); });
    return () => { active = false; };
  }, [threadId, inputId, acceptedSeq, readSource, attempt]);

  if (original === "failed") return <div className="flex flex-wrap items-center gap-2 text-sm text-secondary">
    {t("boardSourceFailed")}
    <Button size="sm" variant="secondary" onClick={() => {
      onRetry();
      setOriginal(undefined);
      setAttempt(value => value + 1);
    }}>{t("delegationResultRetry")}</Button>
  </div>;
  if (!original || original === "unavailable") return <p className="text-sm text-secondary">
    {t(original ? "boardUnavailable" : "boardReading")}
  </p>;
  return <blockquote className="mt-1 border-l-2 border-strong pl-3">
    <p className="mb-1 text-xs text-secondary">{t(original.user ? "boardUser" : "boardInput")}</p>
    <p data-i18n-preserve className="whitespace-pre-wrap text-sm leading-6">{original.prompt}</p>
  </blockquote>;
}

function BoardReader({ view, retry, readSource, onClose }: BoardProps & { onClose: () => void }) {
  const { t } = useTranslation("workbench");
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { close.current?.focus(); }, []);
  useLayoutEffect(() => {
    const node = panel.current;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.stopPropagation();
      onClose();
    }
    node?.addEventListener("keydown", onKey);
    return () => node?.removeEventListener("keydown", onKey);
  }, [onClose]);

  return <aside ref={panel} aria-label={t("boardTitle")} className="flex h-full min-w-0 flex-col bg-canvas">
    <header className="flex min-h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
      <h2 className="text-sm font-semibold">{t("boardTitle")}</h2>
      <Button ref={close} size="icon" id="board-close" aria-label={t("boardClose")} onClick={onClose}><X aria-hidden="true" /></Button>
    </header>
    <section data-board-document aria-label={t("boardTitle")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-8 sm:px-9">
      {view === "loading" ? <output className="text-sm text-secondary">{t("boardLoading")}</output>
        : view === "error" ? <div className="space-y-3 text-sm">
          <p role="alert">{t("boardFailed")}</p>
          <Button id="board-retry" variant="secondary" onClick={() => { close.current?.focus(); retry(); }}>{t("delegationResultRetry")}</Button>
        </div> : <BoardDocument view={view} readSource={readSource} />}
    </section>
  </aside>;
}
