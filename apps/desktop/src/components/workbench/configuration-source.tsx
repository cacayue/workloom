import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SourceText } from "./message-lookup";
import { type MessageSource, useMessageSources } from "./message-sources";

export function ConfigurationSource({ nested, reading, read, children }: {
  nested: boolean; reading: boolean; read: (open: boolean) => void; children: ReactNode;
}) {
  const { t } = useTranslation("workbench");
  const returnTo = useRef<HTMLButtonElement>(null);
  return <>
    <div className={nested ? "flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-2" : "flex"}>
      {nested && <span className="text-xs text-secondary">{t("consultBothDirty")}</span>}
      <Button ref={returnTo} size="sm" variant={nested ? "outline" : "ghost"} onClick={() => read(true)}>{t("consultAction")}</Button>
    </div>
    <Dialog size="md" open={reading} onOpenChange={read} title={t("consultTitle")}
      description={t("consultDescription")} closeLabel={t(nested ? "consultMember" : "consultCrew")}
      finalFocus={() => returnTo.current}>
      {reading && children}
    </Dialog>
  </>;
}

export function ConversationSource({ sources }: { sources: readonly MessageSource[] }) {
  const { t } = useTranslation("workbench");
  // Pin the original choice; a list refresh must not silently substitute another conversation.
  const [id, select] = useState(sources.length === 1 ? sources[0]?.id : undefined);
  const source = sources.find(row => row.id === id);
  if (source) return <OriginalConversation source={source} />;
  if (id || !sources.length) return <p role="alert">{t("consultEmpty")}</p>;
  return <div className="flex flex-col gap-1">{sources.map(row =>
    <Button variant="ghost" className="h-auto justify-start whitespace-normal text-left wrap-anywhere"
      key={row.id} onClick={() => select(row.id)}>{row.project} · {row.title}</Button>)}</div>;
}

function OriginalConversation({ source }: { source: MessageSource }) {
  const { t } = useTranslation("workbench");
  const query = useMessageSources([source], "");
  if (query.isPending) return <output>{t("loading")}</output>;
  const partial = <p role="alert">{t("lookupPartial")} <Button size="xs" disabled={query.isFetching}
    onClick={() => void query.refetch()}>{t("inspectRetry")}</Button></p>;
  if (!query.data || ((query.isError || query.data.incomplete) && !query.data.results.length)) return partial;
  if (!query.data.results.length) return <p role="alert">{t("consultEmpty")}</p>;
  return <>
    {(query.isError || query.data.incomplete) && partial}
    {query.data.results.map(round => <SourceText key={round.key} source={round} term="" />)}
  </>;
}
