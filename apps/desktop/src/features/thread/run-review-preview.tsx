import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ChartNoAxesColumn, FileDiff, X } from "lucide-react";
import type { PendingRequest, RunDiffSummary } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { RunReviewDetail, RunReviewOverview, RunReviewSummary, type ReviewTurn } from "./run-review-tab";
import type { ReviewWindow } from "./run-insight-model";
import { TurnDiffTreeCard } from "./turn-diff-tree-card";
import { RuntimeRequestView } from "./runtime-request-card";

export type PreviewTurn = ReviewTurn & {
  answer: string;
  patches: ReadonlyMap<string, string>;
  changes?: RunDiffSummary | undefined;
};

function Message({ turn, open, openDiff, cardRef }: {
  turn: PreviewTurn; open: (button: HTMLButtonElement) => void;
  openDiff: (file: string, button: HTMLButtonElement) => void;
  cardRef: (button: HTMLButtonElement | null) => void;
}) {
  const { t } = useTranslation("workbench");
  const { question, answer, changes } = turn;
  return <article className="space-y-4">
        <p className="ml-auto w-fit max-w-full break-words rounded-xl bg-subtle px-4 py-3">{question}</p>
        <p className="whitespace-pre-wrap break-words">{turn.run.status === "queued" ? t("queued") : answer}</p>
        <div className="flex flex-wrap items-start gap-x-5 gap-y-2 empty:hidden">
          {changes && <TurnDiffTreeCard summary={changes} onOpenDiff={button => openDiff("", button)} onSelectFile={openDiff} />}
          <RunReviewSummary turn={turn} onOpen={open} buttonRef={cardRef} />
        </div>
  </article>;
}

type View = "thread" | "run";
type Props = {
  initialIndex?: number; turns: PreviewTurn[]; initial: View | null; title: string;
  window?: ReviewWindow | null; partial?: boolean; contextRecords?: ReactNode; request?: PendingRequest | undefined;
};

export function RunReviewPreview({ turns, initial, initialIndex, title, window, partial, contextRecords, request }: Props) {
  const { t } = useTranslation("workbench");
  const [active, setActive] = useState<View | "diff" | null>(initial);
  const [chosen, setSelected] = useState(initialIndex ?? (initial === "run" ? turns.length - 1 : undefined));
  const selected = chosen ?? turns.length - 1;
  const [path, setPath] = useState("");
  const cards = useRef(new Map<number, HTMLButtonElement>());
  const back = useRef<HTMLButtonElement>(null);
  const originalRequest = useRef<HTMLElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const locatingRequest = useRef(false);
  const opened = active !== null;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (active === "run") cards.current.get(selected)?.scrollIntoView({ block: "nearest" });
  }, [selected, active]);
  const turn = turns[selected]!;
  const patches = turn.patches;
  useEffect(() => {
    if (opened && !wasOpen.current) back.current?.focus();
    if (!opened && wasOpen.current) {
      const destination = locatingRequest.current ? originalRequest.current : origin.current;
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: "nearest" });
      locatingRequest.current = false;
    }
    wasOpen.current = opened;
  }, [opened]);
  const choose = (index: number) => {
    setSelected(index);
    origin.current = cards.current.get(index) ?? null;
    setActive("run");
    back.current?.focus();
  };
  const close = () => {
    if (!origin.current) origin.current = cards.current.get(selected) ?? null;
    setActive(null);
  };
  return <main className="relative flex h-dvh bg-canvas text-body text-primary">
    <h1 className="sr-only">{title}</h1>
    <section className={opened ? "hidden min-w-0 flex-1 flex-col lg:flex" : "flex min-w-0 flex-1 flex-col"}>
      <header className="flex items-center gap-3 border-b border-hairline px-4 py-2">
        <p aria-hidden="true" className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <Button data-insights="" onClick={event => { origin.current = event.currentTarget; setActive("thread"); }}>
          <ChartNoAxesColumn />{t("reviewTitle")}
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[800px] space-y-10 px-5 py-7">
          {turns.map((item, index) => <Message key={item.run.id} turn={item}
            cardRef={node => { if (node) cards.current.set(index, node); else cards.current.delete(index); }}
            open={() => choose(index)} openDiff={(file, button) => {
              origin.current = button; setPath(file); setSelected(index); setActive("diff");
            }} />)}
          {request && <section ref={originalRequest} tabIndex={-1} aria-label="原操作" data-original-request="">
            <RuntimeRequestView request={request} />
          </section>}
        </div>
      </div>
    </section>
    {opened && <aside aria-label="检查器" className="flex w-full min-w-0 flex-col border-l border-hairline bg-surface lg:w-[440px]">
      <header className="flex items-center gap-1 border-b border-hairline p-2">
        <h2 className="flex items-center gap-2 rounded-md bg-subtle px-3 py-1.5 font-medium">
          {active === "diff" ? <><FileDiff className="size-4" />文件差异</> : <><ChartNoAxesColumn className="size-4" />{t("reviewTitle")}</>}
        </h2>
        <Button ref={back} data-back="" className="ml-auto" onClick={close}><ArrowLeft />{t("reviewBackMessage")}</Button>
        <Button size="iconSm" aria-label="关闭检查器" onClick={close}><X /></Button>
      </header>
      {active !== "diff" && <div className="px-5 pt-4">
        <SegmentedControl<View> fullWidth aria-label={t("reviewScope")} value={active} onValueChange={view => {
          origin.current = cards.current.get(selected) ?? null; setActive(view);
          if (view === "run") setSelected(selected);
        }} options={[{ value: "thread", label: t("reviewThread") }, { value: "run", label: t("reviewRun") }]} />
      </div>}
      <div key={active + selected} className="min-h-0 flex-1 overflow-auto p-5">
        {active === "thread" && <RunReviewOverview turns={turns} selected={chosen} choose={choose} window={window} contextRecords={contextRecords} partial={partial} />}
        {active === "run" && <RunReviewDetail turn={turn} previous={turns[selected - 1]?.composition}
          onLocate={request ? () => { locatingRequest.current = true; close(); } : undefined} />}
        {active === "diff" && Array.from(patches, ([file, patch]) => (!path || file === path) &&
          <details key={file} open className="border-t border-hairline py-3"><summary className="cursor-pointer marker:text-secondary break-all">{file}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all bg-subtle p-3 text-meta">{patch}</pre></details>)}
      </div>
    </aside>}
  </main>;
}
