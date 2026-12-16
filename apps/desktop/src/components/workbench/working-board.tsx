import type { BoardBlock, BoardView, ThreadSegment } from "@workloom/contracts";
import { ArrowLeft, BookOpen, ChevronRight, MessageSquareQuote, X } from "lucide-react";
import { type ComponentProps, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { DelegationWorkbench } from "./delegation-workbench";

type Source = BoardBlock["sources"][number];
type Lookup = { blockId: string; source: Source };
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

function BoardDocument({ view, inspect }: { view: BoardView; inspect: (target: Lookup, button: HTMLButtonElement) => void }) {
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
      {block.sources.length > 0 && <div className="-ml-2 mt-1.5 flex flex-wrap gap-1">
        {block.sources.map((source, index) => <Button size="sm" key={JSON.stringify(source)} data-board-source={block.blockId}
          aria-label={t("boardSource") + " · " + block.title + " · " + t("boardPosition", { seq: source.acceptedSeq })}
          onClick={event => inspect({ blockId: block.blockId, source }, event.currentTarget)}>
          <MessageSquareQuote className="size-3.5" aria-hidden="true" />{t("boardSource")}{block.sources.length > 1 && " " + (index + 1)}
        </Button>)}
      </div>}
    </section>)}
  </article>;
}

function Original({ source, readSource }: Pick<BoardProps, "readSource"> & { source: Source }) {
  const { t } = useTranslation("workbench");
  const [original, setOriginal] = useState<{ prompt: string; user: boolean } | null>();
  useEffect(() => {
    let active = true;
    void readSource(source).then(page => {
      if (!active) return;
      if (!("view" in page) || page.view !== "input" || page.threadId !== source.threadId) return setOriginal(null);
      const input = [page.first, ...page.supplements].find(item => item.inputId === source.inputId && item.acceptedSeq === source.acceptedSeq);
      const prompt = page.inputs.find(item => item.inputId === input?.inputId)?.prompt;
      setOriginal(input && prompt ? { prompt, user: input.sourceKind === "user" } : null);
    }, () => { if (active) setOriginal(null); });
    return () => { active = false; };
  }, [source, readSource]);
  if (!original) return <output className="text-sm text-secondary">
    {t(original === undefined ? "boardReading" : "boardUnavailable")}
  </output>;
  return <article className="space-y-4 [overflow-wrap:anywhere]">
    <h3 className="text-base font-semibold">{t(original.user ? "boardUser" : "boardInput")}</h3>
    <blockquote data-i18n-preserve className="whitespace-pre-wrap border-l-2 border-strong pl-4 text-base leading-7">{original.prompt}</blockquote>
    <p className="text-xs text-secondary">{t("boardPosition", { seq: source.acceptedSeq })}</p>
  </article>;
}

function BoardReader({ view, retry, readSource, onClose }: BoardProps & { onClose: () => void }) {
  const { t } = useTranslation("workbench");
  const [target, setTarget] = useState<Lookup>();
  const [changed, setChanged] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const inspecting = typeof view !== "string" ? target : undefined;
  const block = target && typeof view !== "string" && view.blocks.find(item => item.blockId === target.blockId);
  // A new projection can remove the source even when the block revision did not change.
  if (inspecting && !(block && block.sources.some(item => item.threadId === inspecting.source.threadId &&
    item.inputId === inspecting.source.inputId && item.acceptedSeq === inspecting.source.acceptedSeq))) {
    setTarget(undefined);
    setChanged(true);
  }
  useLayoutEffect(() => {
    if (inspecting) back.current?.focus();
    else {
      const button = anchor.current;
      if (button?.isConnected) button.focus({ preventScroll: true });
      else close.current?.focus();
      anchor.current = null;
    }
  }, [inspecting]);

  useLayoutEffect(() => {
    const node = panel.current;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.stopPropagation();
      if (inspecting) setTarget(undefined);
      else onClose();
    }
    node?.addEventListener("keydown", onKey);
    return () => node?.removeEventListener("keydown", onKey);
  }, [inspecting, onClose]);

  return <aside ref={panel} aria-label={t("boardTitle")} className="flex h-full min-w-0 flex-col bg-canvas">
    <header className="flex min-h-10 shrink-0 items-center gap-2 border-b border-hairline px-4">
      {inspecting && <Button ref={back} id="board-back" size="sm" onClick={() => setTarget(undefined)}>
        <ArrowLeft aria-hidden="true" />{t("boardBack")}
      </Button>}
      <h2 className={cn("flex items-center gap-2 text-sm font-semibold", inspecting && "sr-only")}>
        <BookOpen aria-hidden="true" className="size-4" />{t(inspecting ? "boardOriginal" : "boardTitle")}
      </h2>
      <span className="ml-auto text-xs text-secondary">{!inspecting && t("boardReadOnly")}</span>
      <Button ref={close} size="icon" id="board-close" aria-label={t("boardClose")} onClick={onClose}><X aria-hidden="true" /></Button>
    </header>
    {changed && typeof view !== "string" && <output className="bg-subtle px-5 py-3 text-sm text-secondary">{t("boardChanged")}</output>}
    <section hidden={!!inspecting} aria-label={t("boardTitle")}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-8 sm:px-9">
      {view === "loading" ? <output className="text-sm text-secondary">{t("boardLoading")}</output>
        : view === "error" ? <div className="space-y-3 text-sm">
          <p role="alert">{t("boardFailed")}</p>
          <Button id="board-retry" variant="secondary" onClick={() => { close.current?.focus(); retry(); }}>{t("delegationResultRetry")}</Button>
        </div> : <BoardDocument view={view} inspect={(next, button) => {
          anchor.current = button;
          setChanged(false);
          setTarget(next);
        }} />}
    </section>
    {target && block && <section aria-label={t("boardOriginal")}
      className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-8 sm:px-9">
      <p data-i18n-preserve className="text-sm text-secondary [overflow-wrap:anywhere]">{block.title}</p>
      <Original source={target.source} readSource={readSource} />
    </section>}
  </aside>;
}
