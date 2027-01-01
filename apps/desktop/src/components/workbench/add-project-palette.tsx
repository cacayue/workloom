import { notifyFailure } from "@/lib/feedback-toast";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { DirectoryBrowseResult, Project } from "@workloom/contracts";
import {
  Archive,
  ArrowLeft,
  CornerLeftUp,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderGit2,
  Search,
  X,
  Check,
} from "lucide-react";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Kbd } from "../ui/kbd";
import { CommandPaletteBody } from "../ui/command-palette";
import { revealActiveRow } from "../ui/reveal-active-row";
import { cn } from "@/lib/cn";
import {
  isPathLikeInput,
  splitBrowsePath,
  filterBrowseEntries,
  getBrowseTabCompletion,
  resolveBrowseAction,
  pathBasename,
  isValidFolderName,
  joinChildPath,
  ensureTrailingSeparator,
  type AddProjectRequest,
} from "./add-project-palette-logic";

import { useTranslation } from "react-i18next";
import { move, type Choice } from "./palette-selection";
function Option({ row, active, choose }: { row: Choice; active: boolean; choose: () => void }) {
  const detail = row.detail;
  return (
    <button
      type="button"
      tabIndex={-1}
      id={row.id}
      aria-current={active || undefined}
      ref={active ? revealActiveRow : undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={choose}
      title={[row.label, detail].filter(Boolean).join(" · ")}
      className={cn(
        "relative flex w-full items-center gap-3 rounded-md px-3 text-left text-sm text-primary disabled:text-muted [&_svg]:size-4",
        detail ? "h-12" : "h-9",
        active ? "bg-active" : "enabled:hover:bg-hover",
      )}
    >
      {active && <span className="absolute left-0 h-5 w-0.5 rounded-full bg-ink" />}
      <span className="shrink-0 text-secondary">{row.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{row.label}</span>
        {detail && <span className="block truncate text-xs text-secondary">{detail}</span>}
      </span>
    </button>
  );
}
type View = "sources" | "browse" | "new";
export function AddProjectPalette({
  initialView,
  initialPath,
  projects,
  chooseDirectory,
  pending = false,
  failure,
  browse,
  submit,
  settings,
  close,
}: {
  initialView: View;
  initialPath: string;
  projects: readonly Project[];
  chooseDirectory?: (() => Promise<string | null | undefined>) | undefined;
  pending?: boolean;
  failure?: string | undefined;
  browse: (path?: string) => Promise<DirectoryBrowseResult>;
  submit: (request: AddProjectRequest) => Promise<void>;
  settings: (id: string) => void;
  close: () => void;
}) {
  const { t } = useTranslation("workbench");
  const [view, setView] = useState(initialView);
  const [path, setPath] = useState(initialPath);
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [git, setGit] = useState(true);
  const [folderGit, setFolderGit] = useState(true);
  const initializeGit = view === "new" ? git : folderGit;
  const [picked, pick] = useState<string | null>(null);
  const [saving, setBusy] = useState(false);
  const busy = saving || pending;
  const [error, setError] = useState(Boolean(failure));
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{ key: string; result: DirectoryBrowseResult | null }>();
  const field = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const local = view === "browse",
    fresh = view === "new";
  const value = local ? path : fresh ? name : search;
  const split = splitBrowsePath(path);
  const dir = split.directoryPath;
  const key = view === "sources" ? "" : JSON.stringify([view, dir, retry]);
  useEffect(() => {
    if (!key) return;
    const request = new AbortController();
    function finish(result: DirectoryBrowseResult | null) {
      if (!request.signal.aborted) setResponse({ key, result });
    }
    void browse(local ? dir : undefined).then(finish, () => finish(null));
    return () => {
      request.abort();
    };
  }, [key, dir, browse, local]);
  const result = response?.key === key ? response.result : undefined;
  const root = result?.projectsRoot || result?.defaultRoot;
  const separator = result?.separator ?? "/";
  const ready = local && result?.status === "ready" ? result : null;
  const { visibleEntries, exactEntry } = filterBrowseEntries(ready?.entries ?? [], split.filterQuery);
  const action = path.trim()
    ? resolveBrowseAction({ result: ready, split, visibleEntries, exactEntry })
    : null;
  const create = fresh || action?.kind === "create";
  const target = fresh
    ? root && name.trim()
      ? joinChildPath(root, name.trim(), separator)
      : undefined
    : action?.kind === "register"
      ? action.path
      : action?.fullPath;
  const byPath = new Map(projects.map((p) => [p.workspaceRoot, p]));
  const existing = target ? byPath.get(target) : undefined;
  const archived = existing?.status === "archived";
  const valid =
    !!target && !existing && (fresh ? isValidFolderName(name.trim()) : !(create && ready?.incomplete));
  const completion =
    ready && path && split.filterQuery ? getBrowseTabCompletion(visibleEntries, split.filterQuery) : null;
  const parent = ready?.parentPath;
  const sources: Choice[] = [
    {
      id: "new",
      label: t("createNewProject"),
      detail: t("paletteNewProjectDesc"),
      icon: <FolderGit2 />,
    },
    {
      id: "browse",
      label: t("paletteLocalFolder"),
      detail: t("paletteLocalFolderDesc"),
      icon: <FolderOpen />,
    },
    ...projects
      .filter((p) => p.status === "archived")
      .map((p) => ({ id: "archive-" + p.id, label: p.name, detail: p.workspaceRoot, icon: <Archive /> })),
  ];
  const rows: Choice[] = local
    ? [
        ...(parent && !split.filterQuery
          ? [
              {
                id: "up",
                label: t("paletteParent") + " · " + (pathBasename(parent) || parent),
                icon: <CornerLeftUp />,
              },
            ]
          : []),
        ...visibleEntries.map((e) => ({
          id: "folder-" + encodeURIComponent(e.fullPath),
          label: e.name,
          icon: <Folder />,
          detail:
            byPath.get(e.fullPath)?.status === "active"
              ? t("paletteAlreadyAdded")
              : byPath.get(e.fullPath)?.status === "archived"
                ? t("paletteArchived")
                : undefined,
        })),
      ]
    : fresh
      ? []
      : sources.filter((r) => (r.label + " " + r.detail).toLowerCase().includes(search.trim().toLowerCase()));
  const active = picked ?? (view === "sources" ? rows[0]?.id : null);
  const title = local ? t("paletteLocalFolder") : fresh ? sources[0].label : t("addProject");
  const add = fresh
    ? t("paletteCreateAction")
    : create
      ? t("paletteCreateAndAddAction")
      : t("paletteAddAction");
  function reset() {
    pick(null);
    setError(false);
    field.current?.focus();
  }
  function change(next: string) {
    reset();
    if (view === "sources" && !composing.current && isPathLikeInput(next)) {
      setPath(next);
      navigate("browse");
      return;
    }
    if (local && splitBrowsePath(next).directoryPath !== dir) setResponse(undefined);
    (local ? setPath : fresh ? setName : setSearch)(next);
  }
  function navigate(next: View) {
    reset();
    setView(next);
    setRetry((n) => n + 1);
  }
  useLayoutEffect(() => {
    const el = field.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollLeft = el.scrollWidth;
    }
  }, [view, dir, busy]);
  async function choose(id: string) {
    if (busy) return;
    if (id === "git") {
      (fresh ? setGit : setFolderGit)(!initializeGit);
      return;
    }
    if (id === "new" || id === "browse") {
      if (id === "browse" && chooseDirectory) {
        let selected: string | null | undefined;
        try { selected = await chooseDirectory(); }
        catch { notifyFailure("directoryFailed"); return; }
        if (!selected) return;
        setPath(ensureTrailingSeparator(selected, selected.includes("\\") ? "\\" : "/"));
      }
      navigate(id);
      return;
    }
    if (id.startsWith("archive-")) {
      settings(id.slice(8));
      return;
    }
    const next =
      id === "up"
        ? parent
        : visibleEntries.find((e) => "folder-" + encodeURIComponent(e.fullPath) === id)?.fullPath;
    if (next) change(ensureTrailingSeparator(next, separator));
  }
  async function save() {
    if (!valid || busy || !target) return;
    setBusy(true);
    setError(false);
    try {
      await submit(
        create
          ? {
              mode: "create",
              name: fresh ? name.trim() : pathBasename(target),
              parentDir: fresh ? root! : ready!.currentPath,
              initGit: initializeGit,
            }
          : { mode: "register", workspaceRoot: target, name: pathBasename(target) || target },
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const hint =
    active === "up"
      ? t("paletteParentUp")
      : active === "git"
        ? t("paletteToggleGit")
        : active
          ? local
            ? t("paletteHintEnterDir")
            : t("paletteHintSelect")
          : valid
            ? add
            : "";
  const gitRow = (
    <button
      type="button"
      role="switch"
      aria-checked={initializeGit}
      disabled={busy}
      onClick={() => {
        (fresh ? setGit : setFolderGit)(!initializeGit);
        reset();
      }}
      className={cn(
        "flex h-9 items-center gap-2 rounded-md px-2 text-xs",
        active === "git" && "bg-active border-l-2 border-ink",
      )}
    >
      <span
        className={cn(
          "grid size-4 place-items-center rounded-sm border border-strong",
          initializeGit && "bg-ink text-ink-fg",
        )}
      >
        {initializeGit && <Check className="size-3" />}
      </span>
      {t("paletteGit")}
    </button>
  );
  return (
    <Dialog
      open
      title={title}
      chrome="palette"
      size="md"
      initialFocus={field}
      dismissDisabled={busy}
      onOpenChange={(open) => {
        if (!open && !busy && !composing.current) close();
      }}
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 text-sm font-medium">
        {view !== "sources" && (
          <Button
            disabled={busy}
            size="icon"
            aria-label={t("paletteBack")}
            onClick={() => navigate("sources")}
          >
            <ArrowLeft />
          </Button>
        )}
        <span className="flex-1">{title}</span>
        <Button size="icon" disabled={busy} aria-label={t("paletteCancel")} onClick={close}>
          <X />
        </Button>
      </div>
      <div className="mx-4 my-3 flex shrink-0 items-center gap-2 rounded-lg border border-hairline bg-surface px-3 focus-within:border-strong">
        {local ? (
          <FolderOpen className="size-4 shrink-0 text-muted" />
        ) : fresh ? (
          <FolderPlus className="size-4 shrink-0 text-muted" />
        ) : (
          <Search className="size-4 shrink-0 text-muted" />
        )}
        <input
          ref={field}
          disabled={busy}
          value={value}
          title={value}
          aria-label={fresh ? t("projectName") : title}
          aria-controls={fresh ? undefined : "project-options"}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-primary outline-none"
          placeholder={fresh ? t("projectName") : local ? t("palettePath") : t("paletteSearchPlaceholder")}
          onChange={(e) => change(e.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(e) => {
            if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) {
              e.stopPropagation();
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.repeat || busy) return;
              if (e.ctrlKey || e.metaKey) {
                if (view !== "sources") void save();
                return;
              }
              if (active) void choose(active);
              else void save();
            }
            if (
              e.key === "Backspace" &&
              !value &&
              !e.repeat &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey &&
              !e.shiftKey &&
              view !== "sources"
            ) {
              e.preventDefault();
              navigate("sources");
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              pick(fresh ? (active ? null : "git") : move(rows, active, e.key === "ArrowDown" ? 1 : -1));
            }
            if (
              e.key === "Tab" &&
              !e.shiftKey &&
              local &&
              ready &&
              e.currentTarget.selectionStart === value.length &&
              e.currentTarget.selectionEnd === value.length
            ) {
              const selected = visibleEntries.find(
                (e) => "folder-" + encodeURIComponent(e.fullPath) === active,
              );
              if (selected || completion) {
                e.preventDefault();
                change(
                  selected
                    ? ensureTrailingSeparator(selected.fullPath, separator)
                    : joinChildPath(ready.currentPath, completion!.name, separator) +
                        (completion!.isComplete ? ready.separator : ""),
                );
              }
            }
          }}
        />
      </div>
      <output className="sr-only">
        {active === "git" ? t("paletteGit") : rows.find((row) => row.id === active)?.label}
      </output>
      {(!fresh || !root) && (
        <CommandPaletteBody className="mx-2 pt-0">
          <fieldset
            className="min-w-0"
            id="project-options"
            aria-label={title}
            aria-busy={local && result === undefined}
          >
            {rows.map((row, i) => (
              <div key={row.id} role="presentation">
                {row.id.startsWith("archive-") && !rows[i - 1]?.id.startsWith("archive-") && (
                  <div className="px-3 pb-1 pt-3 text-xs text-secondary">{t("paletteArchivedGroup")}</div>
                )}
                <Option row={row} active={active === row.id} choose={() => choose(row.id)} />
              </div>
            ))}
          </fieldset>
          {(local && !ready) || (fresh && !root) ? (
            <output className="grid justify-items-center gap-2 py-5 text-sm">
              {result === undefined ? (
                t("paletteLoadingDirs")
              ) : (
                <>
                  {result?.status === "missing"
                    ? t("paletteDirMissing")
                    : result?.status === "notDirectory"
                      ? t("paletteNotDirectory")
                      : result
                        ? t("paletteDirUnreadable")
                        : t("paletteBrowseFailed")}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      reset();
                      setRetry((n) => n + 1);
                    }}
                  >
                    {t("paletteRetry")}
                  </Button>
                </>
              )}
            </output>
          ) : local && ready && !visibleEntries.length && !split.filterQuery && !ready.incomplete ? (
            <p className="px-3 py-2 text-xs text-secondary">{t("paletteEmptyDir")}</p>
          ) : !local && !rows.length ? (
            <p className="p-4 text-sm">{t("paletteNoMatches")}</p>
          ) : null}
          {ready?.incomplete && <output className="block p-2 text-xs">{t("paletteIncompleteHint")}</output>}
        </CommandPaletteBody>
      )}
      {(local || fresh) && (
        <div className="shrink-0 border-t border-hairline px-4 py-3 text-sm">
          <div className="flex items-center gap-3 max-[480px]:flex-col max-[480px]:items-stretch">
            <div className="min-w-0 flex-1" aria-live="polite">
              {target ? (
                <>
                  <div className="truncate font-medium">
                    {existing
                      ? archived
                        ? t("paletteArchivedTarget")
                        : t("paletteAlreadyAdded")
                      : create
                        ? t("paletteNewFolder")
                        : pathBasename(target)}
                  </div>
                  <div className="max-h-16 overflow-auto break-all text-xs text-secondary">{target}</div>
                </>
              ) : ready ? (
                t("paletteFuzzyHint")
              ) : null}
              {create && gitRow}
              {fresh && name && !valid && !existing && (
                <span className="text-xs text-danger">{t("paletteInvalidName")}</span>
              )}
            </div>
            {archived ? (
              <Button variant="secondary" onClick={() => settings(existing.id)}>
                {t("paletteOpenSettingsRestore")}
              </Button>
            ) : (
              <Button variant="primary" disabled={!valid || busy} onClick={() => void save()}>
                {busy ? t("paletteAdding") : add}
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {failure || t("paletteFailed")}
            </p>
          )}
        </div>
      )}
      <div
        className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-surface px-4 py-2 text-xs text-secondary"
        aria-live="polite"
      >
        {!busy && (
          <>
            {hint && (
              <span>
                <Kbd>Enter</Kbd> {hint}
              </span>
            )}
            {local && active && valid && (
              <span>
                <Kbd>Ctrl/⌘ ↵</Kbd> {add}
              </span>
            )}
            {completion && (
              <span>
                <Kbd>Tab</Kbd> {t("paletteComplete")}
              </span>
            )}
            <span className="ml-auto">
              <Kbd>Esc</Kbd> {t("paletteCancel")}
            </span>
          </>
        )}
      </div>
    </Dialog>
  );
}
