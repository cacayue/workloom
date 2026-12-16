import type { BoardBlock, BoardView, DelegationMemberSummary, ThreadInput, ThreadSegment } from "@workloom/contracts";
import { BookOpen, ChevronRight, X } from "lucide-react";
import { type ComponentProps, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { DelegationWorkbench } from "./delegation-workbench";

type Source = BoardBlock["sources"][number];
type SourceProps = {
  inputTimes: readonly Pick<ThreadInput, "threadId" | "id" | "createdAt">[];
  readSource: (source: Source) => Promise<ThreadSegment>;
};
type BoardProps = SourceProps & {
  parentThreadId: string;
  view: BoardView | "loading" | "error";
  retry: () => void;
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
    panel: open && <BoardReader {...board} members={workbench.members ?? []} onClose={() => { restore.current = true; setOpen(false); }} />,
  }} />;
}

const labels = {
  decision: "boardDecision", proposal: "boardProposal", counterexample: "boardCounterexample",
  question: "boardQuestion", note: "boardNote",
} as const;

type Directory = { parentThreadId: string; members: readonly DelegationMemberSummary[] };

function useBoardNames({ parentThreadId, members }: Directory) {
  const { t } = useTranslation("workbench");
  const names = new Map<string, string>();
  const directory = members.filter(member => member.parentThreadId === parentThreadId);
  for (const member of directory) {
    const name = member.displayName.trim();
    const roleOnly = !member.tasks.some(task => task.title?.trim()) && member.tasks.some(task => task.role?.trim() === name);
    if (!name || roleOnly || name === member.latestHandle || name === member.childThreadId) continue;
    const matches = directory.filter(other => other.displayName.trim() === name)
      .sort((a, b) => a.childThreadId.localeCompare(b.childThreadId));
    // The task role can distinguish two known members, never identify an author by itself.
    const role = member.tasks.at(-1)?.role?.trim();
    const detail = role && matches.every(other => other === member || other.tasks.at(-1)?.role?.trim() !== role)
      ? role : matches.indexOf(member) + 1;
    names.set(member.childThreadId, matches.length === 1 ? name : t("boardNamesake", { name, detail }));
  }
  return {
    byline(threadId: string) {
      const name = threadId === parentThreadId ? t("boardMain") : names.get(threadId);
      return name ? t("boardBy", { name }) : t("boardUnknown");
    },
    chat(threadId: string) {
      if (threadId === parentThreadId) return t("boardMainChat");
      const name = names.get(threadId);
      return name ? t("boardMemberChat", { name }) : t("boardUnknownChat");
    },
  };
}

const disclosure = cn(
  "group/disclosure flex min-h-8 w-fit max-w-full cursor-pointer items-start gap-2 py-1.5 text-left text-[13px] leading-5 text-secondary",
  "hover:[&>span]:text-primary/85 focus-visible:outline-transparent focus-visible:[&>span]:text-primary",
);
const arrow = cn(
  "mt-1 size-3 shrink-0 rounded-full group-aria-expanded/disclosure:rotate-90",
  "group-focus-visible/disclosure:outline-2 group-focus-visible/disclosure:outline-offset-2 group-focus-visible/disclosure:outline-sage",
);

function BoardDocument({ view, readSource, inputTimes, ...directory }: Directory & SourceProps & { view: BoardView }) {
  const { t } = useTranslation("workbench");
  const names = useBoardNames(directory);
  const current = (block: BoardBlock) => block.kind === "decision" && !block.superseded;
  const blocks = [...view.blocks].sort((a, b) => Number(current(b)) - Number(current(a)));
  if (!blocks.length) return <div className="space-y-2 py-8">
    <h3 className="font-semibold">{t("boardEmpty")}</h3>
    <p className="text-sm text-secondary">{t("boardEmptyHint")}</p>
  </div>;

  return <article className="space-y-5 [overflow-wrap:anywhere]">
    {blocks.map(block => {
      const content = <>
        <div data-i18n-preserve className={cn("space-y-2 text-[15px] leading-7 [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3",
          "[&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_pre]:whitespace-pre-wrap",
          "[&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:w-full [&_td]:p-1",
          block.superseded && "text-secondary")}>
          <Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
            h1: "h4", h2: "h4", h3: "h4", h4: "h4", h5: "h4", h6: "h4",
            a: ({ children }) => <span>{children}</span>, img: ({ alt }) => <span>{alt}</span>, input: ({ checked }) => checked ? "☑" : "☐",
          }}>{block.markdown}</Markdown>
        </div>
        <References block={block} names={names} inputTimes={inputTimes} readSource={readSource} />
      </>;
      if (block.superseded) return <details key={block.blockId} className="group/old text-secondary">
        <summary className={cn(disclosure, "list-none")}>
          <ChevronRight className={cn(arrow, "group-open/old:rotate-90")} aria-hidden="true" />
          <span>{t("boardPrevious")} · <span data-i18n-preserve>{block.title}</span></span>
        </summary>
        <div className="pt-1 pl-5">{content}</div>
      </details>;
      return <section key={block.blockId}>
        <p className={cn("mb-1 text-[13px] font-medium", current(block) ? "text-sage" : "text-secondary")}>
          {t(labels[block.kind])}
        </p>
        <h3 data-i18n-preserve className={cn("mb-1.5 font-semibold", current(block) ? "text-xl" : "text-base")}>{block.title}</h3>
        {content}
      </section>;
    })}
  </article>;
}

function sourceKey({ threadId, inputId, acceptedSeq }: Source) {
  return JSON.stringify([threadId, inputId, acceptedSeq]);
}

function References({ block, readSource, inputTimes, names }: SourceProps & {
  block: BoardBlock; names: ReturnType<typeof useBoardNames>;
}) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [changed, setChanged] = useState(false);
  // A projection may revoke a single input without changing the block revision.
  const allowed = expanded.filter(key => block.sources.some(source => sourceKey(source) === key));
  if (allowed.length !== expanded.length) {
    setExpanded(allowed);
    setChanged(true);
  }

  return <div className="mt-1.5 flex flex-wrap items-start gap-x-3">
    <span data-i18n-preserve className="max-w-full py-1.5 text-[13px] leading-5 text-secondary">{names.byline(block.authorThreadId)}</span>
    <div tabIndex={-1} className="min-w-[min(100%,13rem)] max-w-full grow basis-max">
      {block.sources.map((source, index) => {
        const key = sourceKey(source);
        const open = expanded.includes(key);
        const chat = names.chat(source.threadId);
        const sameChat = block.sources.some(other => other !== source && other.threadId === source.threadId);
        const label = sameChat ? t("boardQuote", { chat, number: index + 1 }) : chat;
        const time = open ? inputTimes.find(input => input.threadId === source.threadId && input.id === source.inputId) : undefined;
        return <Reference key={key} block={block} source={source} readSource={readSource}
          label={label} createdAt={time?.createdAt}
          open={open} toggle={() => {
            setChanged(false);
            setExpanded(open ? expanded.filter(item => item !== key) : [...expanded, key]);
          }} />;
      })}
      {changed && <output className="block text-sm text-secondary">{t("boardChanged")}</output>}
    </div>
  </div>;
}

type ReferenceProps = Pick<BoardProps, "readSource"> & {
  block: BoardBlock; source: Source; label: string; createdAt: string | undefined;
  open: boolean; toggle: () => void;
};

function Reference({ block, source, label, createdAt, open, toggle, readSource }: ReferenceProps) {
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
    <button type="button" ref={button} data-board-source={block.blockId} className={disclosure}
      aria-expanded={open} aria-controls={id} onClick={toggle} aria-label={t("boardSource") + label + " · " + block.title}>
      <ChevronRight className={arrow} aria-hidden="true" />
      <span data-i18n-preserve className="break-all text-balance">{label}</span>
    </button>
    <div id={id} hidden={!open} aria-live="polite" className="ml-[5px] border-l-2 border-hairline pl-[13px] [contain:inline-size]">
      {open && <Original source={source} createdAt={createdAt} readSource={readSource} onRetry={() => button.current?.focus({ preventScroll: true })} />}
    </div>
  </div>;
}

const inputKinds = {
  user: "boardUser", delegation: "boardTask", delegation_follow_up: "boardFollowUp",
  continuation: "boardContinuation", delegation_result: "boardResult",
} as const;

type OriginalProps = Pick<ReferenceProps, "source" | "createdAt" | "readSource"> & { onRetry: () => void };

function Original({ source, createdAt, readSource, onRetry }: OriginalProps) {
  const { t, i18n } = useTranslation("workbench");
  const [attempt, setAttempt] = useState(0);
  type Kind = typeof inputKinds[keyof typeof inputKinds] | "boardSupplement";
  const [original, setOriginal] = useState<{ prompt: string; kind: Kind } | "failed" | "unavailable">();
  const { threadId, inputId, acceptedSeq } = source;
  useEffect(() => {
    let active = true;
    void readSource({ threadId, inputId, acceptedSeq }).then(page => {
      if (!active) return;
      if (!("view" in page) || page.view !== "input" || page.threadId !== threadId) return setOriginal("unavailable");
      const input = [page.first, ...page.supplements].find(item => item.inputId === inputId && item.acceptedSeq === acceptedSeq);
      const prompt = page.inputs.find(item => item.inputId === input?.inputId)?.prompt;
      if (!input || !prompt) return setOriginal("unavailable");
      const kind = input.sourceKind === "user" && input !== page.first ? "boardSupplement" : inputKinds[input.sourceKind];
      setOriginal({ prompt, kind });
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
  return <blockquote>
    <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-[13px] text-secondary">
      <span>{t(original.kind)}</span>
      {createdAt && <time dateTime={createdAt} className="font-mono-code tabular-nums"
        title={new Date(createdAt).toLocaleString(i18n.language, { dateStyle: "long", timeStyle: "long" })}>
        {new Date(createdAt).toLocaleString(i18n.language, { dateStyle: i18n.language === "en" ? "medium" : "long", timeStyle: "short" })}
      </time>}
    </p>
    <p data-i18n-preserve className="whitespace-pre-wrap text-sm leading-6">{original.prompt}</p>
  </blockquote>;
}

function BoardReader({ view, retry, readSource, inputTimes, onClose, ...directory }: BoardProps & Directory & { onClose: () => void }) {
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
        </div> : <BoardDocument {...directory} inputTimes={inputTimes} view={view} readSource={readSource} />}
    </section>
  </aside>;
}
