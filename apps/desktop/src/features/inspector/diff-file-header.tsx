import { useCopiedValue } from "@/lib/use-copied-value";
import { Check, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type { DiffFileStat } from "@/lib/diff-tree";
import { STATUS_BADGE } from "./diff-status";

interface DiffFileHeaderProps {
  readonly file: DiffFileStat;
  readonly directory?: string | undefined;
  readonly isCollapsed: boolean;
  readonly toggleSection: (path: string) => void;
  readonly onOpenSourceFile: (path: string) => void;
  readonly copiedPath?: string | null;
  readonly handleCopy: (path: string) => void;
  readonly copyDisabled?: boolean;
}

export function DiffFileHeader({
  file, directory, isCollapsed, toggleSection, onOpenSourceFile, handleCopy, copiedPath, copyDisabled,
}: DiffFileHeaderProps) {
  const { t } = useTranslation("workbench");
  const { copied, copy } = useCopiedValue(file.path);
  const succeeded = (copiedPath === undefined ? copied : copiedPath) === file.path;
  const status = STATUS_BADGE[file.status];
  const name = file.path.split("/").at(-1)!;
  const oldName = file.oldPath?.split("/").at(-1);
  const moved = oldName === name;
  const fullPath = file.oldPath ? `${file.oldPath} → ${file.path}` : file.path;
  return (
    <header className="@container sticky top-0 z-10 flex items-center gap-1 border-b border-hairline bg-canvas px-2 py-1.5">
      <Tooltip side="bottom" align="start" disabled={name === fullPath}
        content={<span data-i18n-preserve className="max-w-[min(28rem,calc(100vw-3rem))] whitespace-pre-wrap font-mono [overflow-wrap:anywhere]">{fullPath}</span>}>
        <button
          type="button"
          aria-expanded={!isCollapsed}
          onClick={() => toggleSection(file.path)}
          className="flex min-w-0 flex-auto cursor-pointer items-center gap-1.5 text-left"
        >
          <ChevronRight aria-hidden="true" className={cn("size-3.5 shrink-0 text-muted transition-transform", !isCollapsed && "rotate-90")} />
          <Badge tone={status.tone}>{status.letter}</Badge>
          <span data-i18n-preserve className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-mono text-xs [overflow-wrap:anywhere]">
            <span className="whitespace-pre-wrap font-medium text-primary">{name}</span>
            {directory && !moved && <span className="whitespace-pre-wrap text-secondary">{directory}</span>}
            {file.status === "renamed" && (
              <span className="flex w-full flex-wrap items-center gap-x-1 text-secondary">
                <Badge tone="amber">{t("diffRenamedBadge")}</Badge>
                {file.oldPath && <span className="min-w-0 whitespace-pre-wrap">{moved
                  ? `${file.oldPath.slice(0, -name.length) || "./"} → ${file.path.slice(0, -name.length) || "./"}`
                  : `← ${oldName}`}</span>}
              </span>
            )}
          </span>
          {name !== fullPath && <span data-i18n-preserve className="sr-only"> · {fullPath}</span>}
        </button>
      </Tooltip>
      <div className="flex min-w-min flex-wrap items-center justify-end gap-x-1 @max-[16rem]:flex-col @max-[16rem]:items-end">
        <span className="inline-flex shrink-0 gap-1 font-mono text-[11px] tabular-nums">
          {file.additions !== undefined && <span className="text-sage">+{file.additions}</span>}
          {file.deletions !== undefined && <span className="text-danger">-{file.deletions}</span>}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1">
          <Tooltip content={t("diffOpenSource")} side="bottom">
            <Button size="iconSm" aria-label={t("diffOpenPath", { path: file.path })} onClick={() => onOpenSourceFile(file.path)}>
              <ExternalLink aria-hidden="true" className="size-3" />
            </Button>
          </Tooltip>
          <Tooltip content={succeeded ? t("diffCopyDone") : t("diffCopy")} side="bottom">
            <Button size="iconSm" aria-label={t("diffCopyPath", { path: file.path })} disabled={copyDisabled} className="[&_svg]:pointer-events-none"
              onClick={() => void copy(file.path, () => handleCopy(file.path))}>
              {succeeded ? <Check aria-hidden="true" className="size-3 text-sage" /> : <Copy aria-hidden="true" className="size-3" />}
            </Button>
          </Tooltip>
        </span>
      </div>
    </header>
  );
}
