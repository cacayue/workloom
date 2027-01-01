import type { Editor, JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { useLayoutEffect, useRef } from "react";
import { composerChips, docHasCitationBlock, extractPromptFragments, promptFragmentsEqual, setEditorPlainContent } from "./composer-ergonomics";
import type { SendDraft } from "./send-draft";

export function useEditorContent(editor: Editor | null, value: string | undefined, chipDoc: JSONContent | undefined,
  draft: SendDraft | undefined, onReset?: () => void) {
  const submitted = draft?.submitted;
  const edited = draft?.editedSinceSend;
  const previous = useRef({ submitted, edited });
  useLayoutEffect(() => {
    if (!editor || value === undefined) return;
    const fresh = submitted !== previous.current.submitted && (submitted || !previous.current.edited);
    previous.current = { submitted, edited };
    if (fresh && !value && !chipDoc && !editor.view.composing) {
      // Keep the focused DOM and the browser's IME connection. An empty
      // transaction alone would let Undo bring back the message just sent.
      const { schema, plugins } = editor.state;
      editor.view.updateState(EditorState.create({ schema, plugins }));
      onReset?.();
      return;
    }
    const currentDoc = editor.getJSON();
    if (docHasCitationBlock(currentDoc) || docHasCitationBlock(chipDoc)) {
      if (chipDoc) {
        if (promptFragmentsEqual(extractPromptFragments(currentDoc), extractPromptFragments(chipDoc))) return;
        editor.commands.setContent(chipDoc, { emitUpdate: false });
      } else {
        setEditorPlainContent(editor, value, false);
      }
      return;
    }
    const currentText = editor.getText({ blockSeparator: "\n" });
    if (value === currentText) {
      if (chipDoc) {
        if (promptFragmentsEqual(extractPromptFragments(currentDoc), extractPromptFragments(chipDoc))) return;
        editor.commands.setContent(chipDoc, { emitUpdate: false });
      } else if (composerChips(currentDoc).length > 0) {
        setEditorPlainContent(editor, value, false);
      }
      return;
    }
    if (chipDoc) editor.commands.setContent(chipDoc, { emitUpdate: false });
    else setEditorPlainContent(editor, value);
  }, [editor, value, chipDoc, submitted, edited, onReset]);
}
