import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type {
  ComposerAgentCandidate,
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerSkillCandidate,
  ComposerSlashCommand,
  ComposerTriggerMatch,
} from "./composer-trigger";

export interface ComposerKeydownBridge {
  trigger: ComposerTriggerMatch | null;
  optionCount: number;
  clampedIndex: number;
  selectableAgents: readonly ComposerAgentCandidate[];
  filteredCommands: readonly ComposerSlashCommand[];
  filteredSkills: readonly ComposerSkillCandidate[];
  fileState: ComposerFileSearchState;
  setSuppressedFrom: (pos: number | null) => void;
  setTrigger: (trigger: ComposerTriggerMatch | null) => void;
  setActiveIndex: (fn: (prev: number) => number) => void;
  selectAgent: (agent: ComposerAgentCandidate) => void;
  selectFile: (file: ComposerFileCandidate) => void;
  selectCommand: (cmd: ComposerSlashCommand) => void;
  selectSkill: (skill: ComposerSkillCandidate) => void;
  handleHistoryKey: (view: EditorView, direction: "up" | "down") => boolean;
  onEscape?: (() => void) | undefined;
  submit: (invert: boolean) => void;
}

export function insertComposerChip(editor: Editor, trigger: ComposerTriggerMatch,
  attrs: { kind: "file" | "skill"; label: string; value: string; skillPath?: string | undefined }) {
  editor.chain().focus().deleteRange({ from: trigger.from, to: trigger.to }).insertContent([
    { type: "composerChip", attrs },
    { type: "text", text: " " },
  ]).run();
}

export function setEditorPlainContent(editor: Editor, text: string, emitUpdate = false) {
  editor.commands.setContent(
    {
      type: "doc",
      content: text.split("\n").map(line => ({
        type: "paragraph",
        content: line ? [{ type: "text", text: line }] : [],
      })),
    },
    { emitUpdate },
  );
}

export function handleComposerKeyDown(view: EditorView, event: KeyboardEvent, bridge: ComposerKeydownBridge): boolean {
  if (view.composing || event.isComposing || event.keyCode === 229) return false;

  if (bridge.trigger) {
    if (event.key === "Escape") {
      event.preventDefault();
      bridge.setSuppressedFrom(bridge.trigger.from);
      bridge.setTrigger(null);
      return true;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (bridge.optionCount > 0) {
        bridge.setActiveIndex(prev => (prev + 1) % bridge.optionCount);
      }
      return true;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (bridge.optionCount > 0) {
        bridge.setActiveIndex(prev => (prev - 1 + bridge.optionCount) % bridge.optionCount);
      }
      return true;
    }
    if ((event.key === "Enter" && !event.shiftKey && !event.altKey) || event.key === "Tab") {
      event.preventDefault();
      if (bridge.optionCount > 0) {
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
        } else if (bridge.clampedIndex < bridge.selectableAgents.length) {
          const agent = bridge.selectableAgents[bridge.clampedIndex];
          if (agent) bridge.selectAgent(agent);
        } else if (bridge.fileState.status === "ready") {
          const file = bridge.fileState.items[bridge.clampedIndex - bridge.selectableAgents.length];
          if (file) bridge.selectFile(file);
        }
      }
      return true;
    }
  }

  if (event.key === "Escape") bridge.onEscape?.();
  if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
    if (bridge.handleHistoryKey(view, event.key === "ArrowUp" ? "up" : "down")) {
      event.preventDefault();
      return true;
    }
  }
  if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (!event.repeat) bridge.submit(event.ctrlKey || event.metaKey);
    return true;
  }
  return false;
}

/** Focuses the Tiptap editor at the closest document position for outer shell clicks. */
function focusEditorAtCoords(editor: Editor | null | undefined, clientX: number, clientY: number): boolean {
  if (!editor || editor.isDestroyed || !editor.isEditable) return false;
  const rect = editor.view.dom.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    editor.commands.focus("end");
    return true;
  }
  const left = Math.min(Math.max(clientX, rect.left + 1), Math.max(rect.left + 1, rect.right - 1));
  const top = Math.min(Math.max(clientY, rect.top + 1), Math.max(rect.top + 1, rect.bottom - 1));
  const hit = editor.view.posAtCoords({ left, top });
  if (hit) {
    editor.chain().focus().setTextSelection(hit.pos).run();
  } else {
    editor.commands.focus("end");
  }
  return true;
}

/** Collects chronological non-empty user prompts for ArrowUp/ArrowDown recall. */
export function extractSessionPromptHistory(
  snapshot: ThreadSnapshotWithHistory | undefined,
): readonly string[] {
  const raw: string[] = [];
  if (snapshot?.inputs?.length) {
    for (const input of snapshot.inputs) {
      if (input.sourceKind === "user" && input.status === "dispatched" && input.prompt.trim().length > 0) {
        raw.push(input.prompt);
      }
    }
  } else if (snapshot?.history?.length) {
    for (const entry of snapshot.history) {
      if (entry.status !== "available") continue;
      for (const message of entry.value.messages) {
        if (message.role === "user" && message.text.trim().length > 0) {
          raw.push(message.text);
        }
      }
    }
  }
  const deduped: string[] = [];
  for (const item of raw) {
    if (deduped.at(-1) !== item) deduped.push(item);
  }
  return deduped;
}

export function useComposerPromptHistory(
  threadKey: string | undefined,
  recent: readonly string[],
  olderPrompts?: () => Promise<readonly string[]>,
) {
  const cursorRef = useRef<number | null>(null);
  const browsingTextRef = useRef<string | null>(null);
  const savedDraftRef = useRef("");
  const recalled = useRef<readonly string[] | null>(null);

  useEffect(() => {
    cursorRef.current = null;
    browsingTextRef.current = null;
    savedDraftRef.current = "";
  }, [threadKey]);

  const notifyUserEdit = useCallback((nextText: string) => {
    if (cursorRef.current !== null && nextText !== browsingTextRef.current) {
      cursorRef.current = null;
      browsingTextRef.current = null;
    }
  }, []);

  const resetHistoryCursor = useCallback(() => {
    cursorRef.current = null;
    browsingTextRef.current = null;
    savedDraftRef.current = "";
  }, []);

  const handleArrowHistory = useCallback(
    (
      view: EditorView,
      direction: "up" | "down",
      currentText: string,
      applyText: (text: string) => void,
    ): boolean => {
      if (view.composing) return false;
      if (cursorRef.current === null) recalled.current = null;
      const items = recalled.current ?? recent;
      const { selection } = view.state;
      if (!selection.empty) return false;
      const activeCursor = cursorRef.current;

      const fromOlder = (nextIndex: number) => {
        if (!olderPrompts || recalled.current) return false;
        const state = view.state;
        void olderPrompts().then(history => {
          if (view.isDestroyed || !view.hasFocus() || view.state !== state || cursorRef.current !== activeCursor) return;
          const text = history[history.length - nextIndex - 1];
          if (text === undefined) return;
          recalled.current = history;
          cursorRef.current = nextIndex;
          browsingTextRef.current = text;
          applyText(text);
        });
        return true;
      };
      if (activeCursor === null) {
        if (direction === "down" || currentText.length > 0) return false;
        savedDraftRef.current = "";
        const nextIndex = 0;
        const target = items[items.length - 1 - nextIndex];
        if (target === undefined) return fromOlder(nextIndex);
        cursorRef.current = nextIndex;
        browsingTextRef.current = target;
        applyText(target);
        return true;
      }

      const { $from } = selection;
      const blockIndex = $from.index(0);
      const isDocumentEdge = direction === "up"
        ? blockIndex === 0
        : blockIndex === view.state.doc.childCount - 1;
      if (!isDocumentEdge || !view.endOfTextblock(direction)) return false;

      if (direction === "up") {
        const nextIndex = activeCursor + 1;
        const target = items[items.length - 1 - nextIndex];
        if (target === undefined) return fromOlder(nextIndex);
        cursorRef.current = nextIndex;
        browsingTextRef.current = target;
        applyText(target);
        return true;
      }

      const nextIndex = activeCursor - 1;
      if (nextIndex < 0) {
        const restore = savedDraftRef.current;
        cursorRef.current = null;
        browsingTextRef.current = null;
        applyText(restore);
        return true;
      }
      const target = items[items.length - 1 - nextIndex];
      if (target === undefined) return false;
      cursorRef.current = nextIndex;
      browsingTextRef.current = target;
      applyText(target);
      return true;
    },
    [recent, olderPrompts],
  );

  return { handleArrowHistory, notifyUserEdit, resetHistoryCursor };
}

export function useComposerEditableSync(editor: Editor | null, disabled: boolean) {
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
}

export function useComposerShellFocus(shellRef: RefObject<HTMLDivElement | null>, editor: Editor | null, disabled: boolean) {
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
  }, [disabled, editor, shellRef]);
}
