import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { FileCode2, FileText, Sparkles } from "lucide-react";
import { m } from "motion/react";
import { MOTION_FAST } from "@/components/ui/motion";
import { formatFileMentionToken } from "./composer-trigger";

function ComposerChipNodeView({ node }: NodeViewProps) {
  const kind =
    node.attrs.kind === "pasted-text"
      ? "pasted-text"
      : node.attrs.kind === "skill"
        ? "skill"
        : "file";
  const label = String(node.attrs.label ?? "");
  const value = String(node.attrs.value ?? "");
  const meta = node.attrs.meta ? String(node.attrs.meta) : undefined;
  const Icon = kind === "pasted-text" ? FileText : kind === "skill" ? Sparkles : FileCode2;

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex align-baseline">
      <m.span
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        title={value || label}
        className="inline-flex max-w-[240px] items-center gap-1 rounded border border-hairline bg-subtle px-1.5 py-px font-mono-code text-[12px]/5 text-primary select-none"
      >
        <Icon className="size-3 shrink-0 text-secondary" aria-hidden="true" />
        <span className="truncate">{kind === "skill" ? `/${label}` : label}</span>
        {meta && <span className="shrink-0 text-[10px] text-muted">{meta}</span>}
      </m.span>
    </NodeViewWrapper>
  );
}

const ComposerChipExtension = Node.create({
  name: "composerChip",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: { default: "file" },
      label: { default: "" },
      value: { default: "" },
      meta: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-composer-chip]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-composer-chip": "" })];
  },

  renderText({ node }) {
    const value = String(node.attrs.value ?? "");
    if (node.attrs.kind === "file" && value) {
      return formatFileMentionToken(value);
    }
    if (node.attrs.kind === "skill" && value) {
      return `/${value}`;
    }
    return `[${String(node.attrs.label ?? "attachment")}]`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(ComposerChipNodeView);
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { state } = this.editor;
        const { selection } = state;
        if (!selection.empty) return false;
        const { $from } = selection;
        const before = $from.nodeBefore;
        if (before?.type.name === this.name) {
          return this.editor.commands.deleteRange({
            from: $from.pos - before.nodeSize,
            to: $from.pos,
          });
        }
        // Delete trailing single space + preceding chip in one Backspace press.
        if (before?.isText && before.text === " ") {
          const prevPos = $from.pos - 1;
          const resolved = state.doc.resolve(prevPos);
          const chip = resolved.nodeBefore;
          if (chip?.type.name === this.name) {
            return this.editor.commands.deleteRange({
              from: prevPos - chip.nodeSize,
              to: $from.pos,
            });
          }
        }
        return false;
      },
    };
  },
});

/** Restricted plain-text Tiptap v3 extensions + inline atomic chip node. */
export const COMPOSER_EDITOR_EXTENSIONS = [
  StarterKit.configure({
    bold: false,
    italic: false,
    strike: false,
    code: false,
    codeBlock: false,
    heading: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    horizontalRule: false,
    listItem: false,
    dropcursor: false,
    gapcursor: false,
    link: false,
    underline: false,
  }),
  ComposerChipExtension,
];
