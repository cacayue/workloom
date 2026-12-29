import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ThreadToolCall } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CopyText } from "./code-block";
import { ReadingSelection } from "./reply-selection";

function Transcript({ title, text, copyLabel, match }: {
  title: string;
  text: string;
  copyLabel: string;
  match?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  const viewport = useRef<HTMLPreElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const box = viewport.current!;
    const observer = new ResizeObserver(() => setScrollable(box.scrollHeight > box.clientHeight));
    observer.observe(box);
    observer.observe(box.firstElementChild!);
    return () => observer.disconnect();
  }, []);
  const index = scrollable && match ? text.lastIndexOf(match) : -1;

  function locate() {
    const box = viewport.current;
    const node = box?.firstElementChild?.firstChild;
    if (!box || !(node instanceof Text) || index < 0) return;
    // Scroll to the literal diagnostic without replacing the text or the user's selection.
    const range = document.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    box.focus({ preventScroll: true });
    box.scrollTop += range.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  return <div className="space-y-0.5">
    <div className="flex flex-wrap items-center gap-x-1 text-secondary">
      <span className="mr-auto">{title}</span>
      {index >= 0 && <Button size="xs" onClick={locate}>{t("processLocateOutput")}</Button>}
      <CopyText text={text} label={copyLabel} />
    </div>
    <ReadingSelection body={viewport} transcript={text}>
      <pre ref={viewport} data-i18n-preserve role={scrollable ? "region" : undefined}
        aria-label={scrollable ? title : undefined} tabIndex={scrollable ? 0 : undefined}
        className="max-h-[min(14rem,max(1lh,100cqh))] scroll-my-1 overflow-auto rounded-sm whitespace-pre-wrap font-mono-code text-xs text-primary [overflow-wrap:anywhere] focus-visible:outline-1 focus-visible:outline-offset-1">
        <span className="block">{text}</span>
      </pre>
    </ReadingSelection>
  </div>;
}

export function CommandReading({ detail, status }: {
  detail: NonNullable<ThreadToolCall["detail"]>;
  status: ThreadToolCall["status"];
}) {
  const { t } = useTranslation("workbench");
  const { command, output, outputTruncated, exitCode, errorSummary } = detail;
  return <>
    {command && <Transcript title={t("reviewToolCommand")} text={command} copyLabel={t("processCopyCommand")} />}
    {(errorSummary || exitCode !== undefined) && <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
      {errorSummary && <p className="min-w-0 text-danger [overflow-wrap:anywhere]">
        {t("processErrorSummary")}: <span data-i18n-preserve>{errorSummary}</span>
      </p>}
      {exitCode !== undefined && <p className={cn("shrink-0 tabular-nums", exitCode !== 0 ? "text-danger" : "text-muted")}>
        {t("exitCode", { code: exitCode })}
      </p>}
    </div>}
    {output === "" && status !== "running" && <p className="text-muted">{t("processNoOutput")}</p>}
    {output && <Transcript title={t(outputTruncated ? "processOutputTail" : "reviewOutput")}
      text={output} copyLabel={t(outputTruncated ? "processCopyTail" : "processCopyOutput")} match={errorSummary} />}
  </>;
}
