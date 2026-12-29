import type { Project } from "@workloom/contracts";
import { Archive, Check, CornerLeftUp, Folder, FolderGit2, FolderPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CommandPaletteGroup, CommandPaletteItem } from "@/components/ui/command-palette";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import {
  ensureTrailingSeparator,
  type DirectoryBrowseEntry,
  type DirectoryBrowseResult,
  type SplitBrowsePath,
} from "./add-project-palette-logic";

export function SourcesPanel({
  listId,
  visibleRowIds,
  archivedProjects,
  highlightedId,
  pending,
  onHover,
  onNewProject,
  onLocalFolder,
  onSettings,
}: {
  readonly listId: string;
  readonly visibleRowIds: ReadonlySet<string>;
  readonly archivedProjects: readonly Project[];
  readonly highlightedId: string | null;
  readonly pending: boolean;
  readonly onHover: (id: string) => void;
  readonly onNewProject: () => void;
  readonly onLocalFolder: () => void;
  readonly onSettings?: ((projectId: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const visibleArchived = onSettings
    ? archivedProjects.filter(p => visibleRowIds.has(`archived:${p.id}`))
    : [];
  return (
    <>
      <CommandPaletteGroup label={t("paletteSourcesGroup")}>
        {visibleRowIds.has("source:new-project") && (
          <CommandPaletteItem
            id={`${listId}-source:new-project`}
            icon={<FolderGit2 />}
            title={t("createNewProject")}
            description={t("paletteNewProjectDesc")}
            highlighted={highlightedId === "source:new-project"}
            onHover={() => onHover("source:new-project")}
            onSelect={onNewProject}
          />
        )}
        {visibleRowIds.has("source:local-folder") && (
          <CommandPaletteItem
            id={`${listId}-source:local-folder`}
            icon={<FolderPlus />}
            title={t("paletteLocalFolder")}
            description={t("paletteLocalFolderDesc")}
            highlighted={highlightedId === "source:local-folder"}
            onHover={() => onHover("source:local-folder")}
            onSelect={onLocalFolder}
          />
        )}
      </CommandPaletteGroup>
      {visibleArchived.length > 0 && onSettings && (
        <CommandPaletteGroup label={t("archivedProjects")}>
          {visibleArchived.map(p => (
            <CommandPaletteItem
              key={p.id}
              id={`${listId}-archived:${p.id}`}
              icon={<Archive />}
              title={p.name}
              description={p.workspaceRoot}
              highlighted={highlightedId === `archived:${p.id}`}
              disabled={pending}
              onHover={() => onHover(`archived:${p.id}`)}
              onSelect={() => onSettings(p.id)}
            />
          ))}
        </CommandPaletteGroup>
      )}
    </>
  );
}

export function BrowsePanel({
  listId,
  isStale,
  failed,
  result,
  split,
  visibleEntries,
  exactEntry,
  activeByPath,
  archivedByPath,
  submitTargetArchived,
  highlightedId,
  pending,
  onRetry,
  onHover,
  onDrillInto,
  onSettings,
}: {
  readonly listId: string;
  readonly isStale: boolean;
  readonly failed: boolean;
  readonly result: DirectoryBrowseResult | null;
  readonly split: SplitBrowsePath;
  readonly visibleEntries: readonly DirectoryBrowseEntry[];
  readonly exactEntry: DirectoryBrowseEntry | null;
  readonly activeByPath: ReadonlyMap<string, Project>;
  readonly archivedByPath: ReadonlyMap<string, Project>;
  readonly submitTargetArchived?: Project | undefined;
  readonly highlightedId: string | null;
  readonly pending: boolean;
  readonly onRetry: () => void;
  readonly onHover: (id: string) => void;
  readonly onDrillInto: (fullPath: string) => void;
  readonly onSettings?: ((projectId: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  if (isStale) {
    return (
      <DelayedFeedback>
        <output className="block px-3 py-4 text-xs text-muted">{t("paletteLoadingDirs")}</output>
      </DelayedFeedback>
    );
  }
  if (failed) {
    return (
      <div role="alert" className="flex items-center justify-between gap-2 px-3 py-3 text-xs text-danger">
        <span>{t("paletteBrowseFailed")}</span>
        <Button size="xs" variant="outline" onClick={onRetry}>{t("paletteRetry")}</Button>
      </div>
    );
  }
  if (result && result.status !== "ready") {
    return (
      <output className="block px-3 py-4 text-xs text-secondary">
        {result.status === "missing"
          ? t("paletteDirMissing")
          : result.status === "notDirectory"
            ? t("paletteNotDirectory")
            : t("paletteDirUnreadable")}
      </output>
    );
  }
  if (!result) return null;

  return (
    <>
      <CommandPaletteGroup label={t("paletteDirectoriesGroup")}>
        {result.parentPath !== null && !split.filterQuery && (
          <CommandPaletteItem
            id={`${listId}-browse:up`}
            icon={<CornerLeftUp />}
            title=".."
            description={t("paletteParentUp")}
            monoTitle
            highlighted={highlightedId === "browse:up"}
            onHover={() => onHover("browse:up")}
            onSelect={() => onDrillInto(result.parentPath!)}
          />
        )}
        {visibleEntries.map(entry => {
          const rowId = `browse:${entry.fullPath}`;
          const active = activeByPath.get(entry.fullPath);
          const archived = archivedByPath.get(entry.fullPath);
          return (
            <CommandPaletteItem
              key={entry.fullPath}
              id={`${listId}-${rowId}`}
              icon={<Folder />}
              title={entry.name}
              monoTitle
              highlighted={highlightedId === rowId}
              trailing={active ? (
                <Badge tone="neutral">{t("paletteAlreadyAdded")}</Badge>
              ) : archived ? (
                <Badge tone="amber">{t("archivedProject")}</Badge>
              ) : undefined}
              onHover={() => onHover(rowId)}
              onSelect={() => onDrillInto(entry.fullPath)}
            />
          );
        })}
        {visibleEntries.length === 0 && (
          <p className="px-3 py-3 text-xs text-muted">
            {split.filterQuery ? t("paletteNoMatches") : t("paletteEmptyDir")}
          </p>
        )}
      </CommandPaletteGroup>
      {result.incomplete && (
        <p className="px-3 py-1.5 text-[11px] text-muted">{t("paletteIncompleteHint")}</p>
      )}
      {!split.hasTrailingSeparator && !exactEntry && visibleEntries.length > 0 && (
        <p className="px-3 py-1.5 text-[11px] text-muted">{t("paletteFuzzyHint")}</p>
      )}
      {submitTargetArchived && onSettings && (
        <div className="mx-2 mt-1 flex items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-2.5 py-2 text-xs text-secondary">
          <span className="truncate">{t("paletteOpenSettingsRestore")}</span>
          <Button size="xs" variant="outline" disabled={pending} onClick={() => onSettings(submitTargetArchived.id)}>
            {t("projectSettings")}
          </Button>
        </div>
      )}
    </>
  );
}

export function NewProjectPanel({
  listId,
  previewPath,
  projectsRoot,
  separator,
  initGit,
  highlightedId,
  onHover,
  onToggleGit,
}: {
  readonly listId: string;
  readonly previewPath: string;
  readonly projectsRoot: string;
  readonly separator: "/" | "\\";
  readonly initGit: boolean;
  readonly highlightedId: string | null;
  readonly onHover: (id: string) => void;
  readonly onToggleGit: () => void;
}) {
  const { t } = useTranslation("workbench");
  return (
    <>
      <div className="mx-1 mb-2 flex min-w-0 items-center gap-2 rounded-md border border-hairline bg-subtle px-2.5 py-2 text-xs text-secondary">
        <Folder className="size-4 shrink-0 text-muted" />
        <output dir="rtl" title={previewPath} aria-label={t("projectPathPreview")} className="min-w-0 flex-1 truncate font-mono-code">
          {previewPath ? <bdi>{previewPath}</bdi> : (projectsRoot ? ensureTrailingSeparator(projectsRoot, separator) : t("projectPathPreview"))}
        </output>
      </div>
      <CommandPaletteGroup label={t("paletteOptionsGroup")}>
        <CommandPaletteItem
          id={`${listId}-new:git`}
          icon={<FolderGit2 />}
          title={t("initializeGit")}
          highlighted={highlightedId === "new:git"}
          trailing={
            <span
              aria-hidden
              className={initGit
                ? "flex size-4 items-center justify-center rounded-sm bg-ink text-ink-fg"
                : "flex size-4 items-center justify-center rounded-sm border border-strong bg-canvas"}
            >
              {initGit ? <Check className="size-3" /> : null}
            </span>
          }
          onHover={() => onHover("new:git")}
          onSelect={onToggleGit}
        />
      </CommandPaletteGroup>
    </>
  );
}
