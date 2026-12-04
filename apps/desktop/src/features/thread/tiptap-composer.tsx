import { useTranslation } from "react-i18next";
import { EditorContent, useEditor } from "@tiptap/react";
import { ArrowUp, Paperclip } from "lucide-react";
import { m } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AnimatedHeight, MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { COMPOSER_EDITOR_EXTENSIONS } from "./composer-chip-extension";
import {
  DEFAULT_SLASH_COMMANDS,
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
  onChange?: (serializedText: string) => void;
  onQueryFiles?: (query: string) => void;
  onRetryFiles?: (() => void) | undefined;
  onSubmit?: (serializedText: string, invert?: boolean) => void;
  onSlashCommand?: (command: ComposerSlashCommand) => void;
  onSelectSkill?: (skill: ComposerSkillCandidate) => void;
  onPasteFiles?: (files: readonly File[]) => void;
  onLongTextPaste?: (text: string) => boolean;
}

interface KeydownBridge {
  trigger: ComposerTriggerMatch | null;
  optionCount: number;
  clampedIndex: number;
  filteredCommands: readonly ComposerSlashCommand[];
  filteredSkills: readonly ComposerSkillCandidate[];
  fileState: ComposerFileSearchState;
  selectFile: (file: ComposerFileCandidate) => void;
  selectCommand: (cmd: ComposerSlashCommand) => void;
  selectSkill: (skill: ComposerSkillCandidate) => void;
  submit: (invert: boolean) => void;
}

export function TiptapComposer({
  value, primaryAction, onEscape, initialText = "",
  placeholder = "输入消息，@ 引用文件，/ 命令与 Skill…",
  projectName,
  fileState,
  commands = DEFAULT_SLASH_COMMANDS,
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
}: TiptapComposerProps) {
  const [serialized, setSerialized] = useState(initialText);
  const [trigger, setTrigger] = useState<ComposerTriggerMatch | null>(null);
  const [suppressedFrom, setSuppressedFrom] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredCommands = useMemo(
    () => (trigger?.kind === "command" ? filterSlashCommands(trigger.query, commands) : []),
    [commands, trigger],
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

  const bridgeRef = useRef<KeydownBridge>({
    trigger: null,
    optionCount: 0,
    clampedIndex: 0,
    filteredCommands: [],
    filteredSkills: [],
    fileState,
    selectFile: () => {},
    selectCommand: () => {},
    selectSkill: () => {},
    submit: () => {},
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
    content: initialText ? `<p>${initialText.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` : "",
    extensions: COMPOSER_EDITOR_EXTENSIONS,
    editorProps: {
      attributes: {
        id: "message-input",
        "data-i18n-preserve": "",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "消息输入框",
        class: "min-h-7 max-h-[min(32dvh,224px)] overflow-y-auto px-1 py-0.5 text-[13px]/relaxed text-primary",
      },
      handlePaste: (_view, event) => {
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
          editor?.commands.insertContent(plain);
          return true;
        }
        return false;
      },
      handleKeyDown: (view, event) => {
        if (view.composing || event.isComposing || event.keyCode === 229) {
          return false;
        }
        const bridge = bridgeRef.current;
        if (bridge.trigger) {
          if (event.key === "Escape") {
            event.preventDefault();
            setSuppressedFrom(bridge.trigger.from);
            setTrigger(null);
            return true;
          }
          if (event.key === "ArrowDown" && bridge.optionCount > 0) {
            event.preventDefault();
            setActiveIndex(prev => (prev + 1) % bridge.optionCount);
            return true;
          }
          if (event.key === "ArrowUp" && bridge.optionCount > 0) {
            event.preventDefault();
            setActiveIndex(prev => (prev - 1 + bridge.optionCount) % bridge.optionCount);
            return true;
          }
          if ((event.key === "Enter" || event.key === "Tab") && bridge.optionCount > 0) {
            event.preventDefault();
            if (bridge.trigger.kind === "command") {
              if (bridge.clampedIndex < bridge.filteredCommands.length) {
                const cmd = bridge.filteredCommands[bridge.clampedIndex];
                if (cmd) bridge.selectCommand(cmd);
              } else {
                const skill = bridge.filteredSkills[bridge.clampedIndex - bridge.filteredCommands.length];
                if (skill) bridge.selectSkill(skill);
              }
            } else if (bridge.trigger.kind === "skill") {
              const skill = bridge.filteredSkills[bridge.clampedIndex];
              if (skill) bridge.selectSkill(skill);
            } else if (bridge.fileState.status === "ready") {
              const file = bridge.fileState.items[bridge.clampedIndex];
              if (file) bridge.selectFile(file);
            }
            return true;
          }
        }

        if (event.key === "Escape") onEscape?.();
        if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          if (!event.repeat) bridge.submit(event.ctrlKey || event.metaKey);
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor: instance }) => {
      if (initialText) {
        instance.commands.setTextSelection(instance.state.doc.content.size);
        syncTrigger(instance);
      }
    },
    onUpdate: ({ editor: instance }) => {
      const nextText = instance.getText({ blockSeparator: "\n" });
      setSerialized(nextText);
      if (nextText !== value) onChange?.(nextText);
      syncTrigger(instance);
    },
    onSelectionUpdate: ({ editor: instance }) => {
      syncTrigger(instance);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled, false);
  }, [disabled, editor]);

  useLayoutEffect(() => {
    if (!editor || value === undefined || value === editor.getText({ blockSeparator: "\n" })) return;
    editor.commands.setContent({ type: "doc", content: value.split("\n").map(text => ({
      type: "paragraph", content: text ? [{ type: "text", text }] : [],
    })) }, { emitUpdate: true });
  }, [editor, value]);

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

  const handleSubmit = useCallback((invert = false) => {
    if (!editor || disabled) return;
    const text = editor.getText({ blockSeparator: "\n" }).trim();
    if (!text && !primaryAction) return;
    onSubmit?.(text, invert);
  }, [disabled, editor, onSubmit, primaryAction]);

  useEffect(() => {
    bridgeRef.current = {
      trigger, optionCount, clampedIndex, filteredCommands, filteredSkills, fileState,
      selectFile: handleSelectFile, selectCommand: handleSelectCommand, selectSkill: handleSelectSkill, submit: handleSubmit,
    };
  }, [clampedIndex, fileState, filteredCommands, filteredSkills, handleSelectCommand, handleSelectFile, handleSelectSkill, handleSubmit, optionCount, trigger]);

  const { t } = useTranslation("workbench");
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
        className={cn(
          "rounded-composer border border-hairline bg-surface p-2.5 motion-safe:transition-colors focus-within:border-strong",
          disabled && "opacity-70",
        )}
      >
        <AnimatedHeight open={Boolean(attachmentTray)}>
          <div className="mb-2">{attachmentTray}</div>
        </AnimatedHeight>

        <div className="relative">
          {serialized.length === 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0.5 left-1 select-none truncate text-[13px]/relaxed text-muted"
            >
              {placeholder}
            </span>
          )}
          <EditorContent editor={editor} />
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-0.5 pt-1.5">
          <Button size="iconSm" title={t("attAdd")} aria-label={t("attAdd")} disabled={disabled || !onAddAttachment} onClick={onAddAttachment}>
            <Paperclip className="size-[15px]" aria-hidden="true" />
          </Button>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {footerRight}
            {primaryAction ?? <m.div {...(canSend ? { whileTap: { scale: 0.96 } } : {})} transition={MOTION_FAST}>
              <Button
                type="button"
                variant="ink"
                size="iconSm"
                aria-label="发送消息"
                disabled={!canSend}
                onClick={() => handleSubmit()}
                className="rounded-full"
              >
                <ArrowUp className="size-4" aria-hidden="true" />
              </Button>
            </m.div>}
          </div>
        </div>
      </div>
    </div>
  );
}
