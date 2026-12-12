import type { JSONContent } from "@tiptap/core";
import { chipReferences, pastedContent } from "./reference-clipboard";
import { useTranslation } from "react-i18next";
import { EditorContent, useEditor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { ArrowUp, Paperclip } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AnimatedHeight } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { COMPOSER_EDITOR_EXTENSIONS } from "./composer-chip-extension";
import { focusEditorAtCoords, handleComposerKeyDown, setEditorPlainContent, useComposerPromptHistory, type ComposerKeydownBridge } from "./composer-ergonomics";
import {
  defaultSlashCommands,
  detectComposerTrigger,
  filterComposerSkills,
  filterSlashCommands,
  type ComposerFileCandidate,
  type ComposerFileSearchState,
  type ComposerSkillCandidate,
  type ComposerSlashCommand,
  type ComposerTriggerMatch,
} from "./composer-trigger";
import { ComposerTriggerMenu } from "./composer-trigger-menu";

export interface TiptapComposerProps {
  value?: string;
  chipDoc?: JSONContent | undefined;
  rejectedId?: string | undefined;
  primaryAction?: ReactNode;
  onEscape?: () => void;
  initialText?: string;
  placeholder?: string;
  projectName?: string | undefined;
  fileState: ComposerFileSearchState;
  commands?: readonly ComposerSlashCommand[];
  skills?: readonly ComposerSkillCandidate[];
  disabled?: boolean;
  onAddAttachment?: () => void;
  attachmentTray?: ReactNode;
  queueTray?: ReactNode;
  footerRight?: ReactNode;
  onChange?: (serializedText: string, chipDoc?: JSONContent) => void;
  onQueryFiles?: (query: string) => void;
  onRetryFiles?: (() => void) | undefined;
  onSubmit?: (serializedText: string, invert?: boolean) => void;
  onSlashCommand?: (command: ComposerSlashCommand) => void;
  onSelectSkill?: (skill: ComposerSkillCandidate) => void;
  onPasteFiles?: (files: readonly File[]) => void;
  onLongTextPaste?: (text: string) => boolean;
  historyKey?: string | undefined;
  promptHistory?: readonly string[] | undefined;
  olderPrompts?: (() => Promise<readonly string[]>) | undefined;
}

export function TiptapComposer({
  value, chipDoc, rejectedId, primaryAction, onEscape, initialText = "",
  placeholder,
  projectName,
  fileState,
  commands,
  skills = [],
  disabled = false,
  onAddAttachment,
  attachmentTray,
  queueTray,
  footerRight,
  onChange,
  onQueryFiles,
  onRetryFiles,
  onSubmit,
  onSlashCommand,
  onSelectSkill,
  onPasteFiles,
  onLongTextPaste,
  historyKey,
  promptHistory = [], olderPrompts,
}: TiptapComposerProps) {
  const { t } = useTranslation("workbench");
  const inputAriaLabel = t("composer");
  const [serialized, setSerialized] = useState(value ?? initialText);
  const [trigger, setTrigger] = useState<ComposerTriggerMatch | null>(null);
  const [suppressedFrom, setSuppressedFrom] = useState<number | null>(null);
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

  const optionCount =
    trigger?.kind === "command"
      ? filteredCommands.length + filteredSkills.length
      : trigger?.kind === "skill"
        ? filteredSkills.length
        : trigger?.kind === "file" && fileState.status === "ready"
          ? fileState.items.length
          : 0;

  const clampedIndex = optionCount > 0 ? Math.min(activeIndex, optionCount - 1) : 0;

  const bridgeRef = useRef<ComposerKeydownBridge>({
    trigger: null, optionCount: 0, clampedIndex: 0, filteredCommands: [], filteredSkills: [], fileState,
    setSuppressedFrom: () => {}, setTrigger: () => {}, setActiveIndex: () => {},
    selectFile: () => {}, selectCommand: () => {}, selectSkill: () => {}, handleHistoryKey: () => false, submit: () => {},
  });

  const syncTrigger = useCallback(
    (editorInstance: NonNullable<ReturnType<typeof useEditor>>) => {
      const { selection } = editorInstance.state;
      if (!selection.empty) {
        setTrigger(null);
        return;
      }
      const { $from } = selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\0", "\0");
      const isFirstBlock = $from.index(0) === 0;
      const detected = detectComposerTrigger(textBefore, $from.pos, isFirstBlock);
      if (!detected) {
        setTrigger(null);
        setSuppressedFrom(null);
        return;
      }
      if (suppressedFrom !== null && detected.from === suppressedFrom) {
        setTrigger(null);
        return;
      }
      setTrigger(detected);
      setActiveIndex(0);
      if (detected.kind === "file") {
        onQueryFiles?.(detected.query);
      }
    },
    [onQueryFiles, suppressedFrom],
  );

  const editor = useEditor({
    editable: !disabled,
    content: chipDoc ?? (initialText ? `<p>${initialText.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` : ""),
    extensions: COMPOSER_EDITOR_EXTENSIONS,
    editorProps: {
      attributes: {
        id: "message-input",
        "data-i18n-preserve": "",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": inputAriaLabel,
        class: "outline-none focus:outline-none focus-visible:outline-none -m-1 block min-h-[calc(2lh+0.5rem)] max-h-52 overflow-y-auto p-1 text-[14px]/relaxed text-primary",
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
      if (initialText) {
        instance.commands.setTextSelection(instance.state.doc.content.size);
        syncTrigger(instance);
      }
    },
    onUpdate: ({ editor: instance }) => {
      const nextText = instance.getText({ blockSeparator: "\n" });
      notifyUserEdit(nextText);
      setSerialized(nextText);
      const doc = instance.getJSON();
      const hasChips = chipReferences(doc).length > 0;
      if (nextText !== value || hasChips || chipDoc) onChange?.(nextText, hasChips ? doc : undefined);
      syncTrigger(instance);
    },
    onSelectionUpdate: ({ editor: instance }) => {
      syncTrigger(instance);
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dom.setAttribute("aria-label", inputAriaLabel);
  }, [editor, inputAriaLabel]);

  const restoreFocusAfterDisableRef = useRef(false);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (disabled) {
      if (editor.isFocused || editor.view.dom.contains(document.activeElement)) {
        restoreFocusAfterDisableRef.current = true;
      }
      editor.setEditable(false, false);
      return;
    }
    editor.setEditable(true, false);
    if (restoreFocusAfterDisableRef.current) {
      restoreFocusAfterDisableRef.current = false;
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        editor.commands.focus("end");
      }
    }
  }, [disabled, editor]);

  useLayoutEffect(() => {
    if (!editor || value === undefined || value === editor.getText({ blockSeparator: "\n" })) return;
    if (chipDoc) editor.commands.setContent(chipDoc, { emitUpdate: false });
    else setEditorPlainContent(editor, value, true);
  }, [editor, value, chipDoc]);

  useLayoutEffect(() => {
    if (!editor || !rejectedId) return;
    const tr = editor.state.tr;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "composerChip" && node.attrs.kind === "thread" && node.attrs.value === rejectedId && node.attrs.status !== "unavailable")
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, status: "unavailable" });
    });
    if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
  }, [editor, rejectedId]);

  const handleSelectFile = useCallback(
    (file: ComposerFileCandidate) => {
      if (!editor || !trigger) return;
      const fileName = file.path.split("/").at(-1) ?? file.path;
      editor
        .chain()
        .focus()
        .deleteRange({ from: trigger.from, to: trigger.to })
        .insertContent([
          { type: "composerChip", attrs: { kind: "file", label: fileName, value: file.path } },
          { type: "text", text: " " },
        ])
        .run();
      setTrigger(null);
    },
    [editor, trigger],
  );

  const handleSelectSkill = useCallback(
    (skill: ComposerSkillCandidate) => {
      if (!editor || !trigger) return;
      editor
        .chain()
        .focus()
        .deleteRange({ from: trigger.from, to: trigger.to })
        .insertContent([
          { type: "composerChip", attrs: { kind: "skill", label: skill.name, value: skill.name } },
          { type: "text", text: " " },
        ])
        .run();
      setTrigger(null);
      onSelectSkill?.(skill);
    },
    [editor, onSelectSkill, trigger],
  );

  const handleSelectCommand = useCallback(
    (command: ComposerSlashCommand) => {
      if (!editor) return;
      if (command.routing === "local") {
        editor.commands.clearContent(true);
        setSerialized("");
        onChange?.("");
      } else {
        editor.commands.setContent({ type: "paragraph", content: [{ type: "text", text: command.name }] });
        editor.commands.focus("end");
      }
      setTrigger(null);
      onSlashCommand?.(command);
    },
    [editor, onChange, onSlashCommand],
  );

  const handleHistoryKey = useCallback((view: EditorView, direction: "up" | "down") => {
    if (!editor || disabled) return false;
    return handleArrowHistory(view, direction, editor.getText({ blockSeparator: "\n" }), nextText => {
      setEditorPlainContent(editor, nextText, false);
      editor.commands.focus("end");
      setSerialized(nextText);
      if (nextText !== value || chipDoc) onChange?.(nextText);
      syncTrigger(editor);
    });
  }, [chipDoc, disabled, editor, handleArrowHistory, onChange, syncTrigger, value]);

  const handleSubmit = useCallback((invert = false) => {
    if (!editor || disabled) return;
    const text = editor.getText({ blockSeparator: "\n" }).trim();
    if (!text && !primaryAction) return;
    resetHistoryCursor();
    onSubmit?.(text, invert);
  }, [disabled, editor, onSubmit, primaryAction, resetHistoryCursor]);

  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const handleMouseDown = (event: globalThis.MouseEvent) => {
      if (!editor || disabled || event.button !== 0) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target || editor.view.dom.contains(target)) return;
      if (target.closest("button, a, input, select, textarea, [role='button'], [data-composer-chip], [data-composer-footer], [data-composer-tray]")) return;
      event.preventDefault();
      focusEditorAtCoords(editor, event.clientX, event.clientY);
    };
    shell.addEventListener("mousedown", handleMouseDown);
    return () => shell.removeEventListener("mousedown", handleMouseDown);
  }, [disabled, editor]);

  useEffect(() => {
    bridgeRef.current = {
      trigger, optionCount, clampedIndex, filteredCommands, filteredSkills, fileState,
      setSuppressedFrom, setTrigger, setActiveIndex,
      selectFile: handleSelectFile, selectCommand: handleSelectCommand, selectSkill: handleSelectSkill,
      handleHistoryKey, onEscape, submit: handleSubmit,
    };
  }, [clampedIndex, fileState, filteredCommands, filteredSkills, handleHistoryKey, handleSelectCommand, handleSelectFile, handleSelectSkill, handleSubmit, onEscape, optionCount, trigger]);

  const canSend = !disabled && serialized.trim().length > 0;

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <AnimatedHeight open={Boolean(queueTray)}>{queueTray}</AnimatedHeight>

      <ComposerTriggerMenu
        trigger={trigger}
        activeIndex={clampedIndex}
        fileState={fileState}
        commands={filteredCommands}
        skills={filteredSkills}
        projectName={projectName}
        onHoverIndex={setActiveIndex}
        onSelectFile={handleSelectFile}
        onSelectCommand={handleSelectCommand}
        onSelectSkill={handleSelectSkill}
        onRetryFiles={onRetryFiles}
      />

      <div
        ref={shellRef}
        className={cn(
          "rounded-composer border border-hairline bg-elevated shadow-composer motion-interactive focus-within:border-strong",
          disabled && "opacity-70",
        )}
      >
        <div className="px-4 pt-3.5 pb-2 sm:pt-4">
          <AnimatedHeight open={Boolean(attachmentTray)}>
            <div data-composer-tray="" className="mb-2.5">{attachmentTray}</div>
          </AnimatedHeight>

          <div className="relative">
            {serialized.length === 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 select-none truncate text-[14px]/relaxed text-muted"
              >
                {placeholder ?? t(projectName ? "projectPrompt" : "generalPrompt")}
              </span>
            )}
            <EditorContent editor={editor} />
          </div>
        </div>

        <div data-composer-footer="" className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-2 pb-2">
          <Button size="iconSm" className="size-8 rounded-full" title={t("attAdd")} aria-label={t("attAdd")} disabled={disabled || !onAddAttachment} onClick={onAddAttachment}>
            <Paperclip className="size-[15px]" aria-hidden="true" />
          </Button>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {footerRight}
            {primaryAction ?? (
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
