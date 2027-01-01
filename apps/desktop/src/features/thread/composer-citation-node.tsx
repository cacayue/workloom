import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { promptFragmentSchema, type CitationFragment } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCitationRuntime } from "./citation-context";
import { CitationExcerptCard, SelectionFloatingPopup } from "./citation-primitives";

function parseCitationNodeAttrs(attrs: Record<string, unknown> | undefined): CitationFragment | null {
  if (!attrs) return null;
  const note = typeof attrs.note === "string" && attrs.note.trim() ? attrs.note.trim() : undefined;
  const parsed = promptFragmentSchema.safeParse({
    kind: "citation",
    id: attrs.id,
    source: attrs.source,
    excerpt: attrs.excerpt,
    anchor: attrs.anchor,
    ...(note !== undefined ? { note } : {}),
  });
  return parsed.success && parsed.data.kind === "citation" ? parsed.data : null;
}

export function useCitationLabels() {
  const { t } = useTranslation("workbench");
  return {
    card: {
      expand: t("citationExpand"),
      collapse: t("citationCollapse"),
      expandShort: t("citationExpandShort"),
      collapseShort: t("citationCollapseShort"),
      edit: t("citationEdit"),
      remove: t("citationRemove"),
      retry: t("citationRetryLoad"),
    },
    popup: {
      menuLabel: t("citationMenuLabel"),
      toolbarLabel: t("citationToolbarLabel"),
      editTitle: t("citationEditTitle"),
      editPlaceholder: t("citationEditPlaceholder"),
      noteLabel: t("citationNoteLabel"),
      copy: t("citationActionCopy"),
      quote: t("citationActionQuote"),
      comment: t("citationActionComment"),
      cancel: t("citationCancel"),
      save: t("citationSave"),
      addToDraft: t("citationAddToDraft"),
    },
    kindLabel: (fragment: CitationFragment) => {
      const base = fragment.source.kind === "user" ? t("citationKindUser") : t("citationKindAssistant");
      if (fragment.source.kind === "assistant" && fragment.source.identity === "weak") {
        return `${base} · ${t("citationWeakHint")}`;
      }
      return base;
    },
  };
}

function CitationBlockNodeView({ node, editor, getPos, deleteNode }: NodeViewProps) {
  const { t } = useTranslation("workbench");
  const runtime = useCitationRuntime();
  const labels = useCitationLabels();
  const [editing, setEditing] = useState<{ note: string; rect: { left: number; top: number; bottom: number } } | null>(null);
  const fragment = parseCitationNodeAttrs(node.attrs);

  if (!fragment) return null;

  const feedback = runtime.feedbackById[fragment.id];
  const isWeak = fragment.source.kind === "assistant" && fragment.source.identity === "weak";
  const status = feedback?.status ?? (isWeak ? "weak_identity" : "ok");
  const statusMessage = feedback?.message ?? (isWeak ? t("citationWeakHint") : undefined);

  const openEdit = (trigger: HTMLButtonElement | null) => {
    if (!editor.isEditable) return;
    const rect = trigger?.getBoundingClientRect() ?? { left: 16, top: window.innerHeight - 240, bottom: window.innerHeight - 200 };
    setEditing({ note: fragment.note ?? "", rect: { left: rect.left, top: rect.top, bottom: rect.bottom } });
  };

  const commitNote = () => {
    if (!editing || !editor.isEditable) return;
    const trimmed = editing.note.trim();
    if (!trimmed) return;
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (typeof pos === "number") {
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, note: trimmed }),
      );
    }
    setEditing(null);
  };

  return (
    <NodeViewWrapper data-composer-citation={fragment.id} contentEditable={false} className="my-1 block select-none">
      <CitationExcerptCard
        id={`composer-cit-${fragment.id}`}
        excerpt={fragment.excerpt}
        note={fragment.note}
        sourceLabel={fragment.source.kind === "user" ? t("citationKindUser") : t("citationKindAssistant")}
        status={status}
        statusMessage={statusMessage}
        active={runtime.activeCitationId === fragment.id}
        editable={editor.isEditable}
        onLocate={runtime.enabled ? trigger => runtime.locateCitation(fragment, trigger) : undefined}
        onEdit={editor.isEditable ? openEdit : undefined}
        onRemove={editor.isEditable ? () => {
          deleteNode();
          editor.view.focus();
        } : undefined}
        onRetry={feedback?.onRetry}
        labels={labels.card}
      />
      {editing && (
        <SelectionFloatingPopup
          mode="edit"
          rect={{ ...editing.rect, avoidBottom: window.innerHeight - 12 }}
          excerpt={fragment.excerpt}
          note={editing.note}
          canQuote={false}
          canComment
          isEditingExisting={Boolean(fragment.note)}
          onNoteChange={note => setEditing(prev => (prev ? { ...prev, note } : null))}
          onCopy={() => {}}
          onQuote={() => {}}
          onOpenEdit={() => {}}
          onSave={commitNote}
          onCancel={() => setEditing(null)}
          labels={labels.popup}
        />
      )}
    </NodeViewWrapper>
  );
}

export const ComposerCitationExtension = Node.create({
  name: "citationBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      id: { default: "" },
      source: { default: null },
      excerpt: { default: "" },
      anchor: { default: null },
      note: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-composer-citation]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-composer-citation": String(HTMLAttributes.id ?? "") })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationBlockNodeView, {
      stopEvent: ({ event }) =>
        event.target instanceof Element && Boolean(event.target.closest("button, textarea, dialog")),
    });
  },
});
