import { Tooltip } from "@/components/ui/tooltip";
import { createContext, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MarkdownLinks } from "./markdown-links";
import { ReferenceScope } from "./reference-scope";
import { threads } from "./api";
import { useReference } from "./verified-thread-link";
import { Node, mergeAttributes, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { executionTargetKey, threadMarkdown, type ThreadReferenceResult } from "@workloom/contracts";
import { Archive, CircleAlert, RefreshCw, CornerDownRight, Cpu, FileCode2, FileText, MessageSquare, SlidersHorizontal, Sparkles, Users, X } from "lucide-react";
import { m } from "motion/react";
import { MOTION_FAST } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { formatFileMentionToken, type ComposerAgentCandidate } from "./composer-trigger";
import { InlineReferenceChip, InlineReferenceContext, isInlineReferenceKind } from "./inline-reference-chip";
import { ComposerCitationExtension } from "./composer-citation-node";

const composerChipKeyboardKey = new PluginKey("composerChipKeyboard");
const twoStepBackspaceViews = new WeakMap<EditorView, boolean>();

export function setComposerTwoStepBackspace(editor: Editor, enabled: boolean) {
  twoStepBackspaceViews.set(editor.view, enabled);
}

type ExecutionChipKind = "preset" | "crew" | "child_thread" | "target";
const EXECUTION_CHIP_KINDS = new Set<string>(["preset", "crew", "child_thread", "target"]);

function isExecutionChipKind(kind: unknown): kind is ExecutionChipKind {
  return typeof kind === "string" && EXECUTION_CHIP_KINDS.has(kind);
}

// Display hints belong to the current catalog, not the draft or the sent prompt.
export const ComposerAgents = createContext<readonly ComposerAgentCandidate[]>([]);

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
  const agents = useContext(ComposerAgents);
  const hint = kind === "target" && agents.find(agent => executionTargetKey(agent.selection) === value)?.instanceHint;
  if (hint) label = `${hint} · ${label}`;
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
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex max-w-[calc(100%-4px)] align-baseline">
      <m.span
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        title={reason ? `${label} (${value}) · ${reason}` : meta ? `${label} · ${meta}` : label}
        className={cn(
          "inline-flex min-w-0 max-w-[260px] items-center gap-1 rounded border px-1.5 py-px max-[320px]:flex-wrap text-[12px]/5 font-medium select-none",
          invalid
            ? "border-danger/35 bg-danger-soft text-danger"
            : "border-hairline bg-elevated text-primary",
        )}
      >
        <Icon className={cn("size-3 shrink-0", invalid ? "text-danger" : "text-secondary")} aria-hidden="true" />
        <span className={cn("truncate max-[320px]:whitespace-normal max-[320px]:[overflow-wrap:anywhere]", status === "missing" && "line-through")}>@{label}</span>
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
          className="inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-sm text-secondary hover:bg-hover hover:text-primary"
        >
          <X className="size-2.5" aria-hidden="true" />
        </button>
      </m.span>
    </NodeViewWrapper>
  );
}

export const ThreadPreviewContext = createContext<ReadonlyMap<string, ThreadReferenceResult> | null>(null);

function ComposerChipNodeView(props: NodeViewProps) {
  const { node, deleteNode, editor } = props;
  const inlineRefCtx = useContext(InlineReferenceContext);
  const { threadKey } = useContext(MarkdownLinks);
  const previews = useContext(ThreadPreviewContext);
  const scope = useContext(ReferenceScope);
  const rawKind = node.attrs.kind;
  const label = String(node.attrs.label ?? "");
  const value = String(node.attrs.value ?? "");
  const meta = node.attrs.meta ? String(node.attrs.meta) : undefined;
  const status = node.attrs.status ? String(node.attrs.status) : "active";
  const reason = node.attrs.reason ? String(node.attrs.reason) : undefined;

  if (inlineRefCtx.enabled && isInlineReferenceKind(rawKind)) return <InlineReferenceChip {...props} />;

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
    const retryReference = scope?.retryReference;
    const retry = retryReference && value !== threadKey ? async () => {
      if (!await retryReference(value) || editor.isDestroyed || !editor.isEditable) return;
      const pos = props.getPos();
      if (pos === undefined || editor.state.doc.nodeAt(pos) !== node || status !== "unavailable") return;
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, status: "active" })
        .setMeta("addToHistory", false));
    } : undefined;
    const chip = { label, value, meta, status, retry, remove() {
      if (!editor.isEditable) return;
      deleteNode();
      editor.view.focus();
    } };
    if (previews) {
      const preview = previews.get(value);
      return <ThreadChip {...chip} preview={preview} status={status === "unavailable" ? status : preview?.status ?? "unavailable"} />;
    }
    return threadKey === "__draft__" || status === "unavailable"
      ? <ThreadChip {...chip} /> : <CheckedChip key={JSON.stringify([threadKey, value])} {...chip} target={threadKey} />;
  }

  const Icon = kind === "pasted-text" ? FileText : kind === "skill" ? Sparkles : FileCode2;

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex align-baseline">
      <m.span
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        title={value || label}
        className="inline-flex max-w-[240px] items-center gap-1 rounded border border-hairline bg-subtle px-1.5 py-0 font-mono-code text-[12px]/5 text-primary select-none"
      >
        <Icon className="size-3 shrink-0 text-secondary" aria-hidden="true" />
        <span className="truncate">{kind === "skill" ? `$${label}` : label}</span>
        {meta && <span className="shrink-0 text-[10px] text-muted">{meta}</span>}
      </m.span>
    </NodeViewWrapper>
  );
}

type ChipProps = { retry?: (() => Promise<void>) | undefined; label: string; value: string; meta: string | undefined; status: string; remove: () => void };

function CheckedChip({ target, ...props }: ChipProps & { target: string }) {
  const { t } = useTranslation("workbench");
  const query = useReference(target, props.value);
  const ref = query.isSuccess ? query.data : undefined;
  return <ThreadChip {...props} {...(ref && { target })} status={ref?.status ?? props.status}
    projectName={ref && ref.status !== "unavailable" ? ref.projectName ?? t("freeReference") : undefined}
    label={ref && ref.status !== "unavailable" ? ref.title : props.label} />;
}

function LivePreview({ target, value }: { target: string; value: string }) {
  const { t } = useTranslation("errors");
  const [result, setResult] = useState<ThreadReferenceResult | "network">();
  useEffect(() => {
    const pending: { controller?: AbortController; timer?: ReturnType<typeof setTimeout> } = {};
    function stop() {
      pending.controller?.abort();
      clearTimeout(pending.timer);
    }
    function offline() {
      stop();
      setResult("network");
    }
    async function read() {
      stop();
      if (!navigator.onLine) {
        setResult("network");
        return;
      }
      pending.controller = new AbortController();
      const { signal } = pending.controller;
      const request = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
      try {
        const next = await threads.referencePreview(target, value, request);
        request.throwIfAborted();
        setResult(next);
        if (next.status === "unavailable") {
          detach();
          return;
        }
      } catch {
        if (signal.aborted) return;
        setResult("network");
      }
      // Recheck grants and retry transient failures only while the preview is open.
      pending.timer = setTimeout(read, 3000);
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", read);
    void read();
    return detach;

    function detach() {
      stop();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", read);
    }
  }, [target, value]);
  if (result === "network") return <span>{t("codeClientNetwork")}</span>;
  return result ? <PreviewContent preview={result} /> : <span>…</span>;
}

function PreviewContent({ preview }: { preview: ThreadReferenceResult }) {
  const { t } = useTranslation("workbench");
  const unavailable = preview.status === "unavailable";
  const { projectHint } = useContext(MarkdownLinks);
  const excerpt = unavailable ? undefined : preview.messages?.findLast(item => item.role === "user" && item.text.trim())?.text.trim();
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      <span className="block font-medium">{unavailable ? t("referenceUnavailable") : [projectHint?.(preview.threadId), preview.title].filter(Boolean).join(" · ")}</span>
      <span className="mt-1 block text-secondary">
        {unavailable ? t("referencePreviewUnavailable") : excerpt || t("referencePreviewEmpty")}
      </span>
    </span>
  );
}

function ThreadChip({ retry, label, value, status, meta, preview, target, projectName, remove }: ChipProps & {
  preview?: ThreadReferenceResult | undefined;
  projectName?: string | undefined;
  target?: string;
}) {
  const [open, setOpen] = useState(false);
  const scope = useContext(ReferenceScope);
  if (scope?.invalidReferences?.includes(value)) status = "unavailable";
  const draft = !preview && !target && status !== "unavailable";
  const { t } = useTranslation("workbench");
  const source = preview?.status !== "unavailable" && status !== "unavailable" ? preview : undefined;
  const { projectHint, composerSource } = useContext(MarkdownLinks);
  const origin = status !== "unavailable" ? composerSource?.(value) : undefined;
  // The portable clipboard label includes the project. Strip only an exact, known pair.
  if (draft && origin?.name && label === origin.name + " · " + origin.title) label = origin.title;
  const hint = status !== "unavailable" ? [origin?.name ?? projectName, projectHint?.(value)].filter(Boolean).join(" · ") : undefined;
  const showProject = hint && !origin?.sameProject;
  const title = status === "unavailable" ? t("referenceUnavailable") : source?.title ?? label;
  label = hint ? `${hint} · ${title}` : title;
  if (status === "archived") meta = t("referenceArchived");
  const unavailable = status === "unavailable";
  const archived = status === "archived";
  const Icon = unavailable ? CircleAlert : archived ? Archive : MessageSquare;
  const chip = (
      <m.span
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={MOTION_FAST}
        tabIndex={0}
        onKeyDownCapture={event => {
          if (event.nativeEvent.isComposing || (event.key !== "Backspace" && event.key !== "Delete")) return;
          event.preventDefault();
          event.stopPropagation();
          remove();
        }}
        className={cn(
          "group/thread inline-flex min-w-0 max-w-[min(100%,20rem)] items-center gap-1 rounded-md border px-1.5 py-px text-[13px]/5 font-medium select-none focus-visible:outline-2 focus-visible:outline-accent",
          unavailable ? "border-danger/30 bg-danger/10 text-danger" : "border-hairline bg-hover text-primary",
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="max-w-[16em] truncate">{title}</span>
        {showProject && <span className="max-w-[35%] truncate border-l border-hairline pl-1 text-xs font-normal text-secondary">{hint}</span>}
        {archived && <span className="shrink-0 text-xs font-normal text-secondary">{meta}</span>}
        {unavailable && retry && <button type="button" aria-label={t("inspectRetry")} disabled={scope?.retrying}
          data-inline-ref-invalid="true" className="inline-grid size-5 shrink-0 place-items-center rounded-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-accent"
          onMouseDown={event => event.preventDefault()} onClick={event => {
            event.stopPropagation();
            void retry();
          }}><RefreshCw className="size-3" aria-hidden /></button>}
        <button
          type="button"
          data-inline-ref-invalid={unavailable && !retry || undefined}
          aria-label={t("referenceRemove", { title })}
          onMouseDown={event => event.preventDefault()}
          onClick={event => {
            event.stopPropagation();
            remove();
          }}
          className={cn(
            "inline-grid size-5 shrink-0 cursor-pointer place-items-center rounded-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-accent [.ProseMirror[contenteditable=false]_&]:hidden",
            !unavailable && "pointer-fine:opacity-0 group-hover/thread:opacity-100 group-focus-within/thread:opacity-100",
          )}
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      </m.span>
  );
  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex max-w-[calc(100%-4px)] align-baseline">
      <Tooltip side="top" className="max-w-[min(22rem,90vw)] px-3 py-2" onOpenChange={setOpen} content={
        unavailable ? <PreviewContent preview={{ status: "unavailable" }} />
          : draft ? <span className="font-medium [overflow-wrap:anywhere]">{label}</span>
          : preview ? <PreviewContent preview={preview} />
          : open && target ? <LivePreview target={target} value={value} /> : null
      }>
        {chip}
      </Tooltip>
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
    return ReactNodeViewRenderer(ComposerChipNodeView, {
      stopEvent: ({ event }) => {
        // Default NodeView.stopEvent only checks target.tagName, letting clicks on inner spans/icons leak to ProseMirror.
        if (event.type.startsWith("drag") || event.type === "drop") return false;
        const target = event.target;
        if (target instanceof Element && target.closest("button, input, select, textarea")) return true;
        if (target instanceof HTMLElement && target.isContentEditable) return true;
        if (event.type === "copy" || event.type === "paste" || event.type === "cut" || event.type === "mousedown") {
          return false;
        }
        return true;
      },
    });
  },

  addProseMirrorPlugins() {
    const nodeName = this.name;
    return [
      new Plugin({
        key: composerChipKeyboardKey,
        props: {
          handleKeyDown: (view, event) => {
            if (event.key !== "Backspace") return false;
            if (view.composing || event.isComposing || event.keyCode === 229) return false;
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
            if (!view.editable) return false;

            const { state } = view;
            const { selection } = state;
            const twoStep = twoStepBackspaceViews.get(view) === true;

            if (!selection.empty) {
              if (twoStep && selection instanceof NodeSelection && selection.node.type.name === nodeName) {
                view.dispatch(closeHistory(state.tr.deleteSelection()).scrollIntoView());
                view.dispatch(closeHistory(view.state.tr));
                return true;
              }
              if (twoStep) {
                let hasChip = false;
                state.doc.nodesBetween(selection.from, selection.to, node => {
                  if (node.type.name === nodeName) hasChip = true;
                });
                if (hasChip) {
                  view.dispatch(closeHistory(state.tr.deleteSelection()).scrollIntoView());
                  view.dispatch(closeHistory(view.state.tr));
                  return true;
                }
              }
              return false;
            }

            const { $from } = selection;
            const before = $from.nodeBefore;

            if (twoStep) {
              if (before?.type.name === nodeName) {
                const chipPos = $from.pos - before.nodeSize;
                view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, chipPos)).scrollIntoView());
                return true;
              }
              // Let a trailing space inserted after a chip be deleted alone instead of deleting the chip.
              return false;
            }

            if (before?.type.name === nodeName) {
              view.dispatch(state.tr.delete($from.pos - before.nodeSize, $from.pos).scrollIntoView());
              return true;
            }
            // Delete trailing single space + preceding chip in one Backspace press for legacy callers.
            if (before?.isText && before.text === " ") {
              const prevPos = $from.pos - 1;
              const resolved = state.doc.resolve(prevPos);
              const chip = resolved.nodeBefore;
              if (chip?.type.name === nodeName) {
                view.dispatch(state.tr.delete(prevPos - chip.nodeSize, $from.pos).scrollIntoView());
                return true;
              }
            }
            return false;
          },
        },
      }),
    ];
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
  ComposerCitationExtension,
];
