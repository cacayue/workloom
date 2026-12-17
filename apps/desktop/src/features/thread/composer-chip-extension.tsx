import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { MarkdownLinks } from "./markdown-links";
import { useReference } from "./verified-thread-link";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { threadMarkdown } from "@workloom/contracts";
import { Archive, CircleAlert, CornerDownRight, Cpu, FileCode2, FileText, MessageSquare, SlidersHorizontal, Sparkles, Users, X } from "lucide-react";
import { m } from "motion/react";
import { MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { formatFileMentionToken } from "./composer-trigger";

type ExecutionChipKind = "preset" | "crew" | "child_thread" | "target";
const EXECUTION_CHIP_KINDS = new Set<string>(["preset", "crew", "child_thread", "target"]);

function isExecutionChipKind(kind: unknown): kind is ExecutionChipKind {
  return typeof kind === "string" && EXECUTION_CHIP_KINDS.has(kind);
}

function ExecutionMentionChip({
  kind,
  label,
  value,
  meta,
  status,
  reason,
  onDelete,
}: {
  kind: ExecutionChipKind;
  label: string;
  value: string;
  meta: string | undefined;
  status: string;
  reason: string | undefined;
  onDelete: () => void;
}) {
  const { t } = useTranslation("workbench");
  const invalid = status !== "active";
  const tag =
    status === "missing"
      ? t("executionMentionMissing")
      : status === "forbidden"
        ? t("executionMentionForbidden")
        : status === "unavailable"
          ? t("executionMentionUnavailable")
          : kind === "preset"
            ? t("presetTagLabel")
            : kind === "crew"
              ? t("crewTagLabel")
              : kind === "target"
                ? t("targetTagLabel")
                : t("memberTagLabel");
  const Icon = invalid
    ? CircleAlert
    : kind === "preset"
      ? SlidersHorizontal
      : kind === "crew"
        ? Users
        : kind === "target"
          ? Cpu
          : CornerDownRight;

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex align-baseline">
      <m.span
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        title={reason ? `${label} (${value}) · ${reason}` : meta ? `${label} · ${meta}` : label}
        className={cn(
          "inline-flex max-w-[260px] items-center gap-1 rounded border px-1.5 py-px text-[12px]/5 font-medium select-none",
          invalid
            ? "border-danger/35 bg-danger-soft text-danger"
            : "border-hairline bg-elevated text-primary",
        )}
      >
        <Icon className={cn("size-3 shrink-0", invalid ? "text-danger" : "text-secondary")} aria-hidden="true" />
        <span className={cn("truncate", status === "missing" && "line-through")}>@{label}</span>
        <span className={cn("shrink-0 text-[10px] font-normal", invalid ? "text-danger" : "text-secondary")}>
          {tag}
        </span>
        <button
          type="button"
          aria-label={t("executionMentionRemove", { label })}
          onMouseDown={event => event.preventDefault()}
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            onDelete();
          }}
          className="inline-grid size-4 shrink-0 cursor-pointer place-items-center rounded-sm text-secondary hover:bg-hover hover:text-primary"
        >
          <X className="size-2.5" aria-hidden="true" />
        </button>
      </m.span>
    </NodeViewWrapper>
  );
}

function ComposerChipNodeView({ node, deleteNode }: NodeViewProps) {
  const { threadKey } = useContext(MarkdownLinks);
  const rawKind = node.attrs.kind;
  const label = String(node.attrs.label ?? "");
  const value = String(node.attrs.value ?? "");
  const meta = node.attrs.meta ? String(node.attrs.meta) : undefined;
  const status = node.attrs.status ? String(node.attrs.status) : "active";
  const reason = node.attrs.reason ? String(node.attrs.reason) : undefined;

  if (isExecutionChipKind(rawKind)) {
    return (
      <ExecutionMentionChip
        kind={rawKind}
        label={label}
        value={value}
        meta={meta}
        status={status}
        reason={reason}
        onDelete={deleteNode}
      />
    );
  }

  const kind =
    rawKind === "pasted-text"
      ? "pasted-text"
      : rawKind === "skill"
        ? "skill"
        : rawKind === "thread"
          ? "thread"
          : "file";

  if (kind === "thread") {
    const props = { label, value, meta, status };
    return threadKey === "__draft__" || status === "unavailable"
      ? <ThreadChip {...props} /> : <CheckedChip {...props} target={threadKey} />;
  }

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
        <span className="truncate">{kind === "skill" ? `$${label}` : label}</span>
        {meta && <span className="shrink-0 text-[10px] text-muted">{meta}</span>}
      </m.span>
    </NodeViewWrapper>
  );
}

type ChipProps = { label: string; value: string; meta: string | undefined; status: string };

function CheckedChip({ target, ...props }: ChipProps & { target: string }) {
  const query = useReference(target, props.value);
  const ref = query.data;
  return <ThreadChip {...props} status={query.isError ? "unavailable" : ref?.status ?? props.status}
    label={ref && ref.status !== "unavailable" ? ref.title : props.label} />;
}

function ThreadChip({ label, value, status, meta }: ChipProps) {
  const { t } = useTranslation("workbench");
  if (status === "unavailable") label = t("referenceUnavailable");
  if (status === "archived") meta = t("referenceArchived");
  const unavailable = status === "unavailable";
  const archived = status === "archived";
  const Icon = unavailable ? CircleAlert : archived ? Archive : MessageSquare;
  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex align-baseline">
      <m.span
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        title={unavailable ? label : value ? `${label} (${value})` : label}
        className={cn(
          "inline-flex max-w-[260px] items-center gap-1 rounded px-1 py-px text-[13px]/5 font-medium select-none",
          unavailable ? "bg-danger/10 text-danger line-through" : "bg-accent/10 text-accent",
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
        {archived && meta && <span className="shrink-0 text-[11px] font-normal text-secondary">· {meta}</span>}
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
      target: { default: null },
      meta: { default: null },
      skillPath: { default: null },
      status: { default: "active" },
      reason: { default: null },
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
    const label = String(node.attrs.label ?? "");
    if (node.attrs.kind === "file" && value) {
      return formatFileMentionToken(value);
    }
    if (node.attrs.kind === "skill" && value) {
      return `$${value}`;
    }
    if (node.attrs.kind === "thread" && value) {
      return threadMarkdown({ threadId: value, title: label || value });
    }
    if (isExecutionChipKind(node.attrs.kind) && (label || value)) {
      return `@${label || value}`;
    }
    return `[${label || "attachment"}]`;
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
