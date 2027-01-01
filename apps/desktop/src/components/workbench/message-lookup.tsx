import { useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { useMessageSources, type MessageSource, type SourceRound } from "./message-sources";

export function SourceText({ source, term }: { source: SourceRound; term: string }) {
  const { t } = useTranslation("workbench");
  return <article className="space-y-4 text-sm leading-relaxed wrap-anywhere">
    <p className="text-xs text-secondary">{source.project} · {source.title}</p>
    {source.messages.map((message, index) => {
      const start = term ? message.text.toLowerCase().indexOf(term.toLowerCase()) : -1;
      return <section key={index + ":" + message.messageId} className="space-y-1">
        <h3 className="text-xs font-medium text-secondary">{t(message.role === "user" ? "lookupUser" : "lookupAssistant")}</h3>
        <p className="whitespace-pre-wrap">{start < 0 ? message.text : <>
          {message.text.slice(0, start)}<mark className="rounded-sm bg-amber/20 text-primary">{message.text.slice(start, start + term.length)}</mark>{message.text.slice(start + term.length)}
        </>}</p>
      </section>;
    })}
  </article>;
}

type LookupProps = { sources: readonly MessageSource[]; term: string; dismiss: (() => void) | undefined };

export function MessageLookup(props: LookupProps) {
  const { t } = useTranslation("workbench");
  const [open, show] = useState(false);
  return <div className="space-y-2 px-2 py-2 text-xs text-secondary">
    <p>{t("noMatches")}</p>
    <Button size="sm" variant="outline" onClick={() => show(true)}><Search className="size-3.5" />{t("lookupAction")}</Button>
    {open && <LookupDialog {...props} close={() => show(false)} />}
  </div>;
}

function LookupDialog({ sources, term, dismiss, close }: LookupProps & { close: () => void }) {
  const { t } = useTranslation("workbench");
  const [selected, select] = useState<string>();
  const query = useMessageSources(sources, term);
  const hits = query.data?.results ?? [];
  const current = hits.find(source => source.key === selected);
  return <Dialog size="md" open onOpenChange={value => {
    if (value) return;
    close();
    dismiss?.();
    // Release the modal before the next keystroke, without waiting for its exit animation.
    queueMicrotask(() => document.getElementById("message-input")?.focus());
  }} title={t(current ? "lookupRound" : "lookupAction")} closeLabel={t("lookupReturn")} finalFocus={false}
    description={t(current ? "lookupReadonly" : "lookupScope")}>
    {query.isPending && <output>{t("loading")}</output>}
    {(query.isError || query.data?.incomplete) && <p role="alert" className="text-xs text-secondary">{t("lookupPartial")} <Button size="xs" disabled={query.isFetching} onClick={() => void query.refetch()}>{t("inspectRetry")}</Button></p>}
    {current ? <>
      <SourceText source={current} term={term} />
      <Button size="sm" variant="outline" onClick={() => select(undefined)}>{t("lookupBack")}</Button>
    </> : query.data && (hits.length > 0 || (!query.isError && !query.data.incomplete)) && <>
      <p className="text-sm wrap-anywhere">{t("lookupCount", { term, total: hits.length })}</p>
      {hits.map(source => {
        const text = source.messages.find(message => message.text.toLowerCase().includes(term.toLowerCase()))!.text;
        const offset = text.toLowerCase().indexOf(term.toLowerCase());
        return <button type="button" key={source.key}
          className="flex w-full items-start gap-3 rounded-md border border-hairline p-3 text-left hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
          onClick={() => select(source.key)}>
          <BookOpen className="mt-0.5 size-4 shrink-0 text-secondary" />
          <span className="min-w-0 space-y-1 wrap-anywhere">
            <span className="block text-sm font-medium">{source.title}</span>
            <span className="block text-xs text-secondary">{source.project} · {text.slice(Math.max(0, offset - 24), offset + term.length + 36)}</span>
          </span>
        </button>;
      })}
    </>}
  </Dialog>;
}
