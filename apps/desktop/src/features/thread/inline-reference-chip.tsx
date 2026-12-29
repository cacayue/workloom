import { MaterialPortal } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import type { Editor, JSONContent } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { executionTargetKey, shortestUniqueSuffixes } from "@workloom/contracts";
import { CircleAlert, Cpu, FileText, Folder, User, Users } from "lucide-react";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { filesQuery } from "./api";
import type {
  ComposerAgentCandidate,
  ComposerCrewMentionCandidate,
  ComposerPresetMentionCandidate,
  ComposerSkillCandidate,
} from "./composer-trigger";
import { ReferenceScope, skillChipKey, type ReferenceValidationStatus } from "./reference-scope";

export type InlineReferenceKind = "file" | "skill" | "preset" | "crew" | "target";
const INLINE_REFERENCE_KINDS = new Set<string>(["file", "skill", "preset", "crew", "target"]);

export function isInlineReferenceKind(kind: unknown): kind is InlineReferenceKind {
  return typeof kind === "string" && INLINE_REFERENCE_KINDS.has(kind);
}

/** Opt-out flag used only by Before baseline stories so formal UnifiedComposer stays clean. */
export const LegacyComposerMode = createContext(false);

export interface ReferenceDisplayMeta {
  readonly fileLabels: ReadonlyMap<string, string>;
  readonly skillDisambiguators: ReadonlyMap<string, string>;
  readonly presetCollidesWithCrew: ReadonlySet<string>;
  readonly duplicatePresetLabels: ReadonlySet<string>;
  readonly duplicateCrewLabels: ReadonlySet<string>;
  readonly signature: string;
}

export const EMPTY_REFERENCE_DISPLAY_META: ReferenceDisplayMeta = {
  fileLabels: new Map(),
  skillDisambiguators: new Map(),
  presetCollidesWithCrew: new Set(),
  duplicatePresetLabels: new Set(),
  duplicateCrewLabels: new Set(),
  signature: "",
};

export interface InlineReferenceContextValue {
  readonly enabled: boolean;
  readonly displayMeta: ReferenceDisplayMeta;
  readonly skills: readonly ComposerSkillCandidate[];
  readonly presetMentions: readonly ComposerPresetMentionCandidate[];
  readonly crewMentions: readonly ComposerCrewMentionCandidate[];
  readonly agents: readonly ComposerAgentCandidate[];
}

export const InlineReferenceContext = createContext<InlineReferenceContextValue>({
  enabled: false,
  displayMeta: EMPTY_REFERENCE_DISPLAY_META,
  skills: [],
  presetMentions: [],
  crewMentions: [],
  agents: [],
});

export function computeReferenceDisplayMeta(doc: JSONContent | undefined): ReferenceDisplayMeta {
  const chips = (doc?.content ?? [])
    .flatMap(block => block.content ?? [])
    .filter(node => node.type === "composerChip" && node.attrs)
    .map(node => node.attrs!);

  const filePaths: string[] = [];
  const skillsByName = new Map<string, Set<string>>();
  const crewLabels = new Set<string>();
  const presetLabels = new Set<string>();
  const presetIdsByLabel = new Map<string, Set<string>>();
  const crewIdsByLabel = new Map<string, Set<string>>();
  const sigParts: string[] = [];

  for (const attrs of chips) {
    const kind = typeof attrs.kind === "string" ? attrs.kind : "";
    if (!isInlineReferenceKind(kind)) continue;
    const value = typeof attrs.value === "string" ? attrs.value : "";
    const label = typeof attrs.label === "string" ? attrs.label : "";
    const skillPath = typeof attrs.skillPath === "string" ? attrs.skillPath : "";
    sigParts.push(`${kind}\t${value}\t${label}\t${skillPath}`);

    if (kind === "file" && value) {
      filePaths.push(value);
    } else if (kind === "skill" && value) {
      const set = skillsByName.get(value) ?? new Set<string>();
      set.add(skillPath);
      skillsByName.set(value, set);
    } else if (kind === "preset" && label) {
      presetLabels.add(label);
      const ids = presetIdsByLabel.get(label) ?? new Set<string>();
      ids.add(value);
      presetIdsByLabel.set(label, ids);
    } else if (kind === "crew" && label) {
      crewLabels.add(label);
      const ids = crewIdsByLabel.get(label) ?? new Set<string>();
      ids.add(value);
      crewIdsByLabel.set(label, ids);
    }
  }

  const signature = sigParts.join("\n");
  if (!signature) return EMPTY_REFERENCE_DISPLAY_META;

  const fileLabels = shortestUniqueSuffixes(filePaths);

  const skillDisambiguators = new Map<string, string>();
  for (const [name, paths] of skillsByName) {
    if (paths.size <= 1) continue;
    const nonEmpty = Array.from(paths).filter(Boolean);
    const suffixes = shortestUniqueSuffixes(nonEmpty);
    for (const rawPath of paths) {
      if (!rawPath) continue;
      const suffix = suffixes.get(rawPath);
      if (suffix) {
        const parts = (suffix.endsWith("/") ? suffix.replace(/\/+$/, "") : suffix).split("/").filter(Boolean);
        const parent = parts.length > 1 ? parts.slice(0, -1).join("/") : suffix;
        skillDisambiguators.set(skillChipKey(name, rawPath), parent);
      }
    }
  }

  const presetCollidesWithCrew = new Set<string>();
  for (const label of presetLabels) {
    if (crewLabels.has(label)) presetCollidesWithCrew.add(label);
  }

  const duplicatePresetLabels = new Set<string>();
  for (const [label, ids] of presetIdsByLabel) {
    if (ids.size > 1) duplicatePresetLabels.add(label);
  }

  const duplicateCrewLabels = new Set<string>();
  for (const [label, ids] of crewIdsByLabel) {
    if (ids.size > 1) duplicateCrewLabels.add(label);
  }

  return {
    fileLabels,
    skillDisambiguators,
    presetCollidesWithCrew,
    duplicatePresetLabels,
    duplicateCrewLabels,
    signature,
  };
}

function splitMiddleEllipsis(text: string): { head: string; tail: string } | null {
  if (text.length <= 18) return null;
  const dotIdx = text.lastIndexOf(".");
  const extLen = dotIdx > 0 && text.length - dotIdx <= 10 ? text.length - dotIdx : 0;
  const tailLen = Math.min(Math.max(extLen + 6, 10), Math.floor(text.length / 2), 18);
  return {
    head: text.slice(0, text.length - tailLen),
    tail: text.slice(-tailLen),
  };
}

function shortIdSuffix(id: string): string {
  return id.length > 6 ? id.slice(-4) : id;
}

interface SavedEditorCursor {
  readonly bookmark: ReturnType<Editor["state"]["selection"]["getBookmark"]>;
  readonly scrollTop: number;
  readonly scrollLeft: number;
}

function FileReselectSearch({
  projectId,
  slot,
  query,
  onQueryChange,
  onPick,
}: {
  projectId: string;
  slot: string | null | undefined;
  query: string;
  onQueryChange: (next: string) => void;
  onPick: (path: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const inputRef = useRef<HTMLInputElement>(null);
  const files = useQuery({
    ...filesQuery(projectId, slot ?? null, query),
    enabled: !!projectId,
    retry: false,
  });

  useLayoutEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="grid gap-1.5">
      <input
        ref={inputRef}
        aria-label={t("inlineRefSearchFiles")}
        placeholder={t("inlineRefSearchFiles")}
        className="w-full rounded border border-hairline bg-canvas px-2 py-1.5 text-xs text-primary placeholder:text-secondary focus-visible:outline-2 focus-visible:outline-blue"
        value={query}
        onChange={event => onQueryChange(event.target.value)}
      />
      {files.isError ? (
        <div role="alert" className="grid justify-items-start gap-1.5 py-1 text-xs text-amber">
          <span>{t("inlineRefSearchError")}</span>
          <Button size="xs" variant="outline" onClick={() => void files.refetch()}>
            {t("retryFiles")}
          </Button>
        </div>
      ) : files.isPending ? (
        <p className="px-1 py-1.5 text-xs text-secondary">{t("inlineRefLoading")}</p>
      ) : files.data.items.length ? (
        <div className="grid max-h-48 gap-0.5 overflow-y-auto">
          {files.data.items.map(({ path }) => (
            <Button
              key={path}
              variant="ghost"
              size="sm"
              disabled={files.isFetching || files.isPlaceholderData}
              title={path}
              className="h-auto w-full justify-start break-all px-2 py-1.5 text-left text-xs font-normal"
              onClick={() => {
                if (!files.isSuccess || files.isFetching || files.isPlaceholderData) return;
                onPick(path);
              }}
            >
              <span data-i18n-preserve>{path}</span>
            </Button>
          ))}
        </div>
      ) : (
        <p className="px-1 py-1.5 text-xs text-secondary">{t("inlineRefNoMatch")}</p>
      )}
      <Popover.Close render={<Button variant="ghost" size="sm" className="justify-self-end text-secondary" />}>
        {t("teamModalCancel")}
      </Popover.Close>
    </div>
  );
}

function restoreEditorCursor(editor: Editor, saved: SavedEditorCursor | null) {
  if (!canFocusEditorInstance(editor)) return;
  if (saved) {
    try {
      const selection = saved.bookmark.resolve(editor.state.doc);
      if (!selection.eq(editor.state.selection)) {
        editor.view.dispatch(editor.state.tr.setSelection(selection).setMeta("addToHistory", false));
      }
    } catch {
      // Ignore if the document changed while the popover was open.
    }
  }
  // Use view.focus() so ProseMirror syncs DOMSelection immediately instead of deferring 20ms in handlers.focus.
  editor.view.focus();
  if (saved) {
    editor.view.dom.scrollTo({ top: saved.scrollTop, left: saved.scrollLeft, behavior: "instant" });
  }
}

function canFocusEditorInstance(editor: Editor): boolean {
  return !editor.isDestroyed && editor.isEditable && editor.view.dom.isConnected && !editor.view.dom.closest("[inert]");
}

function applyFileReplacement(editor: Editor, pos: number | undefined, currentValue: string, nextPath: string): boolean {
  if (pos === undefined || editor.isDestroyed || !editor.isEditable) return false;
  const current = editor.state.doc.nodeAt(pos);
  if (!current || current.type.name !== "composerChip" || current.attrs.kind !== "file" || current.attrs.value !== currentValue) {
    return false;
  }
  const nextAttrs = {
    ...current.attrs,
    value: nextPath,
    label: nextPath.split("/").at(-1) || nextPath,
    status: "active",
    reason: null,
  };
  const tr = closeHistory(editor.state.tr).setNodeMarkup(pos, undefined, nextAttrs);
  const nextPos = Math.min(pos + current.nodeSize, tr.doc.content.size);
  tr.setSelection(TextSelection.create(tr.doc, nextPos)).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
}

function deleteChipAt(editor: Editor, pos: number | undefined, nodeSize: number) {
  if (pos === undefined || editor.isDestroyed || !editor.isEditable) return;
  editor.view.dispatch(closeHistory(editor.state.tr.delete(pos, pos + nodeSize)).scrollIntoView());
  editor.view.dispatch(closeHistory(editor.state.tr));
  if (canFocusEditorInstance(editor)) editor.view.focus();
}

export interface InlineReferenceChipProps extends NodeViewProps {
  readonly invalidOverride?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  readonly titleOverride?: ReactNode;
  readonly bodyOverride?: ReactNode;
  readonly extraActions?: ReactNode;
}

export function InlineReferenceChip({
  node,
  selected,
  editor,
  getPos,
  invalidOverride,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  titleOverride,
  bodyOverride,
  extraActions,
}: InlineReferenceChipProps) {
  const { t } = useTranslation("workbench");
  const ctx = useContext(InlineReferenceContext);
  const scope = useContext(ReferenceScope);
  const [internalOpen, setInternalOpen] = useState(false);
  const [search, setSearch] = useState<{ query: string; scopeKey: string } | null>(null);
  const savedCursorRef = useRef<SavedEditorCursor | null>(null);
  const openScopeKeyRef = useRef<string | null>(null);

  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  const rawKind = node.attrs.kind;
  const kind: InlineReferenceKind = isInlineReferenceKind(rawKind) ? rawKind : "file";
  const label = String(node.attrs.label ?? "");
  const value = String(node.attrs.value ?? "");
  const meta = node.attrs.meta ? String(node.attrs.meta) : undefined;
  const skillPath = node.attrs.skillPath ? String(node.attrs.skillPath) : undefined;
  const status = node.attrs.status ? String(node.attrs.status) : "active";
  const reason = node.attrs.reason ? String(node.attrs.reason) : undefined;

  const isFile = kind === "file";
  const isDirectory = isFile && value.endsWith("/");
  const isSkill = kind === "skill";
  const isExecution = !isFile && !isSkill;
  const scopeKey = scope?.scopeKey ?? "";

  useLayoutEffect(() => {
    if (!open) {
      openScopeKeyRef.current = null;
      return;
    }
    if (openScopeKeyRef.current !== null && openScopeKeyRef.current !== scopeKey) {
      savedCursorRef.current = null;
      setSearch(null);
      setOpen(false);
      return;
    }
    openScopeKeyRef.current = scopeKey;
  }, [open, scopeKey, setOpen]);

  const scopeValidationStatus: ReferenceValidationStatus | undefined =
    isFile && scope?.enabled
      ? scope.fileStatus
      : isSkill && scope?.enabled
        ? scope.status
        : undefined;

  const invalid = invalidOverride ?? (
    isFile && scope?.enabled
      ? scope.fileStatus === "ready" && (scope.invalidFiles?.includes(value) ?? false)
      : isSkill && scope?.enabled
        ? scope.status === "ready" && (scope.invalidSkillKeys?.includes(skillChipKey(value, skillPath)) ?? false)
        : status !== "active"
  );

  const chipState: "invalid" | ReferenceValidationStatus | "active" = invalid
    ? "invalid"
    : scopeValidationStatus && scopeValidationStatus !== "ready"
      ? scopeValidationStatus
      : "active";

  const matchedAgent = kind === "target"
    ? ctx.agents.find(agent => executionTargetKey(agent.selection) === value)
    : undefined;
  const matchedSkill = kind === "skill"
    ? ctx.skills.find(skill => skill.name === value && (!skillPath || skill.path === skillPath))
    : undefined;
  const matchedPreset = kind === "preset"
    ? ctx.presetMentions.find(item => item.id === value)
    : undefined;
  const matchedCrew = kind === "crew"
    ? ctx.crewMentions.find(item => item.id === value)
    : undefined;

  const displayBase = (() => {
    if (isFile) {
      return ctx.displayMeta.fileLabels.get(value) || label || value;
    }
    if (kind === "target") {
      const hint = matchedAgent?.instanceHint;
      return hint ? `${hint} · ${label || value}` : (label || value);
    }
    if (kind === "skill") {
      const skillName = label || value;
      const disambig = ctx.displayMeta.skillDisambiguators.get(skillChipKey(value, skillPath));
      if (disambig) return `${skillName} (${disambig})`;
      return skillName;
    }
    if (kind === "preset") {
      const base = label || value;
      if (ctx.displayMeta.duplicatePresetLabels.has(label)) {
        return `${base} · ${meta || matchedPreset?.modelLabel || shortIdSuffix(value)}`;
      }
      return base;
    }
    if (kind === "crew") {
      const base = label || value;
      if (ctx.displayMeta.duplicateCrewLabels.has(label)) {
        return `${base} · ${shortIdSuffix(value)}`;
      }
      return base;
    }
    return label || value;
  })();

  const displayText = isFile ? displayBase : `${kind === "skill" ? "$" : "@"}${displayBase}`;
  const fullName = isFile ? value || label : `${kind === "skill" ? "$" : "@"}${label || value}`;

  const kindLabel = isDirectory
    ? t("inlineRefDirectory")
    : isFile
      ? t("inlineRefFile")
      : kind === "skill"
        ? t("inlineRefSkill")
        : kind === "preset"
          ? t("presetTagLabel")
          : kind === "crew"
            ? t("crewTagLabel")
            : t("targetTagLabel");

  const statusLabel = status === "missing"
    ? t("executionMentionMissing")
    : status === "forbidden"
      ? t("executionMentionForbidden")
      : status === "unavailable"
        ? t("executionMentionUnavailable")
        : undefined;

  const showPresetUserIcon = kind === "preset" && ctx.displayMeta.presetCollidesWithCrew.has(label);

  const Icon = invalid
    ? CircleAlert
    : isDirectory
      ? Folder
      : isFile
        ? FileText
        : kind === "crew"
          ? Users
          : kind === "target"
            ? Cpu
            : showPresetUserIcon
              ? User
              : null;

  const useWarningTone = invalid && (isFile || isSkill);
  const useDangerTone = invalid && isExecution;

  const toneClass = useWarningTone
    ? "bg-amber-soft text-amber hover:bg-amber-soft"
    : useDangerTone
      ? "bg-danger-soft text-danger hover:bg-danger-soft"
      : kind === "crew" || kind === "preset"
        ? "text-amber hover:bg-amber-soft"
        : kind === "skill"
          ? "font-mono-code text-stale hover:bg-stale-soft"
          : kind === "target"
            ? "text-blue hover:bg-blue-soft"
            : "bg-active text-primary hover:bg-hover";

  const selectedClass = selected
    ? useWarningTone
      ? "ring-2 ring-amber"
      : useDangerTone
        ? "ring-2 ring-danger"
        : "ring-2 ring-blue/70"
    : "";

  const split = isFile ? splitMiddleEllipsis(displayText) : null;

  const stateHint = chipState === "checking"
    ? t("checkingInputs")
    : chipState === "paused"
      ? t("inlineRefOfflineReason")
      : chipState === "failed"
        ? t("inlineRefCheckFailedReason")
        : chipState === "workspace_failed"
          ? t("inlineRefWorkspaceUnavailableReason")
          : chipState === "isolated"
            ? t("inlineRefIsolatedReason")
            : undefined;

  const titleParts: string[] = [isFile ? (value || label) : displayText];
  if (kind === "skill" && skillPath) titleParts.push(skillPath);
  if (kind === "skill" && matchedSkill) {
    titleParts.push(matchedSkill.scope === "project" ? t("skillProject") : t("skillGlobal"));
  }
  if (meta && !displayBase.includes(meta)) titleParts.push(meta);
  if (statusLabel) titleParts.push(statusLabel);
  if (reason) titleParts.push(reason);
  if (invalid && isFile) {
    titleParts.push(t(isDirectory ? "inlineRefDirectoryUnavailableTitle" : "inlineRefFileUnavailableTitle"));
  } else if (invalid && isSkill) {
    titleParts.push(t("inlineRefSkillUnavailableTitle"));
  } else if (stateHint) {
    titleParts.push(stateHint);
  }

  const ariaLabel = invalid
    ? t("inlineRefInvalidSr", { label: `${kindLabel} ${fullName}` })
    : chipState === "checking"
      ? t("inlineRefCheckingSr", { label: `${kindLabel} ${fullName}` })
      : chipState === "paused" || chipState === "failed" || chipState === "workspace_failed"
        ? t("inlineRefUnconfirmedSr", { label: `${kindLabel} ${fullName}` })
        : `${kindLabel} ${fullName}`;

  const detailTitle = titleOverride ?? (
    invalid
      ? isDirectory
        ? t("inlineRefDirectoryUnavailableTitle")
        : isFile
          ? t("inlineRefFileUnavailableTitle")
          : isSkill
            ? t("inlineRefSkillUnavailableTitle")
            : t("inlineRefUnavailableTitle")
      : chipState === "checking"
        ? t("inlineRefCheckingTitle")
        : chipState === "paused" || chipState === "failed" || chipState === "workspace_failed"
          ? t("inlineRefUnconfirmedTitle")
          : fullName
  );

  const detailLines: string[] = [];
  if (isFile) {
    detailLines.push(value || label);
    if (invalid) {
      detailLines.push(t(isDirectory ? "inlineRefDirectoryUnavailableReason" : "inlineRefFileUnavailableReason"));
    } else if (chipState === "checking") {
      detailLines.push(t("checkingInputs"));
    } else if (chipState === "paused") {
      detailLines.push(t("inlineRefOfflineReason"));
    } else if (chipState === "failed") {
      detailLines.push(t("inlineRefCheckFailedReason"));
    } else if (chipState === "workspace_failed") {
      detailLines.push(t("inlineRefWorkspaceUnavailableReason"));
    } else if (chipState === "isolated") {
      detailLines.push(t("inlineRefIsolatedReason"));
    } else if (chipState === "unchecked") {
      detailLines.push(t("inlineRefUncheckedReason"));
    }
  } else if (kind === "skill") {
    if (skillPath) detailLines.push(skillPath);
    if (matchedSkill) {
      detailLines.push(t("inlineRefSource", {
        source: matchedSkill.scope === "project" ? t("skillProject") : t("skillGlobal"),
      }));
    }
    if (matchedSkill?.description) detailLines.push(matchedSkill.description);
    if (detailLines.length === 0) detailLines.push(fullName);
    if (invalid) {
      detailLines.push(t("inlineRefSkillUnavailableReason"));
    } else if (chipState === "checking") {
      detailLines.push(t("checkingInputs"));
    } else if (chipState === "paused") {
      detailLines.push(t("inlineRefOfflineReason"));
    } else if (chipState === "failed") {
      detailLines.push(t("inlineRefCheckFailedReason"));
    } else if (chipState === "workspace_failed") {
      detailLines.push(t("inlineRefWorkspaceUnavailableReason"));
    }
  } else if (kind === "preset") {
    if (matchedPreset?.modelLabel || meta) {
      const optionPart = matchedPreset?.optionLabel ? ` · ${matchedPreset.optionLabel}` : "";
      detailLines.push(`${matchedPreset?.modelLabel ?? meta}${optionPart}`);
    }
    if (matchedPreset?.description) detailLines.push(matchedPreset.description);
    if (detailLines.length === 0) detailLines.push(fullName);
  } else if (kind === "crew") {
    if (matchedCrew) {
      detailLines.push(t("crewMembersCount", { count: matchedCrew.presetCount }));
      if (matchedCrew.invalidCount) {
        detailLines.push(t("crewInvalidMembers", { count: matchedCrew.invalidCount }));
      }
      if (matchedCrew.description) detailLines.push(matchedCrew.description);
    } else if (meta) {
      detailLines.push(meta);
    } else {
      detailLines.push(fullName);
    }
  } else if (kind === "target") {
    if (matchedAgent) {
      const source = matchedAgent.instanceHint
        ? `${matchedAgent.instanceLabel} · ${matchedAgent.instanceHint}`
        : matchedAgent.instanceLabel;
      detailLines.push(`${source} / ${matchedAgent.modelLabel}`);
      if (matchedAgent.optionLabel) detailLines.push(matchedAgent.optionLabel);
    } else {
      detailLines.push(meta ? `${fullName} · ${meta}` : fullName);
    }
  }
  if (statusLabel && !((isFile || isSkill) && invalid)) {
    detailLines.push(reason ? `${statusLabel} · ${reason}` : statusLabel);
  }

  function captureCursor() {
    if (editor.isDestroyed) return;
    savedCursorRef.current = {
      bookmark: editor.state.selection.getBookmark(),
      scrollTop: editor.view.dom.scrollTop,
      scrollLeft: editor.view.dom.scrollLeft,
    };
  }

  function replaceThisFile(path: string) {
    if (!search || search.scopeKey !== scopeKey) return;
    if (!applyFileReplacement(editor, getPos(), value, path)) return;
    savedCursorRef.current = null;
    setSearch(null);
    setOpen(false);
    if (canFocusEditorInstance(editor)) editor.view.focus();
  }

  const canReselect = isFile && !isDirectory && Boolean(scope?.projectId) && editor.isEditable;
  const canRetry = (chipState === "failed" || chipState === "paused") && Boolean(scope?.onRetry);
  const activeSearch = search && search.scopeKey === scopeKey ? search : null;

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex max-w-[min(24rem,calc(100%-2.5em))] align-baseline">
      <Popover.Root
        open={open}
        onOpenChange={(next, eventDetails) => {
          if (next) {
            openScopeKeyRef.current = scopeKey;
            if (!savedCursorRef.current) captureCursor();
          } else {
            const outside = eventDetails.reason === "outside-press" || eventDetails.reason === "focus-out";
            const saved = savedCursorRef.current;
            setSearch(null);
            openScopeKeyRef.current = null;
            savedCursorRef.current = null;
            // Restore selection and sync DOMSelection synchronously on Cancel/Escape without stealing focus on outside close.
            if (!outside) restoreEditorCursor(editor, saved);
          }
          setOpen(next);
        }}
      >
        <Popover.Trigger
          type="button"
          data-inline-ref-kind={kind}
          data-inline-ref-invalid={invalid ? "true" : undefined}
          data-inline-ref-state={chipState}
          aria-busy={chipState === "checking" || undefined}
          title={titleParts.join(" · ")}
          aria-label={ariaLabel}
          onPointerDownCapture={() => {
            if (!open) captureCursor();
          }}
          onKeyDownCapture={event => {
            if (!open && (event.key === "Enter" || event.key === " ")) captureCursor();
          }}
          className={cn(
            "inline-flex max-w-full cursor-pointer items-baseline gap-1 rounded-sm px-1 py-0 text-[1em]/[1.45] font-medium select-none motion-interactive hover:underline focus-visible:outline-2 focus-visible:outline-offset-0",
            useWarningTone
              ? "focus-visible:outline-amber"
              : useDangerTone
                ? "focus-visible:outline-danger"
                : "focus-visible:outline-blue",
            toneClass,
            selectedClass,
          )}
        >
          {Icon && <Icon className="size-3 shrink-0 self-center" aria-hidden="true" />}
          {split ? (
            <span data-i18n-preserve className="flex min-w-0 items-baseline">
              <span className="min-w-0 truncate">{split.head}</span>
              <span className="shrink-0 whitespace-nowrap">{split.tail}</span>
            </span>
          ) : (
            <span data-i18n-preserve className={cn("min-w-0 truncate", status === "missing" && isExecution && "line-through")}>
              {displayText}
            </span>
          )}
        </Popover.Trigger>
        <MaterialPortal as={Popover.Portal}>
          <Popover.Positioner sideOffset={6} collisionPadding={12} className="z-50">
            <Popover.Popup
              finalFocus={false}
              className={popoverSurfaceClass("w-72 max-w-[calc(100vw-24px)] p-3 text-sm")}
            >
              <div className="flex items-start justify-between gap-2">
                <Popover.Title className="min-w-0 [overflow-wrap:anywhere] font-medium text-primary">
                  {detailTitle}
                </Popover.Title>
                <span className="shrink-0 rounded-sm bg-active px-1.5 py-0.5 text-[11px] font-medium text-secondary">
                  {kindLabel}
                </span>
              </div>
              <Popover.Description render={<div />} className="my-2 space-y-1 [overflow-wrap:anywhere] text-xs leading-5 text-secondary">
                {detailLines.map((line, idx) => (
                  <p key={idx} data-i18n-preserve={isFile && idx === 0 ? true : undefined}>{line}</p>
                ))}
              </Popover.Description>
              {bodyOverride ?? (activeSearch && scope?.projectId ? (
                <FileReselectSearch
                  projectId={scope.projectId}
                  slot={scope.slot}
                  query={activeSearch.query}
                  onQueryChange={query => setSearch({ query, scopeKey })}
                  onPick={replaceThisFile}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  {canRetry && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={scope?.retrying}
                      onClick={() => scope?.onRetry?.()}
                    >
                      {t("retryFiles")}
                    </Button>
                  )}
                  {canReselect && (
                    <Button
                      size="sm"
                      onClick={() => setSearch({ query: "", scopeKey })}
                    >
                      {t("inlineRefReselect")}
                    </Button>
                  )}
                  {extraActions}
                  {editor.isEditable && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const pos = getPos();
                        savedCursorRef.current = null;
                        setSearch(null);
                        setOpen(false);
                        deleteChipAt(editor, pos, node.nodeSize);
                      }}
                    >
                      {t("inlineRefRemove")}
                    </Button>
                  )}
                  <Popover.Close
                    render={<Button variant="ghost" size="sm" className="ml-auto text-secondary" />}
                  >
                    {t("teamModalCancel")}
                  </Popover.Close>
                </div>
              ))}
            </Popover.Popup>
          </Popover.Positioner>
        </MaterialPortal>
      </Popover.Root>
    </NodeViewWrapper>
  );
}
