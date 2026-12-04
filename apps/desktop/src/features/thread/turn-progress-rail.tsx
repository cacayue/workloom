import { useTranslation } from "react-i18next";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";

export function TurnProgressRail({ turns, active, onSelect }: { turns: readonly {runId: string; summary: string}[]; active: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation("workbench");
  return <nav aria-label={t("streamTurns")} className="flex flex-col">{turns.map(({runId, summary}) =>
    <Button key={runId} size="icon" title={summary} aria-label={summary} aria-current={active === runId ? "location" : undefined}
      onClick={() => onSelect(runId)} onKeyDown={event => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const next = event.key === "ArrowDown" ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
        if (next instanceof HTMLButtonElement) { next.focus(); next.click(); }
      }}><span aria-hidden="true" className={active === runId ? "h-1 w-5 rounded-full bg-ink" : "h-0.5 w-3.5 rounded-full bg-muted/80 transition-colors hover:bg-primary"} /></Button>)}</nav>;
}

export function ReturnToBottom({ unread, onReturn }: { unread: boolean; onReturn: () => void }) {
  const { t } = useTranslation("workbench");
  return <Button variant="ink" onClick={onReturn}><ArrowDown />{unread && t("streamUnread")}{t("streamBottom")}</Button>;
}
