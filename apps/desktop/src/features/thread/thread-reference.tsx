import type { KeyboardEventHandler } from "react";
import type { ThreadReferenceResult } from "@workloom/contracts";
import { Archive, ArrowUpRight, Check, CircleAlert, Link2, MessageSquare, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

export function CopyThreadReference({ state, onCopy }: {
  state: "idle" | "copied" | "failed";
  onCopy: () => void;
}) {
  const { t } = useTranslation("workbench");
  const Icon = state === "copied" ? Check : state === "failed" ? CircleAlert : Link2;
  return <Button size="sm" variant={state === "copied" ? "outline" : "ghost"} onClick={onCopy}
    className={cn(state === "failed" && "text-danger", state === "copied" && "border-strong bg-subtle text-primary")}>
    <Icon aria-hidden="true" className={cn(state === "copied" && "text-success")} />
    <span aria-live="polite">{t(state === "copied" ? "referenceCopied" : state === "failed" ? "referenceRetry" : "referenceCopy")}</span>
  </Button>;
}

interface LinkProps {
  reference: ThreadReferenceResult;
  onOpen: (threadId: string) => void;
}

export function ThreadReferenceLink({ reference, onOpen, inline = true, onKeyDown }: LinkProps & { inline?: boolean; onKeyDown?: KeyboardEventHandler<HTMLButtonElement> }) {
  const { t } = useTranslation("workbench");
  if (reference.status === "unavailable") {
    return <Button size="xs" disabled className="disabled:opacity-100">
      <CircleAlert className="size-3.5" aria-hidden="true" />{t("referenceUnavailable")}
    </Button>;
  }
  const { title, threadId, status } = reference;
  const state = t(status === "archived" ? "referenceArchived" : status === "settled" ? "settled" : "referenceActive");
  const Icon = status === "archived" ? Archive : MessageSquare;
  return <Tooltip side="top" className="max-w-[min(22rem,90vw)] break-words"
    content={<span className="min-w-0 [overflow-wrap:anywhere]">{title} · {state} · {t("referenceReadonly")}</span>}>
    <Button size="xs" className={cn("min-w-0 max-w-full shrink text-primary", inline && "align-middle hover:underline")}
      onKeyDown={onKeyDown} onClick={() => onOpen(threadId)}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
      <span className="truncate">{title}</span>
      {status !== "active" && <span className="shrink-0 text-secondary">{state}</span>}
      {inline && <ArrowUpRight aria-hidden="true" className="size-3 shrink-0" />}
    </Button>
  </Tooltip>;
}

export function ThreadReferenceChip({ reference, onOpen, onRemove }: LinkProps & { onRemove: () => void }) {
  const { t } = useTranslation("workbench");
  const title = reference.status === "unavailable" ? t("referenceUnavailable") : reference.title;
  const remove = t("referenceRemove", { title });
  const removeByKey: KeyboardEventHandler<HTMLButtonElement> = event => {
    if (event.key !== "Backspace" && event.key !== "Delete") return;
    event.preventDefault();
    event.stopPropagation();
    onRemove();
  };
  return <span contentEditable={false} className="inline-flex max-w-[min(18rem,100%)] items-center rounded-md border border-hairline bg-canvas align-middle select-none hover:bg-hover">
    <ThreadReferenceLink reference={reference} onOpen={onOpen} inline={false} onKeyDown={removeByKey} />
    <Tooltip side="top" content={remove} shortcut="⌫" className="max-w-[90vw] [overflow-wrap:anywhere]">
      <Button size="iconSm" aria-label={remove} onKeyDown={removeByKey} onClick={onRemove}><X aria-hidden="true" className="size-3.5" /></Button>
    </Tooltip>
  </span>;
}
