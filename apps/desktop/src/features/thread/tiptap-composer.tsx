import type { DraftSession, ThreadInput } from "./draft-store";
import type { Editor, JSONContent } from "@tiptap/core";
import { executionTargetKey, serializePromptFragments, type CitationFragment, type PromptFragment } from "@workloom/contracts";
import { handleInternalComposerCopy, pasteInternalComposerSlice, pastedContent } from "./reference-clipboard";
import { useTranslation } from "react-i18next";
import { EditorContent, useEditor } from "@tiptap/react";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { ArrowUp, ChevronLeft, ChevronRight, CircleAlert, Paperclip } from "lucide-react";
import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { AnimatedHeight } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { COMPOSER_EDITOR_EXTENSIONS, ComposerAgents, setComposerTwoStepBackspace } from "./composer-chip-extension";
import {
  EMPTY_REFERENCE_DISPLAY_META,
  InlineReferenceContext,
  computeReferenceDisplayMeta,
  isInlineReferenceKind,
  type InlineReferenceKind,
} from "./inline-reference-chip";
import { ReferenceScope, skillChipKey, type ReferenceScopeValue } from "./reference-scope";
import { useRunClickGuard } from "./composer-action";
import { useEditorContent } from "./use-editor-content";
import { composerChips, docHasCitationBlock, extractPromptFragments, insertCitationBlock, insertComposerChip, insertPlainQuoteText, handleComposerKeyDown, setEditorPlainContent, useComposerEditableSync, useComposerPromptHistory, useComposerShellFocus, type ComposerKeydownBridge } from "./composer-ergonomics";
import {
  defaultSlashCommands,
  detectComposerTrigger,
  filterComposerAgents,
  filterComposerSkills,
  filterCrewMentions,
  filterMemberMentions,
  filterPresetMentions,
  filterSlashCommands,
  type ComposerAgentCandidate,
  type ComposerCrewMentionCandidate,
  type ComposerFileCandidate,
  type ComposerFileSearchState,
  type ComposerMemberMentionCandidate,
  type ComposerPresetMentionCandidate,
  type ComposerSkillCandidate,
  type ComposerSlashCommand,
  type ComposerTriggerMatch,
} from "./composer-trigger";
import { ComposerTriggerMenu } from "./composer-trigger-menu";

// Window-local and tied to this exact draft revision, never serialized or shared.
type ComposerDraft = DraftSession | ThreadInput;
const draftSelections = new WeakMap<object, { bookmark: ReturnType<Editor["state"]["selection"]["getBookmark"]>; scrollTop: number }>();

export interface ComposerFocusHandle {
  readonly dismissTrigger?: () => boolean;
  readonly insertTrigger?: (prefix: "@" | "$") => void;
  readonly insertCitation?: (fragment: CitationFragment, options?: { readonly focus?: boolean | undefined }) => boolean;
  readonly insertPlainQuote?: (text: string) => boolean;
  readonly contains: (node: Node | null) => boolean;
  readonly focus: () => boolean;
}

export interface ComposerSubmission {
  readonly prompt: string;
  readonly chipDoc?: JSONContent | undefined;
  readonly promptFragments?: readonly PromptFragment[];
}

export interface TiptapComposerProps {
  compact?: boolean;
  inlineReferences?: boolean;
  inputId?: string;
  referenceOnly?: boolean;
  editorRef?: RefObject<ComposerFocusHandle | null> | undefined;
  value?: string;
  chipDoc?: JSONContent | undefined;
  rejectedId?: string | undefined;
  primaryAction?: ReactNode | ((submit: (invert?: boolean) => void) => ReactNode);
  onEscape?: () => void;
  initialText?: string;
  placeholder?: string;
  projectName?: string | undefined;
  fileState: ComposerFileSearchState;
  presetMentions?: readonly ComposerPresetMentionCandidate[];
  crewMentions?: readonly ComposerCrewMentionCandidate[];
  memberMentions?: readonly ComposerMemberMentionCandidate[];
  invalidExecutionRefs?: Readonly<Record<string, { status: "active" | "missing" | "forbidden" | "unavailable"; reason?: string }>>;
  agents?: readonly ComposerAgentCandidate[];
  commands?: readonly ComposerSlashCommand[];
  catalogReady?: boolean;
  skills?: readonly ComposerSkillCandidate[];
  disabled?: boolean;
  onAddAttachment?: () => void;
  attachmentTray?: ReactNode;
  queueTray?: ReactNode;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  onNativeEdit?: (() => void) | undefined;
  onChange?: (serializedText: string, chipDoc?: JSONContent) => void;
  onCatalogTrigger?: (kind: "command" | "skill" | undefined) => void;
  onQueryFiles?: (query: string) => void;
  onCloseFiles?: () => void;
  onRetryFiles?: (() => void) | undefined;
  onSubmit?: (submission: ComposerSubmission, invert: boolean) => void;
  onSlashCommand?: (command: ComposerSlashCommand) => void;
  onSelectSkill?: (skill: ComposerSkillCandidate) => void;
  onPasteFiles?: (files: readonly File[]) => void;
  onLongTextPaste?: (text: string) => boolean;
  selectionOwner?: Pick<ThreadInput, "prompt" | "chipDoc"> | undefined;
  inputLabel?: string | undefined;
  draftSession?: ComposerDraft | undefined;
  historyKey?: string | undefined;
  promptHistory?: readonly string[] | undefined;
  olderPrompts?: (() => Promise<readonly string[]>) | undefined;
}

interface DocChipSnapshot {
  readonly pos: number;
  readonly kind: InlineReferenceKind;
  readonly value: string;
  readonly label: string;
  readonly skillPath: string | undefined;
  readonly status: string;
}

interface BlockedChipOccurrence {
  readonly key: string;
  readonly pos: number;
  readonly kind: InlineReferenceKind;
  readonly value: string;
  readonly skillPath: string | undefined;
  readonly label: string;
}

interface LocateState {
  readonly pos: number;
  readonly kind: InlineReferenceKind;
  readonly value: string;
  readonly skillPath: string | undefined;
  readonly scopeKey: string;
  readonly draftId: string | undefined;
  readonly historyKey: string | undefined;
  readonly announced: {
    readonly index: number;
    readonly total: number;
    readonly label: string;
  } | null;
}

function mapUntouchedChipPos(pos: number, transactions: readonly Transaction[]): number | null {
  let nextPos = pos;
  for (const tr of transactions) {
    if (!tr.docChanged) continue;
    const start = tr.mapping.mapResult(nextPos, 1);
    const end = tr.mapping.mapResult(nextPos + 1, -1);
    if (start.deleted || start.deletedAfter || end.deleted || end.deletedBefore || end.pos - start.pos !== 1) {
      return null;
    }
    nextPos = start.pos;
  }
  return nextPos;
}

function readDocChipSnapshots(editor: Editor): DocChipSnapshot[] {
  const result: DocChipSnapshot[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "composerChip") return;
    const rawKind = node.attrs.kind;
    if (!isInlineReferenceKind(rawKind)) return;
    result.push({
      pos,
      kind: rawKind,
      value: String(node.attrs.value ?? ""),
      label: String(node.attrs.label ?? node.attrs.value ?? ""),
      skillPath: typeof node.attrs.skillPath === "string" ? node.attrs.skillPath : undefined,
      status: String(node.attrs.status ?? "active"),
    });
  });
  return result;
}

function readInitialChipSnapshots(doc: JSONContent | undefined): DocChipSnapshot[] {
  const result: DocChipSnapshot[] = [];
  if (!doc?.content) return result;
  let pos = 0;
  for (const block of doc.content) {
    pos += 1;
    for (const child of block.content ?? []) {
      if (child.type === "text") {
        pos += (child.text ?? "").length;
        continue;
      }
      if (child.type === "composerChip" && child.attrs && isInlineReferenceKind(child.attrs.kind)) {
        const value = String(child.attrs.value ?? "");
        result.push({
          pos,
          kind: child.attrs.kind,
          value,
          label: String(child.attrs.label ?? value),
          skillPath: typeof child.attrs.skillPath === "string" ? child.attrs.skillPath : undefined,
          status: String(child.attrs.status ?? "active"),
        });
      }
      pos += 1;
    }
    pos += 1;
  }
  return result;
}

function computeBlockedOccurrences(
  chips: readonly DocChipSnapshot[],
  scope: ReferenceScopeValue | null,
  invalidExecutionRefs: TiptapComposerProps["invalidExecutionRefs"],
): BlockedChipOccurrence[] {
  const result: BlockedChipOccurrence[] = [];
  for (const chip of chips) {
    let isBlocked = false;
    if (chip.kind === "file") {
      isBlocked = Boolean(scope?.enabled && scope.fileStatus === "ready" && scope.invalidFiles?.includes(chip.value));
    } else if (chip.kind === "skill") {
      isBlocked = Boolean(scope?.enabled && scope.status === "ready" && scope.invalidSkillKeys?.includes(skillChipKey(chip.value, chip.skillPath)));
    } else {
      const override = invalidExecutionRefs?.[`${chip.kind}:${chip.value}`];
      const status = override ? override.status : chip.status;
      isBlocked = status !== "active";
    }
    if (isBlocked) {
      result.push({
        key: `${chip.pos}:${chip.kind}:${chip.value}`,
        pos: chip.pos,
        kind: chip.kind,
        value: chip.value,
        skillPath: chip.skillPath,
        label: chip.kind === "file" ? chip.value || chip.label : chip.label,
      });
    }
  }
  return result;
}

function isChipFullyVisible(button: HTMLElement, scrollBox: HTMLElement): boolean {
  const rect = button.getBoundingClientRect();
  const box = scrollBox.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const inBox =
    rect.top >= box.top - 1 &&
    rect.bottom <= box.bottom + 1 &&
    rect.left >= box.left - 1 &&
    rect.right <= box.right + 1;
  const inViewport =
    rect.top >= 0 &&
    rect.bottom <= window.innerHeight &&
    rect.left >= 0 &&
    rect.right <= window.innerWidth;
  return inBox && inViewport;
}

export function TiptapComposer({
  compact = false,
  inlineReferences = false,
  inputId = "message-input",
  referenceOnly = false,
  editorRef,
  value, chipDoc, rejectedId, primaryAction, onEscape, initialText = "",
  placeholder,
  projectName,
  fileState,
  presetMentions = [],
  crewMentions = [],
  memberMentions = [],
  invalidExecutionRefs,
  agents = [],
  commands,
  catalogReady = true,
  skills = [],
  disabled = false,
  onAddAttachment,
  attachmentTray,
  queueTray,
  footerLeft,
  footerRight,
  onChange,
  onNativeEdit,
  onCatalogTrigger,
  onQueryFiles,
  onCloseFiles,
  onRetryFiles,
  onSubmit,
  onSlashCommand,
  onSelectSkill,
  onPasteFiles,
  onLongTextPaste,
  draftSession, selectionOwner, inputLabel, historyKey,
  promptHistory = [], olderPrompts,
}: TiptapComposerProps) {
  const { t } = useTranslation("workbench");
  const referenceScope = useContext(ReferenceScope);
  const inputAriaLabel = inputLabel ?? t(referenceOnly ? "assistInput" : "composer");
  const [serialized, setSerialized] = useState(value ?? initialText);
  const [docChips, setDocChips] = useState<readonly DocChipSnapshot[]>(() => (inlineReferences ? readInitialChipSnapshots(chipDoc) : []));
  const [offscreenSingleKey, setOffscreenSingleKey] = useState<string | null>(null);
  const [locateState, setLocateState] = useState<LocateState | null>(null);
  const [displayMeta, setDisplayMeta] = useState(() => (inlineReferences ? computeReferenceDisplayMeta(chipDoc) : EMPTY_REFERENCE_DISPLAY_META));
  const inlineReferencesRef = useRef(inlineReferences);
  const syncDisplayMeta = useCallback((doc: JSONContent | undefined) => {
    if (!inlineReferencesRef.current) return;
    const next = computeReferenceDisplayMeta(doc);
    setDisplayMeta(prev => (prev.signature === next.signature ? prev : next));
  }, []);
  const [trigger, setTrigger] = useState<ComposerTriggerMatch | null>(null);
  useLayoutEffect(() => {
    onCatalogTrigger?.(trigger?.kind === "file" ? undefined : trigger?.kind);
  }, [onCatalogTrigger, trigger?.kind]);
  const suppressedFrom = useRef<number | null>(null);

  const { handleArrowHistory, notifyUserEdit, resetHistoryCursor } = useComposerPromptHistory(historyKey, promptHistory, olderPrompts);

  const filteredCommands = useMemo(
    () => (trigger?.kind === "command" ? filterSlashCommands(trigger.query, commands ?? defaultSlashCommands(t)) : []),
    [commands, t, trigger],
  );

  const filteredSkills = useMemo(
    () => (trigger?.kind === "command" || trigger?.kind === "skill" ? filterComposerSkills(trigger.query, skills) : []),
    [skills, trigger],
  );

  const filteredPresets = useMemo(
    () => (trigger?.kind === "file" ? filterPresetMentions(trigger.query, presetMentions) : []),
    [presetMentions, trigger],
  );
  const filteredCrews = useMemo(
    () => (trigger?.kind === "file" ? filterCrewMentions(trigger.query, crewMentions) : []),
    [crewMentions, trigger],
  );
  const filteredMembers = useMemo(
    () => (trigger?.kind === "file" ? filterMemberMentions(trigger.query, memberMentions) : []),
    [memberMentions, trigger],
  );
  const filteredAgents = useMemo(
    () => (trigger?.kind === "file" ? filterComposerAgents(trigger.query, agents) : []),
    [agents, trigger],
  );

  const selectablePresets = useMemo(() => filteredPresets.filter(item => item.status === "ready"), [filteredPresets]);
  const selectableCrews = useMemo(() => filteredCrews.filter(item => item.status === "ready"), [filteredCrews]);
  const selectableMembers = useMemo(() => filteredMembers.filter(item => item.status === "ready"), [filteredMembers]);
  const selectableAgents = useMemo(
    () => filteredAgents.filter(agent => agent.availability === "ready"),
    [filteredAgents],
  );

  const [activeKey, setActiveKey] = useState<string>();
  const bridgeRef = useRef<ComposerKeydownBridge>({
    trigger: null, captureSelection: false, move: () => {}, choose: undefined,
    dismissTrigger: () => false, handleHistoryKey: () => false, submit: () => {},
  });

  const dismissTrigger = useCallback(() => {
    const current = bridgeRef.current.trigger;
    if (!current) return false;
    suppressedFrom.current = current.from;
    setTrigger(null);
    if (current.kind === "file") onCloseFiles?.();
    return true;
  }, [onCloseFiles]);

  const syncTrigger = useCallback(
    (editorInstance: NonNullable<ReturnType<typeof useEditor>>) => {
      const { selection } = editorInstance.state;
      if (!selection.empty) {
        setTrigger(null);
        return;
      }
      const { $from } = selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\0", node =>
        node.type.name === "hardBreak" ? "\n" : "\0",
      );
      const isFirstBlock = $from.index(0) === 0;
      const detected = detectComposerTrigger(textBefore, $from.pos, isFirstBlock);
      if (!detected) {
        setTrigger(null);
        suppressedFrom.current = null;
        return;
      }
      if (detected.from === suppressedFrom.current) {
        setTrigger(null);
        return;
      }
      setTrigger(detected);
      setActiveKey(undefined);
      if (detected.kind === "file") {
        onQueryFiles?.(detected.query);
      }
    },
    [onQueryFiles],
  );

  // Start empty editors from a document instead of parsing empty HTML on each switch.
  const editor = useEditor({
    editable: !disabled,
    content: chipDoc ?? (initialText ? `<p>${initialText.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` : { type: "doc", content: [{ type: "paragraph" }] }),
    extensions: COMPOSER_EDITOR_EXTENSIONS,
    editorProps: {
      // The caret in a single empty paragraph is already visible. Measuring it on focus
      // forces layout of the newly mounted transcript before the browser can paint.
      handleScrollToSelection: view => view.state.doc.childCount === 1 && view.state.doc.firstChild?.content.size === 0,
      attributes: {
        id: inputId,
        "data-i18n-preserve": "",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": inputAriaLabel,
        class: "field-editor -m-1 block min-h-[calc(45.5px+0.5rem)] max-h-52 overflow-y-auto p-1 text-[15px]/[1.6] text-primary",
      },
      handleDOMEvents: {
        copy: (view, event) => (inlineReferencesRef.current ? handleInternalComposerCopy(view, event) : false),
        cut: (view, event) => (inlineReferencesRef.current ? handleInternalComposerCopy(view, event) : false),
      },
      // ProseMirror's default plain-text parser merges consecutive newlines.
      // An open slice joins the outer lines to the existing selection's edges.
      clipboardTextParser(text, context) {
        const schema = context.doc.type.schema;
        const lines = text.split(/\r\n?|\n/).map(line =>
          schema.node("paragraph", null, line ? schema.text(line) : undefined));
        return new Slice(Fragment.fromArray(lines), 1, 1);
      },
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (inlineReferencesRef.current && data && pasteInternalComposerSlice(view, data)) {
          event.preventDefault();
          return true;
        }
        const content = data && pastedContent(data);
        if (content) {
          event.preventDefault();
          editor?.commands.insertContent(content);
          return true;
        }
        const files = Array.from(data?.files ?? []);
        if (files.length > 0 && onPasteFiles) {
          event.preventDefault();
          onPasteFiles(files);
          return true;
        }
        const plain = data?.getData("text/plain") ?? "";
        if (plain && onLongTextPaste?.(plain)) {
          event.preventDefault();
          return true;
        }
        if (data?.types.includes("text/html")) {
          if (plain) {
            event.preventDefault();
            editor?.commands.insertContent({ type: "text", text: plain });
            return true;
          }
          if (inlineReferencesRef.current) {
            event.preventDefault();
            return true;
          }
        }
        return false;
      },
      handleKeyDown: (view, event) => handleComposerKeyDown(view, event, bridgeRef.current),
    },
    onCreate: ({ editor: instance }) => {
      setComposerTwoStepBackspace(instance, inlineReferencesRef.current);
      syncDisplayMeta(instance.getJSON());
      if (inlineReferencesRef.current) setDocChips(readDocChipSnapshots(instance));
      const owner = draftSession ?? selectionOwner;
      if (initialText && !(owner && draftSelections.has(owner))) {
        instance.commands.setTextSelection(instance.state.doc.content.size);
        syncTrigger(instance);
      }
    },
    // Tiptap suppresses update for equal documents. Replacing a selection with
    // the same text is still a new draft; controlled writes use preventUpdate.
    onTransaction: ({ editor: instance, transaction, appendedTransactions }) => {
      if (!transaction.docChanged && !appendedTransactions.some(tr => tr.docChanged)) return;
      const doc = instance.getJSON();
      const chips = composerChips(doc);
      syncDisplayMeta(doc);
      if (inlineReferencesRef.current) {
        setDocChips(readDocChipSnapshots(instance));
        setLocateState(prev => {
          if (!prev) return null;
          const nextPos = mapUntouchedChipPos(prev.pos, [transaction, ...appendedTransactions]);
          if (nextPos === null) return null;
          const node = instance.state.doc.nodeAt(nextPos);
          if (!node || node.type.name !== "composerChip" || node.attrs.kind !== prev.kind || String(node.attrs.value ?? "") !== prev.value) {
            return null;
          }
          const skillPath = typeof node.attrs.skillPath === "string" ? node.attrs.skillPath : undefined;
          if (skillPath !== prev.skillPath) return null;
          return nextPos === prev.pos ? prev : { ...prev, pos: nextPos };
        });
      }
      if (transaction.getMeta("preventUpdate")) return syncTrigger(instance);
      const hasCitations = docHasCitationBlock(doc);
      const hasStructured = chips.length > 0 || hasCitations;
      const nextText = hasCitations
        ? serializePromptFragments(extractPromptFragments(doc))
        : instance.getText({ blockSeparator: "\n" });
      notifyUserEdit(nextText);
      setSerialized(nextText);
      onChange?.(nextText, hasStructured ? doc : undefined);
      syncTrigger(instance);
    },
    onSelectionUpdate: ({ editor: instance }) => {
      syncTrigger(instance);
    },
  });

  useLayoutEffect(() => {
    if (!editorRef) return;
    editorRef.current = editor && !editor.isDestroyed
      ? {
          dismissTrigger,
          insertTrigger: prefix => {
            editor.chain().focus("end").insertContent((editor.isEmpty ? "" : " ") + prefix).run();
          },
          insertCitation: (fragment, options) => insertCitationBlock(editor, fragment, options),
          insertPlainQuote: text => insertPlainQuoteText(editor, text),
          contains: node => editor.view.dom.contains(node),
          focus: () => {
            const dom = editor.view.dom;
            if (editor.isDestroyed || !editor.isEditable || !dom.isConnected || dom.closest("[inert]")) return false;
            editor.view.focus();
            return true;
          },
        }
      : null;
    return () => { editorRef.current = null; };
  }, [dismissTrigger, editor, editorRef]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dom.setAttribute("aria-label", inputAriaLabel);
  }, [editor, inputAriaLabel]);

  useComposerEditableSync(editor, disabled);

  useLayoutEffect(() => {
    inlineReferencesRef.current = inlineReferences;
    if (!editor || editor.isDestroyed) return;
    setComposerTwoStepBackspace(editor, inlineReferences);
    if (inlineReferences) syncDisplayMeta(editor.getJSON());
  }, [editor, inlineReferences, syncDisplayMeta]);

  const blockedOccurrences = useMemo(
    () => (inlineReferences && !referenceOnly ? computeBlockedOccurrences(docChips, referenceScope, invalidExecutionRefs) : []),
    [docChips, inlineReferences, invalidExecutionRefs, referenceOnly, referenceScope],
  );
  const currentScopeKey = referenceScope?.scopeKey ?? "";
  const currentDraftId = draftSession && "id" in draftSession && typeof draftSession.id === "string"
    ? draftSession.id
    : undefined;
  const matchedLocateIndex = useMemo(() => {
    if (!locateState || !inlineReferences || referenceOnly) return -1;
    if (
      locateState.scopeKey !== currentScopeKey ||
      locateState.draftId !== currentDraftId ||
      locateState.historyKey !== historyKey
    ) {
      return -1;
    }
    return blockedOccurrences.findIndex(item =>
      item.pos === locateState.pos &&
      item.kind === locateState.kind &&
      item.value === locateState.value &&
      item.skillPath === locateState.skillPath,
    );
  }, [blockedOccurrences, currentDraftId, currentScopeKey, historyKey, inlineReferences, locateState, referenceOnly]);
  const activeLocateCursor = matchedLocateIndex >= 0 ? matchedLocateIndex : null;
  const activeAnnounced =
    matchedLocateIndex >= 0 &&
    locateState?.announced !== null &&
    locateState?.announced !== undefined &&
    locateState.announced.index === matchedLocateIndex &&
    locateState.announced.total === blockedOccurrences.length &&
    locateState.announced.label === blockedOccurrences[matchedLocateIndex]!.label
      ? blockedOccurrences[matchedLocateIndex]!
      : null;
  const locateAnnouncement = activeAnnounced
    ? t("inlineRefLocateAnnounce", {
        current: matchedLocateIndex + 1,
        total: blockedOccurrences.length,
        label: activeAnnounced.label,
      })
    : "";

  if (locateState) {
    if (matchedLocateIndex < 0) {
      setLocateState(null);
    } else if (locateState.announced && !activeAnnounced) {
      setLocateState({ ...locateState, announced: null });
    }
  }

  const singleBlocked = blockedOccurrences.length === 1 ? blockedOccurrences[0]! : null;
  const singleBlockedPos = singleBlocked?.pos ?? null;
  const singleBlockedKey = singleBlocked?.key ?? null;

  useEffect(() => {
    if (!editor || editor.isDestroyed || singleBlockedPos === null || singleBlockedKey === null) return;
    const scrollBox = editor.view.dom;
    let rafId: number | null = null;
    const measure = () => {
      rafId = null;
      if (editor.isDestroyed) return;
      const nodeDom = editor.view.nodeDOM(singleBlockedPos);
      const button = nodeDom instanceof HTMLElement
        ? nodeDom.querySelector<HTMLElement>("button[data-inline-ref-kind]")
        : null;
      const next = button && !isChipFullyVisible(button, scrollBox) ? singleBlockedKey : null;
      setOffscreenSingleKey(prev => (prev === next ? prev : next));
    };
    const schedule = () => {
      if (rafId === null) rafId = requestAnimationFrame(measure);
    };
    schedule();
    scrollBox.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(scrollBox);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      scrollBox.removeEventListener("scroll", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [editor, singleBlockedKey, singleBlockedPos]);

  const locateOccurrence = useCallback((index: number) => {
    if (!editor || editor.isDestroyed) return;
    const target = blockedOccurrences[index];
    if (!target) return;
    const nodeDom = editor.view.nodeDOM(target.pos);
    const button = nodeDom instanceof HTMLElement
      ? nodeDom.querySelector<HTMLButtonElement>("button[data-inline-ref-kind]")
      : null;
    if (!button) return;
    const scrollBox = editor.view.dom;
    const boxRect = scrollBox.getBoundingClientRect();
    const btnRect = button.getBoundingClientRect();
    if (btnRect.top < boxRect.top + 4 || btnRect.bottom > boxRect.bottom - 4) {
      const nextTop = scrollBox.scrollTop + (btnRect.top - boxRect.top) - (scrollBox.clientHeight - btnRect.height) / 2;
      scrollBox.scrollTo({ top: Math.max(0, nextTop), behavior: "instant" });
    }
    if (btnRect.left < boxRect.left + 4 || btnRect.right > boxRect.right - 4) {
      const nextLeft = scrollBox.scrollLeft + (btnRect.left - boxRect.left) - (scrollBox.clientWidth - btnRect.width) / 2;
      scrollBox.scrollTo({ left: Math.max(0, nextLeft), behavior: "instant" });
    }
    button.scrollIntoView({ block: "nearest", inline: "nearest" });
    button.focus({ preventScroll: true });
    setLocateState({
      pos: target.pos,
      kind: target.kind,
      value: target.value,
      skillPath: target.skillPath,
      scopeKey: currentScopeKey,
      draftId: currentDraftId,
      historyKey,
      announced: {
        index,
        total: blockedOccurrences.length,
        label: target.label,
      },
    });
  }, [blockedOccurrences, currentDraftId, currentScopeKey, editor, historyKey]);

  const handleEditorStateReset = useCallback(() => {
    setDocChips([]);
    setDisplayMeta(EMPTY_REFERENCE_DISPLAY_META);
    setOffscreenSingleKey(null);
    setLocateState(null);
  }, []);

  useEditorContent(editor, value, chipDoc, draftSession, handleEditorStateReset);

  const currentDraft = useEffectEvent(() => draftSession ?? selectionOwner);
  useLayoutEffect(() => {
    if (!editor) return;
    const draft = currentDraft();
    const saved = draft && draftSelections.get(draft);
    const dom = editor.view.dom;
    let visited = editor.isFocused;
    const rememberFocus = () => { visited = true; };
    dom.addEventListener("focus", rememberFocus);
    if (draft && saved && editor.isEditable && dom.isConnected) {
      editor.view.dispatch(editor.state.tr.setSelection(saved.bookmark.resolve(editor.state.doc)));
      dom.scrollTo({ top: saved.scrollTop });
      // Existing threads restore the selection, but navigation still owns focus.
      if ("id" in draft && typeof draft.id === "string") {
        dom.setAttribute("data-restored-draft", draft.id);
        const active = document.activeElement;
        const source = active?.getAttribute("data-draft-return");
        const returning = active === document.body || source === draft.id || source === "history";
        if (returning && !dom.closest("[inert]") && !document.querySelector('[aria-modal="true"]')) editor.view.focus();
      }
    }
    return () => {
      dom.removeAttribute("data-restored-draft");
      dom.removeEventListener("focus", rememberFocus);
      const latest = currentDraft();
      if (visited && latest && ("id" in latest || latest.prompt || latest.chipDoc) && !editor.isDestroyed && editor.isEditable) {
        draftSelections.set(latest, { bookmark: editor.state.selection.getBookmark(), scrollTop: dom.scrollTop });
      }
    };
  }, [editor]);

  useLayoutEffect(() => {
    if (!editor || !rejectedId) return;
    const tr = editor.state.tr;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "composerChip" && node.attrs.kind === "thread" && node.attrs.value === rejectedId && node.attrs.status !== "unavailable")
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, status: "unavailable" });
    });
    if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
  }, [editor, rejectedId]);

  useLayoutEffect(() => {
    if (!editor || !invalidExecutionRefs) return;
    const tr = editor.state.tr;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "composerChip") return;
      const key = `${node.attrs.kind}:${node.attrs.value}`;
      const next = invalidExecutionRefs[key];
      if (next && (node.attrs.status !== next.status || node.attrs.reason !== (next.reason ?? null))) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, status: next.status, reason: next.reason ?? null });
      }
    });
    if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
  }, [editor, invalidExecutionRefs]);

  const handleSelectExecutionMention = useCallback(
    (item: ComposerPresetMentionCandidate | ComposerCrewMentionCandidate | ComposerMemberMentionCandidate) => {
      if (!editor || !trigger || item.status !== "ready") return;
      insertComposerChip(
        editor,
        trigger,
        {
          kind: item.kind,
          label: item.name,
          value: item.id,
          meta: item.kind === "preset" ? item.modelLabel : item.kind === "child_thread" ? item.statusLabel : undefined,
        },
        { trailingSpace: !(inlineReferencesRef.current && isInlineReferenceKind(item.kind)) },
      );
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectAgent = useCallback(
    (agent: ComposerAgentCandidate) => {
      if (!editor || !trigger || agent.availability !== "ready") return;
      insertComposerChip(
        editor,
        trigger,
        {
          kind: "target",
          label: `${agent.instanceLabel} / ${agent.modelLabel}`,
          value: executionTargetKey(agent.selection),
          target: JSON.stringify(agent.selection),
          meta: agent.optionLabel,
        },
        { trailingSpace: !inlineReferencesRef.current },
      );
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectFile = useCallback(
    (file: ComposerFileCandidate) => {
      if (!editor || !trigger) return;
      const fileName = file.path.split("/").at(-1) ?? file.path;
      insertComposerChip(
        editor,
        trigger,
        { kind: "file", label: fileName, value: file.path },
        { trailingSpace: !inlineReferencesRef.current },
      );
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectSkill = useCallback(
    (skill: ComposerSkillCandidate) => {
      if (!editor || !trigger) return;
      insertComposerChip(
        editor,
        trigger,
        { kind: "skill", label: skill.name, value: skill.name, skillPath: skill.path },
        { trailingSpace: !inlineReferencesRef.current },
      );
      setTrigger(null);
      onSelectSkill?.(skill);
    },
    [editor, onSelectSkill, trigger],
  );

  const handleSelectCommand = useCallback(
    (command: ComposerSlashCommand) => {
      if (!editor || !trigger) return;
      const range = { from: trigger.from, to: trigger.to };
      if (command.routing === "provider") {
        editor.chain().focus().insertContentAt(range, command.name + " ").run();
      } else {
        editor.chain().focus().deleteRange(range).run();
        onSlashCommand?.(command);
      }
      setTrigger(null);
    },
    [editor, trigger, onSlashCommand],
  );

  const handleHistoryKey = useCallback((view: EditorView, direction: "up" | "down") => {
    if (!editor || disabled) return false;
    return handleArrowHistory(view, direction, editor.getText({ blockSeparator: "\n" }), nextText => {
      setEditorPlainContent(editor, nextText, false);
      editor.commands.focus("end");
      setSerialized(nextText);
      onChange?.(nextText);
      syncTrigger(editor);
    });
  }, [disabled, editor, handleArrowHistory, onChange, syncTrigger]);

  const handleSubmit = useCallback((invert = false) => {
    if (!editor || disabled) return;
    const doc = editor.getJSON();
    const hasStructured = composerChips(doc).length > 0 || docHasCitationBlock(doc);
    const chipDoc = hasStructured ? doc : undefined;
    const fragments = extractPromptFragments(chipDoc);
    const submission: ComposerSubmission = fragments.some(fragment => fragment.kind !== "text")
      ? { prompt: serializePromptFragments(fragments), chipDoc, promptFragments: fragments }
      : { prompt: editor.getText({ blockSeparator: "\n" }).trim(), chipDoc };
    if (!submission.prompt && !primaryAction) return;
    resetHistoryCursor();
    onSubmit?.(submission, invert);
  }, [disabled, editor, onSubmit, primaryAction, resetHistoryCursor]);

  const guardRunClick = useRunClickGuard();
  const shellRef = useRef<HTMLDivElement>(null);
  useComposerShellFocus(shellRef, editor, disabled);

  // Bind confirmation to the same object as the visible selection, never its previous position.
  const options = useMemo(() => trigger?.kind === "file" ? [
    ...selectablePresets.map(x => ({ key: "preset:" + x.id, label: x.name, choose: () => handleSelectExecutionMention(x) })),
    ...selectableCrews.map(x => ({ key: "crew:" + x.id, label: x.name, choose: () => handleSelectExecutionMention(x) })),
    ...selectableMembers.map(x => ({ key: "member:" + x.id, label: x.name, choose: () => handleSelectExecutionMention(x) })),
    ...selectableAgents.map(x => ({ key: "agent:" + x.id, label: x.instanceLabel, choose: () => handleSelectAgent(x) })),
    ...(fileState.status === "ready" ? fileState.items.map(x => ({ key: "file:" + x.path, label: x.path, choose: () => handleSelectFile(x) })) : []),
  ] : [
    ...filteredCommands.map(x => ({ key: "command:" + x.id, label: x.name, choose: () => handleSelectCommand(x) })),
    ...filteredSkills.map(x => ({ key: "skill:" + (x.path ?? x.name), label: x.name, choose: () => handleSelectSkill(x) })),
  ], [trigger?.kind, selectablePresets, selectableCrews, selectableMembers, selectableAgents, fileState,
    filteredCommands, filteredSkills, handleSelectExecutionMention, handleSelectAgent, handleSelectFile, handleSelectCommand, handleSelectSkill]);
  if (activeKey === undefined && options.length) setActiveKey(options[0]!.key);
  const activeIndex = options.findIndex(row => row.key === activeKey);
  useLayoutEffect(() => {
    bridgeRef.current = {
      trigger, dismissTrigger, handleHistoryKey, onEscape, submit: handleSubmit,
      captureSelection: trigger?.kind === "file" || activeKey !== undefined,
      exactCommand: !!onCatalogTrigger && trigger?.kind === "command" &&
        filteredCommands.some(item => item.name === value?.trim() && activeKey === "command:" + item.id),
      choose: options[activeIndex]?.choose,
      move(step) {
        if (!options.length) return;
        const next = activeIndex < 0 ? (step > 0 ? 0 : options.length - 1) : (activeIndex + step + options.length) % options.length;
        setActiveKey(options[next]!.key);
      },
    };
  }, [activeKey, activeIndex, options, dismissTrigger, handleHistoryKey, handleSubmit, onEscape, trigger, filteredCommands, onCatalogTrigger, value]);

  const inlineReferenceValue = useMemo(() => ({
    enabled: inlineReferences,
    displayMeta,
    skills,
    presetMentions,
    crewMentions,
    agents,
  }), [agents, crewMentions, displayMeta, inlineReferences, presetMentions, skills]);

  const activeSerialized = value !== undefined ? value : serialized;
  const canSend = !disabled && activeSerialized.trim().length > 0;
  const blockedCount = blockedOccurrences.length;
  const singleChipVisible = singleBlockedKey === null || offscreenSingleKey !== singleBlockedKey;
  const showLocate = inlineReferences && !referenceOnly && (blockedCount >= 2 || (blockedCount === 1 && !singleChipVisible));
  const hasExecutionBlocked = blockedOccurrences.some(item => item.kind !== "file" && item.kind !== "skill");
  const locateToneClass = hasExecutionBlocked
    ? "bg-danger-soft text-danger hover:bg-danger-soft/80"
    : "bg-amber-soft text-amber hover:bg-amber-soft/80";

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <AnimatedHeight open={Boolean(queueTray)}>{queueTray}</AnimatedHeight>

      <output className="sr-only">{options[activeIndex]?.label}</output>
      {trigger && (trigger.kind === "file" || catalogReady || filteredCommands.length > 0 || filteredSkills.length > 0) && <ComposerTriggerMenu
        referenceOnly={referenceOnly}
        anchor={shellRef}
        trigger={trigger}
        onEscape={() => { if (dismissTrigger()) editor?.view.focus(); }}
        activeIndex={activeIndex}
        fileState={fileState}
        presetMentions={filteredPresets}
        crewMentions={filteredCrews}
        memberMentions={filteredMembers}
        agents={filteredAgents}
        commands={filteredCommands}
        skills={filteredSkills}
        projectName={projectName}
        onSelectPresetMention={handleSelectExecutionMention}
        onSelectCrewMention={handleSelectExecutionMention}
        onSelectMemberMention={handleSelectExecutionMention}
        onSelectAgent={handleSelectAgent}
        onSelectFile={handleSelectFile}
        onSelectCommand={handleSelectCommand}
        onSelectSkill={handleSelectSkill}
        onRetryFiles={onRetryFiles}
      />}

      <div
        ref={shellRef}
        className={cn(
          "workspace-composer rounded-composer border border-hairline bg-elevated shadow-composer motion-interactive field-frame",
          // Keep overrides in @layer utilities so short-window-reading.css still caps height under high zoom.
          compact && "[&_.field-editor]:my-0 [&_.field-editor]:py-0 [&_.field-editor]:min-h-[1lh] [&_.field-editor]:max-h-[8lh] [&_.field-editor]:scroll-py-1 [&_.field-editor_p]:m-0 [&_.field-editor_.react-renderer]:max-w-full",
          disabled && "opacity-70",
        )}
      >
        <div className={cn("px-4", compact ? "pt-3 pb-2.5" : "pt-3.5 pb-2 sm:pt-4")}>
          <AnimatedHeight open={Boolean(attachmentTray)}>
            <div data-composer-tray="" className={cn("mb-2.5", compact && "empty:mb-0")}>{attachmentTray}</div>
          </AnimatedHeight>

          <div className="relative flow-root">
            {activeSerialized.length === 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute inset-x-0 top-0 select-none text-[14px]/[22px] text-muted",
                  compact ? "truncate" : "line-clamp-2 text-balance",
                )}
              >
                {placeholder ?? t(projectName ? "projectPrompt" : "generalPrompt")}
              </span>
            )}
            {/* A native same-text replacement can leave ProseMirror with no document transaction. */}
            <ComposerAgents value={agents}>
              <InlineReferenceContext.Provider value={inlineReferenceValue}>
                <EditorContent editor={editor} onInput={onNativeEdit} />
              </InlineReferenceContext.Provider>
            </ComposerAgents>
          </div>
        </div>

        <div data-composer-footer="" tabIndex={-1}
          onMouseDownCapture={guardRunClick} onClickCapture={guardRunClick}
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-2 pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {!referenceOnly && <Button size="iconSm" className="size-8 rounded-full" title={t("attAdd")} aria-label={t("attAdd")} disabled={disabled || !onAddAttachment} onClick={onAddAttachment}>
              <Paperclip className="size-[15px]" aria-hidden="true" />
            </Button>}
            {footerLeft}
          </div>

          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            {footerRight}
            {showLocate && (
              blockedCount === 1 ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  data-locate-ref=""
                  aria-label={t("inlineRefLocateSingleSr")}
                  onClick={() => locateOccurrence(0)}
                  className={cn("h-7 shrink-0 gap-1 rounded-full px-2 text-xs font-medium", locateToneClass)}
                >
                  <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("inlineRefLocateSingle")}</span>
                </Button>
              ) : (
                <fieldset
                  aria-label={t("inlineRefLocateCount", { count: blockedCount })}
                  data-locate-ref=""
                  className={cn("m-0 inline-flex h-7 shrink-0 items-center rounded-full border-0 p-0 px-0.5 text-xs font-medium", locateToneClass)}
                >
                  <Button
                    type="button"
                    size="iconSm"
                    variant="ghost"
                    aria-label={t("inlineRefLocatePrev")}
                    onClick={() => locateOccurrence(activeLocateCursor === null ? blockedCount - 1 : (activeLocateCursor - 1 + blockedCount) % blockedCount)}
                    className="size-6 rounded-full text-current hover:bg-hover"
                  >
                    <ChevronLeft className="size-3.5" aria-hidden="true" />
                  </Button>
                  <button
                    type="button"
                    aria-label={t("inlineRefLocateNextSr", { total: blockedCount })}
                    onClick={() => locateOccurrence(activeLocateCursor === null ? 0 : (activeLocateCursor + 1) % blockedCount)}
                    className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-1.5 whitespace-nowrap hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-current"
                  >
                    <CircleAlert className="size-3 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">
                      {activeLocateCursor === null
                        ? t("inlineRefLocateCount", { count: blockedCount })
                        : `${activeLocateCursor + 1}/${blockedCount}`}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="iconSm"
                    variant="ghost"
                    aria-label={t("inlineRefLocateNext")}
                    onClick={() => locateOccurrence(activeLocateCursor === null ? 0 : (activeLocateCursor + 1) % blockedCount)}
                    className="size-6 rounded-full text-current hover:bg-hover"
                  >
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </fieldset>
              )
            )}
            <span className="sr-only" aria-live="polite">{locateAnnouncement}</span>
            {(typeof primaryAction === "function" ? primaryAction(handleSubmit) : primaryAction) ?? (
              <Button
                type="button"
                variant="ink"
                size="iconSm"
                aria-label={t("send")}
                disabled={!canSend}
                onClick={() => handleSubmit()}
                className="size-8 rounded-full"
              >
                <ArrowUp className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
