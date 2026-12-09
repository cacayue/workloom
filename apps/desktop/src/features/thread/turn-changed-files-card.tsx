import { Collapsible } from "@base-ui/react/collapsible";
import { sum, type aggregateChanges } from "./aggregate-changes";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import { CardFrame } from "./card-frame";

function Counts({ additions, deletions }: { additions?: number | undefined; deletions?: number | undefined }) {
  return <span className="inline-flex gap-2 font-mono tabular-nums">{additions !== undefined && <span className="text-sage">+{additions}</span>}{deletions !== undefined && <span className="text-danger">−{deletions}</span>}</span>;
}
export function TurnChangedFilesCard({
  files,
  incomplete,
  defaultOpen = false,
  onSelectFile,
}: ReturnType<typeof aggregateChanges> & {
  defaultOpen?: boolean;
  onSelectFile?: (path: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { t } = useTranslation("workbench");
  if (!files.length && !incomplete) return null;
  return <Collapsible.Root open={open} onOpenChange={setOpen}>
    <CardFrame
      title={
        <Collapsible.Trigger render={<Button size="sm" />}>
          <ChevronRight className={cn("size-3 shrink-0 motion-chevron", open && "rotate-90")} aria-hidden="true" />
          <span>{t("streamChanges")}{files.length > 0 && !incomplete && ` · ${files.length}`}</span>
        </Collapsible.Trigger>
      }
      actions={<div className="flex items-center gap-2"><span className="text-[11px] text-muted">{t("streamToolReportHint")}</span>{!incomplete && <Counts additions={sum(files.map(f => f.additions))} deletions={sum(files.map(f => f.deletions))} />}</div>}
    >
      <CollapsiblePanel>
        <div className="space-y-1.5 p-3 text-meta">
          {files.map(file => (
            onSelectFile ? (
              <button key={file.path} type="button" onClick={() => onSelectFile(file.path)}
                className="motion-interactive flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-hover">
                <code className="min-w-0 break-all text-primary">{file.path}</code>
                <span className="inline-flex shrink-0 items-center gap-1.5"><Counts {...file} /><ChevronRight className="size-3 text-muted" aria-hidden="true" /></span>
              </button>
            ) : (
              <div key={file.path} className="flex justify-between gap-2 px-1 py-0.5"><code className="break-all">{file.path}</code><Counts {...file} /></div>
            )
          ))}
          {incomplete && <p className="px-1 text-xs text-secondary">{t("streamIncomplete")}</p>}
        </div>
      </CollapsiblePanel>
    </CardFrame>
  </Collapsible.Root>;
}
