import { useTranslation } from "react-i18next";
import { useMemo, useState } from "react";
import { Collapsible } from "@base-ui/react/collapsible";
import {
  ChevronRight,
  ChevronsUpDown,
  FileCode2,
  FileDiff,
  FileMinus2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/cn";
import {
  buildTurnDiffTree,
  formatCompactCount,
  type DiffFileStatus,
  type DiffTreeNode,
  type RunDiffSummary,
} from "@/lib/diff-tree";

function DiffCounts({
  additions,
  deletions,
  compact = false,
}: {
  readonly additions?: number | undefined;
  readonly deletions?: number | undefined;
  readonly compact?: boolean | undefined;
}) {
  if (additions === undefined && deletions === undefined) return null;
  const fmt = (n: number) => (compact ? formatCompactCount(n) : String(n));
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
      {additions !== undefined && <span className="text-sage">+{fmt(additions)}</span>}
      {deletions !== undefined && <span className="text-danger">-{fmt(deletions)}</span>}
    </span>
  );
}

function FileStatusIcon({ path, status }: { readonly path: string; readonly status: DiffFileStatus }) {
  if (status === "added" || status === "untracked") {
    return <FilePlus2 aria-hidden="true" className="size-3.5 shrink-0 text-sage" />;
  }
  if (status === "deleted") {
    return <FileMinus2 aria-hidden="true" className="size-3.5 shrink-0 text-danger" />;
  }
  if (path.endsWith(".md") || path.endsWith(".txt")) {
    return <FileText aria-hidden="true" className="size-3.5 shrink-0 text-sage" />;
  }
  return <FileCode2 aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />;
}

interface TreeRowProps {
  readonly nodes: readonly DiffTreeNode[];
  readonly depth: number;
  readonly expandedDirs: ReadonlySet<string>;
  readonly activePath?: string | undefined;
  readonly onToggleDir: (dirId: string) => void;
  readonly onSelectFile: (path: string, button: HTMLButtonElement) => void;
}

function DiffTreeRows({ nodes, depth, expandedDirs, activePath, onToggleDir, onSelectFile }: TreeRowProps) {
  const { t } = useTranslation("workbench");
  return (
    <ul className="space-y-0.5">
      {nodes.map(node => {
        const paddingLeft = 10 + depth * 16;
        if (node.kind === "directory") {
          const isOpen = expandedDirs.has(node.id);
          return (
            <li key={node.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => onToggleDir(node.id)}
                style={{ paddingLeft }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm py-1.5 pr-2.5 text-left transition-colors hover:bg-hover"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ChevronRight
                    aria-hidden="true"
                    className={cn("size-3.5 shrink-0 text-muted transition-transform", isOpen && "rotate-90")}
                  />
                  {isOpen ? (
                    <FolderOpen aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
                  ) : (
                    <Folder aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
                  )}
                  <span className="truncate font-mono text-xs text-secondary">{node.label}</span>
                </span>
                <DiffCounts additions={node.additions} deletions={node.deletions} compact />
              </button>
              {isOpen && (
                <DiffTreeRows
                  nodes={node.children}
                  depth={depth + 1}
                  expandedDirs={expandedDirs}
                  activePath={activePath}
                  onToggleDir={onToggleDir}
                  onSelectFile={onSelectFile}
                />
              )}
            </li>
          );
        }

        const isActive = activePath === node.file.path;
        return (
          <li key={node.id}>
            <button
              type="button"
              data-file-link=""
              onClick={event => onSelectFile(node.file.path, event.currentTarget)}
              style={{ paddingLeft: paddingLeft + 18 }}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm py-1.5 pr-2.5 text-left transition-colors",
                isActive ? "bg-active text-primary" : "text-primary hover:bg-hover",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileStatusIcon path={node.file.path} status={node.file.status} />
                <span className="truncate font-mono text-xs font-medium">{node.label}</span>
                {node.file.isBinary && <Badge tone="neutral">{t("diffBinary")}</Badge>}
              </span>
              <DiffCounts additions={node.file.additions} deletions={node.file.deletions} compact />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export type TurnFooterFiles = {
  count: number;
  toggle: React.ReactNode;
  viewDiff: React.ReactNode;
  panel: React.ReactNode;
  onOpenDiff: (button: HTMLButtonElement) => void;
};

export interface TurnDiffTreeCardProps {
  readonly compact?: boolean | undefined;
  readonly frame?: ((files?: TurnFooterFiles) => React.ReactNode) | undefined;
  readonly heading?: React.ReactNode;
  readonly duration?: string | null | undefined;
  readonly summary: RunDiffSummary;
  readonly defaultOpen?: boolean | undefined;
  readonly activePath?: string | undefined;
  readonly onOpenDiff: (button: HTMLButtonElement) => void;
  readonly onSelectFile: (path: string, button: HTMLButtonElement) => void;
}

export function TurnDiffTreeCard({
  compact,
  frame,
  summary,
  heading,
  duration,
  defaultOpen = true,
  activePath,
  onOpenDiff,
  onSelectFile,
}: TurnDiffTreeCardProps) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(defaultOpen);
  const tree = useMemo(() => buildTurnDiffTree(summary.files), [summary.files]);
  const defaults = useMemo(() => new Set(
    summary.files.length <= 5 ? tree.map(node => node.id) : [],
  ), [tree, summary.files.length]);
  const [dirExpansion, setExpandedDirs] = useState<ReadonlySet<string> | null>(() => frame ? null : defaults);
  const expandedDirs = dirExpansion ?? defaults;

  const hasFiles = summary.total.fileCount > 0 || summary.files.length > 0;
  if (!hasFiles) return frame ? frame() : null;

  const toggleDir = (dirId: string) => {
    setExpandedDirs(prev => {
      const next = new Set(prev ?? defaults);
      if (next.has(dirId)) next.delete(dirId);
      else next.add(dirId);
      return next;
    });
  };

  const counts = <>
    <span>{t("diffCount", { count: summary.total.fileCount })}</span>
    <DiffCounts additions={summary.total.additions} deletions={summary.total.deletions} compact />
    {summary.source === "tool-report" && <Badge tone="amber">{t("diffFallback")}</Badge>}
    {summary.total.truncated && <Badge tone="neutral">{t("diffPartial")}</Badge>}
  </>;
  const openDiff = <Button data-file-link="" className={compact ? "min-h-8 self-start" : heading ? "border border-hairline bg-surface" : undefined} size="sm" onClick={event => onOpenDiff(event.currentTarget)}>
    <FileDiff aria-hidden="true" className="size-3.5 text-secondary" />
    <span>{t(compact ? "reviewGitDiff" : "diffOpen")}</span>
  </Button>;
  const rows = <DiffTreeRows nodes={tree} depth={0} expandedDirs={expandedDirs}
    activePath={activePath} onToggleDir={toggleDir} onSelectFile={onSelectFile} />;
  if (frame) return <Collapsible.Root open={hasFiles && open} onOpenChange={setOpen}>
    {frame({
      count: summary.total.fileCount,
      toggle: <Collapsible.Trigger render={<Button size="xs" className="min-h-8 whitespace-nowrap px-1.5 @max-[340px]/turn-footer:px-1" />}
        aria-label={t(open ? "diffCollapse" : "diffExpand") + " · " + t("replyFiles", { count: summary.total.fileCount })}>
        <span className="@max-[340px]/turn-footer:hidden">{t("replyFiles", { count: summary.total.fileCount })}</span>
        <span className="hidden tabular-nums @max-[340px]/turn-footer:inline">{summary.total.fileCount}</span>
        <ChevronRight aria-hidden="true" className={cn("size-3 shrink-0 motion-chevron", open && "rotate-90")} />
      </Collapsible.Trigger>,
      viewDiff: <Button data-file-link="" size="xs" className="min-h-8 whitespace-nowrap px-1.5"
        aria-label={t("reviewGitDiff")} title={t("reviewGitDiff")} onClick={event => onOpenDiff(event.currentTarget)}>
        <FileDiff aria-hidden="true" className="hidden size-3.5 @max-[340px]/turn-footer:block" />
        <span className="@max-[340px]/turn-footer:hidden">{t("reviewGitDiff")}</span>
      </Button>,
      panel: <CollapsiblePanel>
        <div className="mt-1 space-y-1 border-l border-hairline pl-2">
          <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-secondary">{counts}</div>
          {rows}
        </div>
      </CollapsiblePanel>,
      onOpenDiff,
    })}
  </Collapsible.Root>;
  if (compact) return <Collapsible.Root open={open} onOpenChange={setOpen}>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
      <Collapsible.Trigger render={<Button size="sm" variant="ghost" className="h-auto min-h-8 min-w-0 flex-wrap justify-start justify-self-start gap-y-0 py-1 text-left" />}>
        <span className="inline-flex items-center gap-1.5">
          <ChevronRight aria-hidden="true" className={cn("size-3.5 shrink-0 text-secondary motion-chevron", open && "rotate-90")} />
          {t("diffTurn")}
        </span>
        {counts}
      </Collapsible.Trigger>
      {openDiff}
    </div>
    <CollapsiblePanel>
      <div className="mt-1 space-y-1 border-l border-hairline pl-2">
        {rows}
      </div>
    </CollapsiblePanel>
  </Collapsible.Root>;
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <section
        aria-label={t("diffCard")}
        className={cn("material-specular max-w-full overflow-hidden border border-hairline bg-surface", heading ? "w-full rounded-xl shadow-sm" : "w-fit rounded-lg")}
      >
        <header className={cn("flex flex-wrap items-center justify-between gap-2", heading ? "bg-subtle px-3 py-2" : "px-2.5 py-1")}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {heading}
            <span className={heading ? "text-xs text-secondary" : "text-xs font-medium text-primary"}>
              {t("diffCount", { count: summary.total.fileCount })}
            </span>
            {duration && <span className="text-meta text-muted tabular-nums">{duration}</span>}
            <DiffCounts
              additions={summary.total.additions}
              deletions={summary.total.deletions}
              compact
            />
            {summary.source === "tool-report" && (
              <Badge tone="amber">{t("diffFallback")}</Badge>
            )}
            {summary.total.truncated && (
              <Badge tone="neutral">{t("diffPartial")}</Badge>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Collapsible.Trigger
              render={
                <Button
                  size="iconSm"
                  aria-label={open ? t("diffCollapse") : t("diffExpand")}
                />
              }
            >
              <ChevronsUpDown aria-hidden="true" className="size-3.5 text-secondary" />
            </Collapsible.Trigger>
            {openDiff}
          </div>
        </header>

        <CollapsiblePanel>
          <div className="border-t border-hairline/70 px-1.5 py-2">
            {rows}
          </div>
        </CollapsiblePanel>
      </section>
    </Collapsible.Root>
  );
}
