import { useTranslation } from "react-i18next";
import { AnimatedHeight } from "@/components/ui/motion";
import { Button } from "@/components/ui/button";
import { AttachmentPreview, type PreviewAttachment } from "./attachment-preview";

export type TrayItem = { id: string } & (
  | { status: "ready"; item: PreviewAttachment }
  | { status: "uploading"; name: string; progress: number }
  | { status: "error"; name: string; reason: "attSize" | "attFormat" | "attFailed" }
);

export function AttachmentTray({ items, dragging = false, onRemove, onRetry }: {
  items: readonly TrayItem[]; dragging?: boolean; onRemove: (id: string) => void; onRetry: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  return <AnimatedHeight open={dragging || items.length > 0}>
    <div className="flex flex-wrap items-center gap-2 text-ui">
      {dragging && <div className="w-full rounded border border-dashed border-strong p-3">{t("attDrop")}</div>}
      {items.map(entry => {
        const name = entry.status === "ready" ? entry.item.name : entry.name;
        return <div key={entry.id} className="flex max-w-full items-center gap-1">
          {entry.status === "ready" ? <AttachmentPreview item={entry.item} /> : <div className="grid min-w-0 gap-1">
            <span className="truncate">{name}</span>
            {entry.status === "uploading" ? <progress aria-label={name} max={100} value={entry.progress} /> : <output>{t(entry.reason)} · <Button size="xs" onClick={() => onRetry(entry.id)}>{t("attRetry")}</Button></output>}
          </div>}
          <Button size="xs" aria-label={t(entry.status === "uploading" ? "attCancel" : "attRemove") + ": " + name} onClick={() => onRemove(entry.id)}>×</Button>
        </div>;
      })}
    </div>
  </AnimatedHeight>;
}
