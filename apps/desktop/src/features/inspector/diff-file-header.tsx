import { Check, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { STATUS_BADGE } from "./diff-status";
import type { DiffFileStat } from "@/lib/diff-tree";

interface DiffFileHeaderProps {
  readonly file: DiffFileStat;
  readonly isCollapsed: boolean;
  readonly copiedPath: string | null;
  readonly toggleSection: (path: string) => void;
  readonly onOpenSourceFile: (path: string) => void;
  readonly handleCopy: (path: string) => void;
}

export function DiffFileHeader({
  file, isCollapsed, copiedPath, toggleSection, onOpenSourceFile, handleCopy,
}: DiffFileHeaderProps) {
  const { t } = useTranslation("workbench");
  const statusMeta = STATUS_BADGE[file.status];
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-hairline bg-canvas px-2.5 py-1.5">
      <button
        type="button"
        aria-expanded={!isCollapsed}
        onClick={() => toggleSection(file.path)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn("size-3.5 shrink-0 text-muted transition-transform", !isCollapsed && "rotate-90")}
        />
        <Badge tone={statusMeta.tone}>{statusMeta.letter}</Badge>
        <span
          title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          className="truncate font-mono text-xs font-medium text-primary"
        >
          {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        </span>
        {file.status === "renamed" && (
          <Badge tone="amber">{t("diffRenamedBadge")}</Badge>
        )}
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="inline-flex gap-1 font-mono text-[11px] tabular-nums">
          {file.additions !== undefined && <span className="text-sage">+{file.additions}</span>}
          {file.deletions !== undefined && <span className="text-danger">-{file.deletions}</span>}
        </span>

        <Tooltip content={t("diffOpenSource")} side="bottom">
          <Button
            size="iconSm"
            aria-label={t("diffOpenPath", { path: file.path })}
            onClick={() => onOpenSourceFile(file.path)}
          >
            <ExternalLink aria-hidden="true" className="size-3" />
          </Button>
        </Tooltip>

        <Tooltip content={copiedPath === file.path ? t("diffCopyDone") : t("diffCopy")} side="bottom">
          <Button
            size="iconSm"
            aria-label={t("diffCopyPath", { path: file.path })}
            onClick={() => handleCopy(file.path)}
          >
            {copiedPath === file.path ? (
              <Check aria-hidden="true" className="size-3 text-sage" />
            ) : (
              <Copy aria-hidden="true" className="size-3" />
            )}
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
