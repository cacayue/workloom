import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type PreviewAttachment = { name: string } & (
  | { kind: "image"; src: string }
  | { kind: "pasted-text"; text: string; sizeBytes: number }
);

export function AttachmentPreview({ item }: { item: PreviewAttachment }) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const [dimensions, setDimensions] = useState("");
  const [copy, setCopy] = useState<"attCopy" | "attCopied" | "attCopyFailed">("attCopy");
  if (item.kind === "image" && broken) return <span className="rounded border border-hairline p-2 text-secondary">{t("attBroken")} · {item.name}</span>;
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={item.name} className="flex max-w-full items-center gap-2 overflow-hidden rounded border border-hairline bg-surface px-2 py-1 text-ui">
      {item.kind === "image" ? <img alt="" src={item.src} className="size-12 rounded object-cover" onError={() => setBroken(true)} onLoad={e => setDimensions(e.currentTarget.naturalWidth + " × " + e.currentTarget.naturalHeight)} /> : <span aria-hidden="true">¶</span>}
      <span className="truncate">{item.name}</span>
    </button>
    <Dialog open={open} onOpenChange={value => { setOpen(value); setCopy("attCopy"); }} size="lg" title={item.name} closeLabel={t("close", { ns: "settings" })} description={item.kind === "image" ? dimensions : item.sizeBytes.toLocaleString() + " B"}>
      {item.kind === "image" ? <img alt={item.name} src={item.src} className="mx-auto max-h-[70vh] object-contain" /> : <>
        <Button onClick={async () => { try { await navigator.clipboard.writeText(item.text); setCopy("attCopied"); } catch { setCopy("attCopyFailed"); } }}>{t(copy)}</Button>
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words font-mono text-body">{item.text}</pre>
      </>}
    </Dialog>
  </>;
}
