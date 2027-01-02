import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { ReferenceIcon, fileReferenceClass, fileReferenceIcon, referenceClass } from "@/components/ui/inline-reference";
import { cn } from "@/lib/cn";
import { inferInspectorFileFormat } from "./types";

export interface FileLinkChipProps {
  readonly label: string;
  readonly path: string;
  readonly line?: number;
  readonly active?: boolean;
  readonly memberSourceThreadId?: string | undefined;
  readonly onSource?: (() => void) | undefined;
  readonly onOpen: (path: string, line?: number) => void | Promise<void>;
  readonly className?: string;
}

export function FileLinkChip({ label, path, line, active, memberSourceThreadId, onSource, onOpen, className }: FileLinkChipProps) {
  const { t } = useTranslation("workbench");
  const [failed, fail] = useState<string>();
  const format = inferInspectorFileFormat(path);
  const fullLocation = line ? `${path}:${line}` : path;

  return (
    <>
    <button
      type="button"
      data-file-link={format === "download" ? undefined : ""}
      data-member-report-link={format === "download" ? undefined : memberSourceThreadId}
      title={fullLocation}
      aria-pressed={active || undefined}
      onClick={async () => {
        if (format !== "download") return onOpen(path, line);
        try { await onOpen(path, line); } catch { fail(fullLocation); }
      }}
      className={cn(
        referenceClass, fileReferenceClass, "mx-0.5 cursor-pointer motion-interactive motion-press hover:underline",
        active && "ring-1 ring-strong",
        className,
      )}
    >
      <ReferenceIcon icon={fileReferenceIcon(path)} />
      <span className="truncate font-medium">{label}</span>
      {line !== undefined && (
        <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">:{line}</span>
      )}
    </button>
    {onSource && <Button size="xs" data-file-link="" onClick={onSource}>{t("inspectorSource")}</Button>}
    <MessageDialog open={failed === fullLocation} title={t("inspectorDownload")} description={t("inspectorDownloadFailed")}
      closeLabel={t("outcomeClose")} onClose={() => fail(undefined)} />
    </>
  );
}
