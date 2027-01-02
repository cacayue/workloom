import { ImagePreview } from "./zoomable-image";
import { useCopiedValue } from "@/lib/use-copied-value";
import { File, FileArchive, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type PreviewAttachment = { name: string } & (
  | { kind: "image"; src: string }
  | { kind: "file"; source?: "upload"; sizeBytes: number }
  | { kind: "file"; source: "pasted-text"; text?: string; src?: string; sizeBytes: number }
);

export function AttachmentPreview({ item, scene }: { item: PreviewAttachment; scene: "composer" | "message" }) {
  if (item.kind === "image") return <ImagePreview src={item.src} name={item.name} scene={scene} />;
  const key = JSON.stringify([item.kind, item.name, "src" in item ? item.src : null]);
  return <AttachmentBody key={key} item={item} />;
}

function AttachmentBody({ item }: { item: Extract<PreviewAttachment, { kind: "file" }> }) {
  const { t } = useTranslation("workbench");
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState(false);
  const text = item.source === "pasted-text" ? item.text ?? loaded : undefined;
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopiedValue(open);
  if (item.source !== "pasted-text") {
    const ext = item.name.split(".").pop()?.toLowerCase();
    const Icon = ext === "zip" ? FileArchive : ext === "csv" ? FileSpreadsheet : ext === "pdf" ? FileText : File;
    const bytes = item.sizeBytes;
    const size = bytes >= 1e6 ? (bytes / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " MB" : bytes >= 1000 ? Math.round(bytes / 1000) + " KB" : bytes + " B";
    return <div className="flex min-w-0 items-center gap-2 px-2 py-1"><Icon aria-hidden="true" className="size-5 shrink-0 text-secondary" /><div className="min-w-0"><div className="truncate">{item.name}</div><div className="text-meta text-secondary">{size}</div></div></div>;
  }
  async function readText() {
    if (item.source !== "pasted-text" || !item.src) { setFailed(true); return; }
    setFailed(false);
    try {
      const response = await fetch(item.src);
      if (!response.ok) throw new Error("Attachment unavailable");
      setLoaded(await response.text());
    } catch { setFailed(true); }
  }
  return <>
    <button type="button" onClick={() => {
      setOpen(true);
      if (text === undefined) void readText();
    }} aria-label={item.name} title={item.name} className="flex max-w-full items-center gap-2 overflow-hidden rounded border border-hairline bg-surface px-2 py-1 text-ui">
      <span aria-hidden="true">¶</span>
      <span className="truncate">{item.name}</span>
    </button>
    <Dialog open={open} onOpenChange={setOpen} size="lg" title={item.name} closeLabel={t("close", { ns: "settings" })} description={item.sizeBytes.toLocaleString() + " B"}>
      <Button disabled={text === undefined} onClick={() => { if (text !== undefined) void copy(text); }}>
        {t(text !== undefined && copied === text ? "attCopied" : "attCopy")}
      </Button>
      {failed && item.src && <Button onClick={() => void readText()}>{t("attRetry")}</Button>}
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words font-mono text-body">{failed ? t("attReadFailed") : text ?? "…"}</pre>
    </Dialog>
  </>;
}
