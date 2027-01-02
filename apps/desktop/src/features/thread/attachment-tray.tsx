import { RotateCw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AnimatedHeight } from "@/components/ui/motion";
import { Button } from "@/components/ui/button";
import { AttachmentPreview, type PreviewAttachment } from "./attachment-preview";

export type TrayItem = { id: string } & (
  | { status: "ready"; item: PreviewAttachment }
  | { status: "uploading"; name: string; progress: number }
  | { status: "error"; name: string; reason: "attSize" | "attFormat" | "attFailed" }
);

type TrayProps = {
  items: readonly TrayItem[];
  dragging?: boolean;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
};

export function AttachmentTray({ items, dragging = false, onRemove, onRetry, focusEditor }: TrayProps & {
  focusEditor: () => void;
}) {
  const { t } = useTranslation("workbench");
  return <AnimatedHeight open={dragging || items.length > 0}>
    <div className="flex flex-wrap items-center gap-2 text-ui">
      {dragging && <div className="w-full rounded border-2 border-dashed border-primary bg-subtle p-3">{t("attDrop")}</div>}
      {items.map(entry => {
        const name = entry.status === "ready" ? entry.item.name : entry.name;
        const image = entry.status === "ready" && entry.item.kind === "image";
        return <div key={entry.id} data-tray-item="" className={image ? "group/image grid w-fit min-w-0 max-w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-1" : "flex max-w-full items-center gap-1 rounded-md border border-hairline bg-subtle p-1"}>
          {entry.status === "ready" ? <AttachmentPreview item={entry.item} scene="composer" /> : <div className="grid min-w-0 gap-1">
            <span className="truncate">{name}</span>
            {entry.status === "uploading" ? <progress aria-label={name} max={100} value={entry.progress} className="h-1 w-28 max-w-full appearance-none overflow-hidden rounded-full border-0 bg-hover [&::-moz-progress-bar]:bg-ink [&::-webkit-progress-bar]:bg-hover [&::-webkit-progress-value]:bg-ink" /> : <output className="text-meta text-secondary">{t(entry.reason)}</output>}
          </div>}
          {entry.status === "error" && entry.reason === "attFailed" && <Button size="iconSm" aria-label={t("attRetry") + ": " + name} onClick={() => onRetry(entry.id)}><RotateCw /></Button>}
          <Button size="iconSm" className={image ? "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/image:opacity-100 group-focus-within/image:opacity-100" : ""}
            aria-label={t(entry.status === "uploading" ? "attCancel" : "attRemove") + ": " + name} onClick={event => {
              const row = event.currentTarget.closest("[data-tray-item]");
              const adjacent = row?.nextElementSibling ?? row?.previousElementSibling;
              const next = adjacent?.querySelector<HTMLButtonElement>("button");
              if (next) next.focus({ preventScroll: true });
              else focusEditor();
              onRemove(entry.id);
            }}><X /></Button>
        </div>;
      })}
    </div>
  </AnimatedHeight>;
}
