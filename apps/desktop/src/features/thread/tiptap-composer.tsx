import type { DraftSession, ThreadInput } from "./draft-store";
import type { Editor, JSONContent } from "@tiptap/core";
import { executionTargetKey, serializePromptFragments, type PromptFragment } from "@workloom/contracts";
import { pastedContent } from "./reference-clipboard";
import { useTranslation } from "react-i18next";
import { EditorContent, useEditor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { ArrowUp, Paperclip } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { AnimatedHeight } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { COMPOSER_EDITOR_EXTENSIONS, ComposerAgents } from "./composer-chip-extension";
import { useRunClickGuard } from "./composer-action";
import { useEditorContent } from "./use-editor-content";
import { composerChips, extractPromptFragments, insertComposerChip, handleComposerKeyDown, setEditorPlainContent, useComposerEditableSync, useComposerPromptHistory, useComposerShellFocus, type ComposerKeydownBridge } from "./composer-ergonomics";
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
  readonly contains: (node: Node | null) => boolean;
  readonly focus: () => boolean;
}

export interface ComposerSubmission {
  readonly prompt: string;
  readonly chipDoc?: JSONContent | undefined;
  readonly promptFragments?: readonly PromptFragment[];
}

export interface TiptapComposerProps {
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
  skills?: readonly ComposerSkillCandidate[];
  disabled?: boolean;
  onAddAttachment?: () => void;
  attachmentTray?: ReactNode;
  queueTray?: ReactNode;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  onNativeEdit?: (() => void) | undefined;
  onChange?: (serializedText: string, chipDoc?: JSONContent) => void;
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

export function TiptapComposer({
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
  skills = [],
  disabled = false,
  onAddAttachment,
  attachmentTray,
  queueTray,
  footerLeft,
  footerRight,
  onChange,
  onNativeEdit,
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
  const inputAriaLabel = inputLabel ?? t(referenceOnly ? "assistInput" : "composer");
  const [serialized, setSerialized] = useState(value ?? initialText);
  const [trigger, setTrigger] = useState<ComposerTriggerMatch | null>(null);
  const suppressedFrom = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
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

  const optionCount =
    trigger?.kind === "command"
      ? filteredCommands.length + filteredSkills.length
      : trigger?.kind === "skill"
        ? filteredSkills.length
        : trigger?.kind === "file"
          ? selectablePresets.length + selectableCrews.length + selectableMembers.length + selectableAgents.length + (fileState.status === "ready" ? fileState.items.length : 0)
          : 0;

  const clampedIndex = optionCount > 0 ? Math.min(activeIndex, optionCount - 1) : 0;

  const bridgeRef = useRef<ComposerKeydownBridge>({
    trigger: null, optionCount: 0, clampedIndex: 0, selectablePresets: [], selectableCrews: [], selectableMembers: [], selectableAgents: [], filteredCommands: [], filteredSkills: [], fileState,
    dismissTrigger: () => false, setActiveIndex: () => {},
    selectPresetMention: () => {}, selectCrewMention: () => {}, selectMemberMention: () => {}, selectAgent: () => {}, selectFile: () => {}, selectCommand: () => {}, selectSkill: () => {}, handleHistoryKey: () => false, submit: () => {},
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
      setActiveIndex(0);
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
      handlePaste: (_view, event) => {
        const content = event.clipboardData && pastedContent(event.clipboardData);
        if (content) {
          event.preventDefault();
          editor?.commands.insertContent(content);
          return true;
        }
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.length > 0 && onPasteFiles) {
          event.preventDefault();
          onPasteFiles(files);
          return true;
        }
        const plain = event.clipboardData?.getData("text/plain") ?? "";
        if (plain && onLongTextPaste?.(plain)) {
          event.preventDefault();
          return true;
        }
        if (plain && event.clipboardData?.types.includes("text/html")) {
          event.preventDefault();
          editor?.commands.insertContent({ type: "text", text: plain });
          return true;
        }
        return false;
      },
      handleKeyDown: (view, event) => handleComposerKeyDown(view, event, bridgeRef.current),
    },
    onCreate: ({ editor: instance }) => {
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
      if (transaction.getMeta("preventUpdate")) return syncTrigger(instance);
      const nextText = instance.getText({ blockSeparator: "\n" });
      notifyUserEdit(nextText);
      setSerialized(nextText);
      const doc = instance.getJSON();
      const hasChips = composerChips(doc).length > 0;
      onChange?.(nextText, hasChips ? doc : undefined);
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

  useEditorContent(editor, value, chipDoc, draftSession);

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
      insertComposerChip(editor, trigger, {
        kind: item.kind,
        label: item.name,
        value: item.id,
        meta: item.kind === "preset" ? item.modelLabel : item.kind === "child_thread" ? item.statusLabel : undefined,
      });
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectAgent = useCallback(
    (agent: ComposerAgentCandidate) => {
      if (!editor || !trigger || agent.availability !== "ready") return;
      insertComposerChip(editor, trigger, {
        kind: "target",
        label: `${agent.instanceLabel} / ${agent.modelLabel}`,
        value: executionTargetKey(agent.selection),
        target: JSON.stringify(agent.selection),
        meta: agent.optionLabel,
      });
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectFile = useCallback(
    (file: ComposerFileCandidate) => {
      if (!editor || !trigger) return;
      const fileName = file.path.split("/").at(-1) ?? file.path;
      insertComposerChip(editor, trigger, { kind: "file", label: fileName, value: file.path });
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectSkill = useCallback(
    (skill: ComposerSkillCandidate) => {
      if (!editor || !trigger) return;
      insertComposerChip(editor, trigger, { kind: "skill", label: skill.name, value: skill.name, skillPath: skill.path });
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
    const chipDoc = composerChips(doc).length ? doc : undefined;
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

  useLayoutEffect(() => {
    bridgeRef.current = {
      trigger, optionCount, clampedIndex, selectablePresets, selectableCrews, selectableMembers, selectableAgents, filteredCommands, filteredSkills, fileState,
      dismissTrigger, setActiveIndex,
      selectPresetMention: handleSelectExecutionMention, selectCrewMention: handleSelectExecutionMention, selectMemberMention: handleSelectExecutionMention,
      selectAgent: handleSelectAgent, selectFile: handleSelectFile, selectCommand: handleSelectCommand, selectSkill: handleSelectSkill,
      handleHistoryKey, onEscape, submit: handleSubmit,
    };
  }, [clampedIndex, dismissTrigger, fileState, filteredCommands, filteredSkills, handleHistoryKey, handleSelectAgent, handleSelectCommand, handleSelectExecutionMention, handleSelectFile, handleSelectSkill, handleSubmit, onEscape, optionCount, selectableAgents, selectableCrews, selectableMembers, selectablePresets, trigger]);

  const activeSerialized = value !== undefined ? value : serialized;
  const canSend = !disabled && activeSerialized.trim().length > 0;

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <AnimatedHeight open={Boolean(queueTray)}>{queueTray}</AnimatedHeight>

      {trigger && <ComposerTriggerMenu
        referenceOnly={referenceOnly}
        anchor={shellRef}
        trigger={trigger}
        onEscape={() => { if (dismissTrigger()) editor?.view.focus(); }}
        activeIndex={clampedIndex}
        fileState={fileState}
        presetMentions={filteredPresets}
        crewMentions={filteredCrews}
        memberMentions={filteredMembers}
        agents={filteredAgents}
        commands={filteredCommands}
        skills={filteredSkills}
        projectName={projectName}
        onHoverIndex={setActiveIndex}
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
          "rounded-composer border border-hairline bg-elevated shadow-composer motion-interactive field-frame",
          disabled && "opacity-70",
        )}
      >
        <div className="px-4 pt-3.5 pb-2 sm:pt-4">
          <AnimatedHeight open={Boolean(attachmentTray)}>
            <div data-composer-tray="" className="mb-2.5">{attachmentTray}</div>
          </AnimatedHeight>

          <div className="relative flow-root">
            {activeSerialized.length === 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 select-none line-clamp-2 text-balance text-[14px]/[22px] text-muted"
              >
                {placeholder ?? t(projectName ? "projectPrompt" : "generalPrompt")}
              </span>
            )}
            {/* A native same-text replacement can leave ProseMirror with no document transaction. */}
            <ComposerAgents value={agents}>
              <EditorContent editor={editor} onInput={onNativeEdit} />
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
