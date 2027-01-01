import type { Editor, JSONContent } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { EditorView } from "@tiptap/pm/view";
import {
  delegationTargetSchema,
  extractExecutionRefsFromFragments,
  promptFragmentSchema,
  serializePromptFragments,
  type CitationFragment,
  type ExecutionMentionRef,
  type PromptFragment,
  type ThreadSnapshotWithHistory,
} from "@workloom/contracts";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type {
  ComposerAgentCandidate,
  ComposerCrewMentionCandidate,
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
  ComposerSkillCandidate,
  ComposerSlashCommand,
  ComposerTriggerMatch,
} from "./composer-trigger";

export interface ComposerKeydownBridge {
  trigger: ComposerTriggerMatch | null;
  optionCount: number;
  clampedIndex: number;
  selectablePresets: readonly ComposerPresetMentionCandidate[];
  selectableCrews: readonly ComposerCrewMentionCandidate[];
  selectableMembers: readonly ComposerMemberMentionCandidate[];
  selectableAgents: readonly ComposerAgentCandidate[];
  filteredCommands: readonly ComposerSlashCommand[];
  filteredSkills: readonly ComposerSkillCandidate[];
  fileState: ComposerFileSearchState;
  dismissTrigger: () => boolean;
  setActiveIndex: (fn: (prev: number) => number) => void;
  selectPresetMention: (item: ComposerPresetMentionCandidate) => void;
  selectCrewMention: (item: ComposerCrewMentionCandidate) => void;
  selectMemberMention: (item: ComposerMemberMentionCandidate) => void;
  selectAgent: (agent: ComposerAgentCandidate) => void;
  selectFile: (file: ComposerFileCandidate) => void;
  selectCommand: (cmd: ComposerSlashCommand) => void;
  selectSkill: (skill: ComposerSkillCandidate) => void;
  handleHistoryKey: (view: EditorView, direction: "up" | "down") => boolean;
  onEscape?: (() => void) | undefined;
  submit: (invert: boolean) => void;
}

export function insertComposerChip(editor: Editor, trigger: ComposerTriggerMatch,
  attrs: {
    kind: "file" | "skill" | "preset" | "crew" | "child_thread" | "target";
    label: string;
    value: string;
    target?: string | undefined;
    meta?: string | undefined;
    skillPath?: string | undefined;
    status?: "active" | "missing" | "forbidden" | "unavailable" | undefined;
    reason?: string | undefined;
  },
  options?: { readonly trailingSpace?: boolean | undefined }) {
  const content: JSONContent[] = [{ type: "composerChip", attrs }];
  if (options?.trailingSpace !== false) content.push({ type: "text", text: " " });
  editor.chain().focus()
    .command(({ tr }) => { closeHistory(tr); return true; })
    .deleteRange({ from: trigger.from, to: trigger.to })
    .insertContent(content)
    .run();
  // Separate a follow-up edit (typing, Backspace, paste) from chip insertion.
  editor.view.dispatch(closeHistory(editor.state.tr));
}

export function docHasCitationBlock(doc?: JSONContent): boolean {
  return Boolean(doc?.content?.some(block => block.type === "citationBlock"));
}

export function insertCitationBlock(
  editor: Editor,
  fragment: CitationFragment,
  options?: { readonly focus?: boolean | undefined },
): boolean {
  if (editor.isDestroyed || !editor.isEditable) return false;
  const node: JSONContent = {
    type: "citationBlock",
    attrs: {
      id: fragment.id,
      source: fragment.source,
      excerpt: fragment.excerpt,
      anchor: fragment.anchor,
      note: fragment.note ?? null,
    },
  };
  const { doc, selection } = editor.state;
  const shouldFocus = options?.focus !== false;
  const chain = editor.chain().command(({ tr }) => { closeHistory(tr); return true; });
  if (shouldFocus) {
    // Insert at remembered selection when available; append a trailing paragraph so typing continues smoothly.
    const pos = selection.empty ? selection.from : selection.to;
    const isEnd = pos >= doc.content.size - 1;
    if (isEnd) {
      chain.focus().insertContentAt(doc.content.size, [node, { type: "paragraph" }]);
    } else {
      chain.focus().insertContentAt(pos, node);
    }
    const ok = chain.run();
    editor.view.dispatch(closeHistory(editor.state.tr));
    return ok;
  }
  // Comment save keeps reading viewport & focus stable: append citation without stealing focus.
  const isEmptySingleParagraph =
    doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.firstChild.content.size === 0;
  const ok = isEmptySingleParagraph
    ? editor.chain().insertContentAt({ from: 0, to: doc.content.size }, [node, { type: "paragraph" }]).run()
    : editor.chain().insertContentAt(doc.content.size, node).run();
  editor.view.dispatch(closeHistory(editor.state.tr));
  return ok;
}

export function insertPlainQuoteText(editor: Editor, text: string): boolean {
  if (editor.isDestroyed || !editor.isEditable) return false;
  const lines = text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) return false;
  const quote = lines.map(line => `> ${line}`).join("\n");
  const { doc, selection } = editor.state;
  const hasBefore = selection.from > 1 && doc.textBetween(Math.max(0, selection.from - 2), selection.from, "\n").trim().length > 0;
  const content: JSONContent[] = [
    ...(hasBefore ? [{ type: "paragraph" }] : []),
    ...quote.split("\n").map(line => ({ type: "paragraph", content: [{ type: "text", text: line }] })),
    { type: "paragraph" },
  ];
  const ok = editor.chain()
    .focus()
    .command(({ tr }) => { closeHistory(tr); return true; })
    .insertContentAt({ from: selection.from, to: selection.to }, content)
    .run();
  editor.view.dispatch(closeHistory(editor.state.tr));
  return ok;
}

export function extractPromptFragments(doc?: JSONContent): PromptFragment[] {
  if (!doc?.content?.length) return [];
  const fragments: PromptFragment[] = [];
  const pushText = (text: string) => {
    if (!text) return;
    const last = fragments.at(-1);
    if (last?.kind === "text") {
      fragments[fragments.length - 1] = { kind: "text", text: last.text + text };
    } else {
      fragments.push({ kind: "text", text });
    }
  };
  let previousWasCitation = false;
  doc.content.forEach((block, blockIndex) => {
    if (block.type === "citationBlock") {
      const attrs = block.attrs;
      const note = typeof attrs?.note === "string" && attrs.note.trim() ? attrs.note.trim() : undefined;
      const parsed = promptFragmentSchema.safeParse({
        kind: "citation",
        id: attrs?.id,
        source: attrs?.source,
        excerpt: attrs?.excerpt,
        anchor: attrs?.anchor,
        ...(note !== undefined ? { note } : {}),
      });
      if (parsed.success && parsed.data.kind === "citation") {
        // Drop trailing blank separator right before a citation block; serializePromptFragments guarantees \n\n.
        const last = fragments.at(-1);
        if (last?.kind === "text") {
          const trimmedEnd = last.text.replace(/\n+$/, "");
          if (!trimmedEnd) fragments.pop();
          else if (trimmedEnd !== last.text) fragments[fragments.length - 1] = { kind: "text", text: trimmedEnd };
        }
        fragments.push(parsed.data);
        previousWasCitation = true;
      }
      return;
    }
    const isEmptyBlock = !block.content?.length;
    if (previousWasCitation && isEmptyBlock) {
      // Skip empty spacer paragraphs immediately following a citation block.
      return;
    }
    if (blockIndex > 0 && !previousWasCitation) pushText("\n");
    previousWasCitation = false;
    for (const node of block.content ?? []) {
      if (node.type === "text") {
        pushText(node.text ?? "");
        continue;
      }
      if (node.type === "hardBreak") {
        pushText("\n");
        continue;
      }
      if (node.type !== "composerChip" || !node.attrs) continue;
      const kind = typeof node.attrs.kind === "string" ? node.attrs.kind : "";
      const value = typeof node.attrs.value === "string" ? node.attrs.value : "";
      const label = typeof node.attrs.label === "string" ? node.attrs.label : "";
      const meta = typeof node.attrs.meta === "string" && node.attrs.meta ? node.attrs.meta : undefined;
      const skillPath = typeof node.attrs.skillPath === "string" && node.attrs.skillPath ? node.attrs.skillPath : undefined;
      if (kind === "preset" && value) {
        fragments.push({ kind: "preset", presetId: value, label: label || value, ...(meta && { meta }) });
      } else if (kind === "crew" && value) {
        fragments.push({ kind: "crew", crewId: value, label: label || value });
      } else if (kind === "child_thread" && value) {
        fragments.push({ kind: "child_thread", childThreadId: value, label: label || value, ...(meta && { meta }) });
      } else if (kind === "target" && typeof node.attrs.target === "string" && node.attrs.target) {
        let parsedTarget: unknown;
        try {
          parsedTarget = JSON.parse(node.attrs.target);
        } catch {
          parsedTarget = undefined;
        }
        const selection = delegationTargetSchema.safeParse(parsedTarget);
        if (selection.success) {
          fragments.push({
            kind: "target",
            target: selection.data,
            label: label || `${selection.data.instanceId}/${selection.data.model}`,
            ...(meta && { meta }),
          });
        } else {
          pushText(`@${label || value || "target"}`);
        }
      } else if (kind === "thread" && value) {
        fragments.push({ kind: "thread", threadId: value, label: label || value });
      } else if (kind === "file" && value) {
        fragments.push({ kind: "file", path: value, label: label || value.split("/").at(-1) || value });
      } else if (kind === "skill" && value) {
        fragments.push({ kind: "skill", name: value, ...(skillPath && { path: skillPath }) });
      } else {
        pushText(`[${label || "attachment"}]`);
      }
    }
  });
  return fragments;
}

export function promptFragmentsEqual(left: readonly PromptFragment[], right: readonly PromptFragment[]): boolean {
  if (left.length !== right.length) return false;
  return JSON.stringify(left) === JSON.stringify(right);
}

export function serializeComposerDocText(doc?: JSONContent): string {
  return serializePromptFragments(extractPromptFragments(doc));
}

export function appendExecutionMentionChips(
  doc: JSONContent | undefined,
  text: string,
  chips: readonly {
    kind: "preset" | "crew" | "child_thread";
    label: string;
    value: string;
    meta?: string | undefined;
    status?: "active" | "missing" | "forbidden" | "unavailable" | undefined;
    reason?: string | undefined;
  }[],
): { text: string; doc: JSONContent | undefined } {
  if (!chips.length) return { text, doc };
  const baseBlocks: JSONContent[] = doc?.content?.length
    ? structuredClone(doc.content)
    : text.split("\n").map(line => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : [] }));
  const first = baseBlocks[0] ?? { type: "paragraph", content: [] };
  const existing = [...(first.content ?? [])];
  const existingKeys = new Set(
    baseBlocks.flatMap(b => b.content ?? [])
      .filter(n => n.type === "composerChip" && n.attrs)
      .map(n => `${n.attrs!.kind}:${n.attrs!.value}`),
  );
  const appended: JSONContent[] = [];
  for (const chip of chips) {
    if (existingKeys.has(`${chip.kind}:${chip.value}`)) continue;
    appended.push({ type: "composerChip", attrs: { status: "active", ...chip } });
  }
  if (!appended.length) return { text, doc };
  baseBlocks[0] = { ...first, content: [...appended, ...existing] };
  const nextDoc: JSONContent = { type: "doc", content: baseBlocks };
  return { text: serializeComposerDocText(nextDoc), doc: nextDoc };
}

export interface BrokenExecutionChipInfo {
  readonly kind: "preset" | "crew" | "child_thread" | "target";
  readonly id: string;
  readonly label: string;
  readonly status: "missing" | "forbidden" | "unavailable";
  readonly reason?: string | undefined;
}

const EXECUTION_CHIP_KINDS = new Set<string>(["preset", "crew", "child_thread", "target"]);

export function composerChips(doc?: JSONContent) {
  return (doc?.content ?? [])
    .flatMap(block => block.content ?? [])
    .filter(node => node.type === "composerChip" && node.attrs)
    .map(node => node.attrs!);
}

export function syncCrewMixWithDoc<T extends { readonly baseCrewId: string | null; readonly selectedPresetIds: readonly string[] }>(
  doc: JSONContent | undefined,
  crewMix: T,
): T {
  if (crewMix.selectedPresetIds.length === 0) return crewMix;
  const refs = extractExecutionMentionRefs(doc);
  if (crewMix.baseCrewId && refs.some(ref => ref.kind === "crew" && ref.crewId === crewMix.baseCrewId)) {
    return crewMix;
  }
  const presentPresetIds = new Set(
    refs.filter((ref): ref is Extract<ExecutionMentionRef, { kind: "preset" }> => ref.kind === "preset").map(ref => ref.presetId),
  );
  const remaining = crewMix.selectedPresetIds.filter(id => presentPresetIds.has(id));
  if (remaining.length === crewMix.selectedPresetIds.length) return crewMix;
  if (remaining.length === 0) {
    return { ...crewMix, baseCrewId: null, selectedPresetIds: [] };
  }
  return { ...crewMix, selectedPresetIds: remaining };
}

export function extractExecutionMentionRefs(doc?: JSONContent): ExecutionMentionRef[] {
  return extractExecutionRefsFromFragments(extractPromptFragments(doc));
}

export function findBrokenExecutionChips(
  doc?: JSONContent,
  statusOverrides?: Readonly<Record<string, { status: "active" | "missing" | "forbidden" | "unavailable"; reason?: string }>>,
): BrokenExecutionChipInfo[] {
  const broken: BrokenExecutionChipInfo[] = [];
  const seen = new Set<string>();
  for (const attrs of composerChips(doc)) {
    if (typeof attrs.kind !== "string" || !EXECUTION_CHIP_KINDS.has(attrs.kind)) continue;
    const id = typeof attrs.value === "string" ? attrs.value : "";
    if (!id) continue;
    const key = `${attrs.kind}:${id}`;
    const override = statusOverrides?.[key];
    const status = override ? override.status : attrs.status;
    if (status !== "missing" && status !== "forbidden" && status !== "unavailable") continue;
    if (seen.has(key)) continue;
    seen.add(key);
    broken.push({
      kind: attrs.kind as BrokenExecutionChipInfo["kind"],
      id,
      label: typeof attrs.label === "string" && attrs.label ? attrs.label : id,
      status,
      reason: override?.reason ?? (typeof attrs.reason === "string" && attrs.reason ? attrs.reason : undefined),
    });
  }
  return broken;
}

export function replaceCrewExecutionChips(
  doc: JSONContent | undefined,
  text: string,
  removeKeys: ReadonlySet<string>,
  chips: readonly {
    kind: "preset" | "crew" | "child_thread";
    label: string;
    value: string;
    meta?: string | undefined;
    status?: "active" | "missing" | "forbidden" | "unavailable" | undefined;
    reason?: string | undefined;
  }[],
): { text: string; doc: JSONContent | undefined } {
  let currentDoc = doc;
  let currentText = text;
  if (removeKeys.size > 0 && currentDoc?.content?.length) {
    const nextBlocks = currentDoc.content.map(block => {
      const content = block.content ?? [];
      const filtered = content.filter(node =>
        node.type !== "composerChip" ||
        typeof node.attrs?.kind !== "string" ||
        typeof node.attrs?.value !== "string" ||
        !removeKeys.has(`${node.attrs.kind}:${node.attrs.value}`),
      );
      return { ...block, content: filtered };
    });
    const hasChips = nextBlocks.some(b => b.content?.some(n => n.type === "composerChip"));
    const prunedDoc: JSONContent = { type: "doc", content: nextBlocks };
    currentText = serializeComposerDocText(prunedDoc);
    currentDoc = hasChips ? prunedDoc : undefined;
  }
  return appendExecutionMentionChips(currentDoc, currentText, chips);
}

export function removeExecutionMentionChip(
  doc: JSONContent | undefined,
  kind: "preset" | "crew" | "child_thread" | "target",
  value: string,
): { text: string; doc: JSONContent | undefined } {
  if (!doc?.content?.length) return { text: "", doc: undefined };
  let removed = false;
  const nextBlocks = doc.content.map(block => {
    const content = block.content ?? [];
    const filtered: JSONContent[] = [];
    for (let i = 0; i < content.length; i++) {
      const node = content[i]!;
      if (node.type === "composerChip" && node.attrs?.kind === kind && node.attrs?.value === value) {
        removed = true;
        if (content[i + 1]?.type === "text" && content[i + 1]?.text === " ") i++;
        continue;
      }
      filtered.push(node);
    }
    return { ...block, content: filtered };
  });
  if (!removed) return { text: serializeComposerDocText(doc), doc };
  const hasChips = nextBlocks.some(b => b.content?.some(n => n.type === "composerChip"));
  const nextDoc: JSONContent = { type: "doc", content: nextBlocks };
  return { text: serializeComposerDocText(nextDoc), doc: hasChips ? nextDoc : undefined };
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

  if (bridge.trigger && (bridge.trigger.kind === "file" || bridge.optionCount > 0)) {
    if (event.key === "Escape") {
      event.preventDefault();
      bridge.dismissTrigger();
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
        } else {
          let cursor = bridge.clampedIndex;
          if (cursor < bridge.selectablePresets.length) {
            const item = bridge.selectablePresets[cursor];
            if (item) bridge.selectPresetMention(item);
          } else if ((cursor -= bridge.selectablePresets.length) < bridge.selectableCrews.length) {
            const item = bridge.selectableCrews[cursor];
            if (item) bridge.selectCrewMention(item);
          } else if ((cursor -= bridge.selectableCrews.length) < bridge.selectableMembers.length) {
            const item = bridge.selectableMembers[cursor];
            if (item) bridge.selectMemberMention(item);
          } else if ((cursor -= bridge.selectableMembers.length) < bridge.selectableAgents.length) {
            const agent = bridge.selectableAgents[cursor];
            if (agent) bridge.selectAgent(agent);
          } else if (bridge.fileState.status === "ready") {
            const file = bridge.fileState.items[cursor - bridge.selectableAgents.length];
            if (file) bridge.selectFile(file);
          }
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
    if (!editor || disabled) return;
    const dom = editor.view.dom;
    // Refocus restores the selection after the browser has scrolled to the start.
    // Observe the first layout and reflows, never the user's own scroll events.
    const observer = new ResizeObserver(() => {
      if (!editor.isDestroyed && editor.view.hasFocus() && !editor.view.composing && dom.scrollHeight > dom.clientHeight) {
        editor.commands.scrollIntoView();
      }
    });
    const watch = () => observer.observe(dom);
    const stop = () => observer.disconnect();
    if (editor.view.hasFocus()) watch();
    dom.addEventListener("focus", watch);
    dom.addEventListener("blur", stop);
    return () => {
      stop();
      dom.removeEventListener("focus", watch);
      dom.removeEventListener("blur", stop);
    };
  }, [disabled, editor]);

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
