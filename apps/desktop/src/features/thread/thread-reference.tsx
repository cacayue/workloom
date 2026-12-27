import { useContext, useState } from "react";
import { MarkdownLinks } from "./markdown-links";
import { Button } from "@/components/ui/button";
import { copyThreadReference } from "./reference-clipboard";
import { threadMarkdown, type ThreadSummary, type ThreadReferenceResult } from "@workloom/contracts";
import { Archive, CircleAlert, MessageSquare, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

export function CopyThreadReference({ thread, projectName }: { thread: ThreadSummary; projectName: string | undefined }) {
  const { t } = useTranslation("workbench");
  const [feedback, setFeedback] = useState<"attCopied" | "attCopyFailed">();
  return <Button size="xs" onBlur={() => setFeedback(undefined)}
    onClick={() => void copyThreadReference(thread, thread.projectId ? projectName : t("freeReference"))
      .then(() => setFeedback("attCopied"), () => setFeedback("attCopyFailed"))}>
    {t(feedback ?? "copyThreadRef")}
  </Button>;
}

export function ThreadReferenceLink({ reference, onOpen, showCutoff = true }: {
  showCutoff?: boolean;
  reference: ThreadReferenceResult;
  onOpen: (threadId: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const [feedback, setFeedback] = useState<"referenceReady" | "attCopyFailed">();
  const { projectHint } = useContext(MarkdownLinks);
  if (reference.status === "unavailable") {
    return (
      <span className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded bg-danger/10 px-1 py-px align-baseline text-[13px]/5 font-medium text-danger line-through select-none">
        <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("referenceUnavailable")}</span>
      </span>
    );
  }
  const { title, threadId, status } = reference;
  const label = reference.projectName === undefined ? title : [reference.projectName ?? t("freeReference"), title].join(" · ");
  const displayLabel = [projectHint?.(threadId), label].filter(Boolean).join(" · ");
  const until = showCutoff && reference.grantedAt && t("referenceUntil", { time: new Date(reference.grantedAt).toLocaleString() });
  const Icon = status === "archived" ? Archive : MessageSquare;
  const state = status === "archived" ? t("referenceArchived") : status === "settled" ? t("settled") : t("referenceActive");
  return (
    <>
    <Tooltip side="top" className="max-w-[min(22rem,90vw)] break-words" content={[displayLabel, state, t("referenceReadonly"), until].filter(Boolean).join(" · ")}>
      <button
        type="button"
        onClick={() => onOpen(threadId)}
        className={cn(
          "mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded bg-accent/10 px-1 py-px align-baseline text-[13px]/5 font-medium text-accent transition-colors hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-accent",
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{displayLabel}</span>
        {status === "archived" && <span className="shrink-0 text-[11px] font-normal text-secondary">· {t("referenceArchived")}</span>}
      </button>
    </Tooltip>
    {until && <Tooltip content={t(feedback ?? "renewReference")}>
      <button type="button" aria-label={t("renewReference")} className="inline-flex items-center align-middle text-secondary hover:text-accent"
        onBlur={() => setFeedback(undefined)}
        onClick={() => void navigator.clipboard.writeText(threadMarkdown({ threadId, title: label }))
          .then(() => setFeedback("referenceReady"), () => setFeedback("attCopyFailed"))}>
        <RefreshCw className="size-3.5" aria-hidden="true" />
      </button>
    </Tooltip>}
    </>
  );
}
