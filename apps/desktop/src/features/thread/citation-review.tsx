import { citationAccent, citationHighlight } from "./citation-highlight";
import {
  AlertTriangle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpLeft,
  Loader2,
  Lock,
  MessageSquarePlus,
  Pencil,
  Quote,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type CitationSourceState = "ok" | "rewritten" | "ambiguous" | "unavailable" | "unloaded";

export type ReviewMessage = {
  id: string;
  role: "user" | "assistant";
  turnLabel: string;
  paragraphs: string[];
  streaming?: boolean;
  hiddenUntilLoaded?: boolean;
  historyPage?: string | undefined;
};

export type Excerpt = {
  id: string;
  messageId: string;
  paragraph: number;
  start: number;
  text: string;
  note: string;
  turnLabel: string;
  sectionLabel?: string | undefined;
  sourceState?: CitationSourceState | undefined;
  sourceReason?: string | undefined;
};

export type SentMessage = {
  id: string;
  items: Excerpt[];
  body: string;
};

type PopupTarget = {
  item: Excerpt;
  canComment: boolean;
  blockedReason?: string | undefined;
};

type Popup = {
  target: PopupTarget;
  rect: { left: number; top: number; bottom: number; composerTop: number };
  mode: "bar" | "menu" | "edit";
  editingId?: string | undefined;
};

type ReturnOrigin = {
  anchorMessageId: string;
  anchorOffsetTop: number;
  fallbackScrollTop: number;
  triggerId?: string | undefined;
};

type HistoryLoadState = {
  status: "idle" | "loading" | "error";
  source?: "banner" | "excerpt" | undefined;
  pageKey?: string | undefined;
  messageIds?: string[] | undefined;
  targetItem?: Excerpt | undefined;
  triggerId?: string | undefined;
};

const isLongExcerpt = (text: string) => text.length > 56 || text.includes("\n");

function formatPlainQuote(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  return lines.map(line => `> ${line}`).join("\n");
}

function getParagraphTextWithoutControls(el: HTMLElement): string {
  return el.textContent ?? "";
}

function resolveSectionLabel(paragraphs: string[], index: number): string | undefined {
  for (let i = index; i >= 0; i -= 1) {
    const p = paragraphs[i]?.trim();
    if (p && /^\d{2}\s+/.test(p)) return p.replace(/\s+/g, " ");
  }
  return undefined;
}

export function CitationReview({
  messages,
  initial = [],
  initialSent = [],
  readOnly = false,
  historyRetryFault = false,
  en,
}: {
  messages: ReviewMessage[];
  initial?: Excerpt[] | undefined;
  initialSent?: SentMessage[] | undefined;
  readOnly?: boolean | undefined;
  historyRetryFault?: boolean | undefined;
  en: boolean;
}) {
  const t = useCallback((zh: string, english: string) => (en ? english : zh), [en]);

  const [items, setItems] = useState<Excerpt[]>(initial);
  const [sent, setSent] = useState<SentMessage[]>(initialSent);
  const [streamingIds, setStreamingIds] = useState<Set<string>>(
    () => new Set(messages.filter(m => m.streaming).map(m => m.id)),
  );
  const [loadedIds, setLoadedIds] = useState<Set<string>>(
    () => new Set(messages.filter(m => !m.hiddenUntilLoaded).map(m => m.id)),
  );
  const [popup, setPopup] = useState<Popup>();
  const [body, setBody] = useState("");
  const [active, setActive] = useState<Excerpt>();
  const [returnOrigin, setReturnOrigin] = useState<ReturnOrigin>();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState("");
  const [lastRemoved, setLastRemoved] = useState<{ item: Excerpt; index: number }>();
  const [historyLoad, setHistoryLoad] = useState<HistoryLoadState>({ status: "idle" });

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const draftListRef = useRef<HTMLDivElement>(null);
  const composerBoxRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<{ start: number; end: number } | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const nextIdRef = useRef(1);
  const historyAttemptRef = useRef(0);
  const historyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prependAnchorRef = useRef<{ anchorMessageId: string; anchorOffsetTop: number } | null>(null);
  const paragraphRefs = useRef(new Map<string, HTMLElement>());

  const paragraphKey = (messageId: string, paragraph: number) => `${messageId}:${paragraph}`;

  const visibleMessages = useMemo(
    () => messages.filter(m => loadedIds.has(m.id)),
    [messages, loadedIds],
  );
  const nextUnloadedPage = useMemo(() => {
    const first = messages.find(m => !loadedIds.has(m.id));
    if (!first) return null;
    const key = first.historyPage ?? first.id;
    const group = messages.filter(m => (m.historyPage ?? m.id) === key && !loadedIds.has(m.id));
    return {
      key,
      messageIds: group.map(m => m.id),
      label: group.find(m => m.role === "assistant")?.turnLabel ?? first.turnLabel,
    };
  }, [messages, loadedIds]);
  const hasUnloadedHistory = nextUnloadedPage !== null;
  const anyStreaming = streamingIds.size > 0;

  useEffect(() => {
    return () => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    };
  }, []);

  const captureViewportAnchor = useCallback((): ReturnOrigin | undefined => {
    const reader = readerRef.current;
    if (!reader) return undefined;
    const readerRect = reader.getBoundingClientRect();
    const messageEls = reader.querySelectorAll<HTMLElement>("[data-citation-message]");
    for (const el of messageEls) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > readerRect.top + 1 && el.dataset.citationMessage) {
        return {
          anchorMessageId: el.dataset.citationMessage,
          anchorOffsetTop: rect.top - readerRect.top,
          fallbackScrollTop: reader.scrollTop,
        };
      }
    }
    return undefined;
  }, []);

  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    const reader = readerRef.current;
    if (!anchor || !reader) return;
    prependAnchorRef.current = null;
    const el = reader.querySelector<HTMLElement>(
      `[data-citation-message="${CSS.escape(anchor.anchorMessageId)}"]`,
    );
    if (!el) return;
    const readerRect = reader.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const delta = elRect.top - readerRect.top - anchor.anchorOffsetTop;
    if (Math.abs(delta) > 0.5) reader.scrollTop += delta;
  }, [loadedIds]);

  const resolvePageForMessage = useCallback(
    (messageId: string) => {
      const target = messages.find(m => m.id === messageId);
      const key = target?.historyPage ?? messageId;
      const group = messages.filter(m => (m.historyPage ?? m.id) === key);
      return {
        key,
        messageIds: group.length ? group.map(m => m.id) : [messageId],
        label: group.find(m => m.role === "assistant")?.turnLabel ?? target?.turnLabel ?? "",
      };
    },
    [messages],
  );

  const makeExcerptId = () => `cit-${Date.now().toString(36)}-${nextIdRef.current++}`;

  const scrollToExcerpt = useCallback(
    (item: Excerpt, triggerId?: string, preCapturedOrigin?: ReturnOrigin) => {
      if (triggerId) {
        const origin = preCapturedOrigin ?? captureViewportAnchor();
        if (origin) {
          setReturnOrigin(prev => prev ?? { ...origin, triggerId });
        }
      }
      setActive(item);
      requestAnimationFrame(() => {
        const target = paragraphRefs.current.get(paragraphKey(item.messageId, item.paragraph));
        target?.scrollIntoView({ block: "center", behavior: "instant" });
      });
    },
    [captureViewportAnchor],
  );

  const startHistoryLoad = useCallback(
    (opts: {
      pageKey: string;
      messageIds: string[];
      label: string;
      source: "banner" | "excerpt";
      targetItem?: Excerpt | undefined;
      triggerId?: string | undefined;
    }) => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
      const origin = opts.source === "excerpt" ? captureViewportAnchor() : undefined;
      setHistoryLoad({
        status: "loading",
        source: opts.source,
        pageKey: opts.pageKey,
        messageIds: opts.messageIds,
        ...(opts.targetItem ? { targetItem: opts.targetItem } : {}),
        ...(opts.triggerId ? { triggerId: opts.triggerId } : {}),
      });
      setNotice(
        opts.label
          ? t(`正在加载${opts.label}…`, `Loading ${opts.label}…`)
          : t("正在加载更早轮次…", "Loading earlier turns…"),
      );
      const attempt = ++historyAttemptRef.current;
      historyTimerRef.current = setTimeout(() => {
        if (historyRetryFault && attempt === 1) {
          setHistoryLoad({
            status: "error",
            source: opts.source,
            pageKey: opts.pageKey,
            messageIds: opts.messageIds,
            ...(opts.targetItem ? { targetItem: opts.targetItem } : {}),
            ...(opts.triggerId ? { triggerId: opts.triggerId } : {}),
          });
          setNotice(t("历史读取失败，未跳转", "Failed to load history; stayed in place"));
          return;
        }
        if (opts.source === "banner") {
          const anchor = captureViewportAnchor();
          if (anchor) {
            prependAnchorRef.current = {
              anchorMessageId: anchor.anchorMessageId,
              anchorOffsetTop: anchor.anchorOffsetTop,
            };
          }
        }
        setLoadedIds(prev => {
          const next = new Set(prev);
          for (const id of opts.messageIds) next.add(id);
          return next;
        });
        setHistoryLoad({ status: "idle" });
        setNotice("");
        if (opts.source === "excerpt" && opts.targetItem) {
          scrollToExcerpt({ ...opts.targetItem, sourceState: "ok" }, opts.triggerId, origin);
        }
      }, 320);
    },
    [captureViewportAnchor, historyRetryFault, scrollToExcerpt, t],
  );

  const handleLocate = useCallback(
    (item: Excerpt, triggerId: string) => {
      const state = item.sourceState ?? "ok";
      if (state === "rewritten") {
        setActive(undefined);
        setNotice(item.sourceReason ?? t("原文已改写，未自动跳转", "Source changed; stayed in place"));
        return;
      }
      if (state === "ambiguous") {
        setActive(undefined);
        setNotice(item.sourceReason ?? t("存在多处匹配，无法唯一定位", "Multiple matches; cannot locate uniquely"));
        return;
      }
      if (state === "unavailable") {
        setActive(undefined);
        setNotice(item.sourceReason ?? t("来源不可访问，仅保留摘录", "Source unavailable; snapshot retained"));
        return;
      }
      if (!loadedIds.has(item.messageId) || state === "unloaded") {
        const page = resolvePageForMessage(item.messageId);
        startHistoryLoad({
          pageKey: page.key,
          messageIds: page.messageIds,
          label: page.label || item.turnLabel,
          source: "excerpt",
          targetItem: item,
          triggerId,
        });
        return;
      }
      setNotice("");
      scrollToExcerpt(item, triggerId);
    },
    [loadedIds, resolvePageForMessage, scrollToExcerpt, startHistoryLoad, t],
  );

  const returnToOrigin = useCallback(() => {
    const origin = returnOrigin;
    if (!origin) return;
    setReturnOrigin(undefined);
    setActive(undefined);
    const reader = readerRef.current;
    if (reader) {
      const el = reader.querySelector<HTMLElement>(
        `[data-citation-message="${CSS.escape(origin.anchorMessageId)}"]`,
      );
      if (el) {
        const readerRect = reader.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        reader.scrollTop += elRect.top - readerRect.top - origin.anchorOffsetTop;
      } else {
        reader.scrollTo({ top: origin.fallbackScrollTop, behavior: "instant" });
      }
    }
    if (origin.triggerId) {
      const id = origin.triggerId;
      requestAnimationFrame(() => {
        document.getElementById(id)?.focus({ preventScroll: true });
      });
    }
  }, [returnOrigin]);

  const closePopup = useCallback((restoreFocus = false) => {
    setPopup(undefined);
    window.getSelection()?.removeAllRanges();
    if (restoreFocus) {
      const el = returnFocusRef.current;
      returnFocusRef.current = null;
      if (el?.isConnected) requestAnimationFrame(() => el.focus({ preventScroll: true }));
    } else {
      returnFocusRef.current = null;
    }
  }, []);

  const pick = useCallback(
    (mode: "bar" | "menu"): boolean => {
      const reader = readerRef.current;
      const selection = window.getSelection();
      if (!reader || !selection?.rangeCount || selection.isCollapsed) return false;
      const text = selection.toString().trim();
      if (!text) return false;

      const range = selection.getRangeAt(0).cloneRange();
      if (!reader.contains(range.startContainer) || !reader.contains(range.endContainer)) return false;

      const startEl =
        range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      const endEl =
        range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
      if (startEl?.closest("[data-non-excerpt]") && endEl?.closest("[data-non-excerpt]")) return false;

      const startParagraphEl = startEl?.closest<HTMLElement>("[data-citation-paragraph]");
      if (startParagraphEl && !startParagraphEl.contains(range.endContainer) && range.endOffset === 0) {
        const nextSibling = startParagraphEl.nextElementSibling;
        if (nextSibling?.contains(range.endContainer)) {
          range.setEnd(startParagraphEl, startParagraphEl.childNodes.length);
        }
      }

      const finalEndEl =
        range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
      const endParagraphEl = finalEndEl?.closest<HTMLElement>("[data-citation-paragraph]");
      const startMsgEl = startEl?.closest<HTMLElement>("[data-citation-message]");
      const endMsgEl = finalEndEl?.closest<HTMLElement>("[data-citation-message]");
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) return false;

      const sameMessage = !!startMsgEl && startMsgEl === endMsgEl;
      const sameParagraph = !!startParagraphEl && startParagraphEl === endParagraphEl;
      const messageId = sameMessage ? startMsgEl.dataset.citationMessage : undefined;
      const msg = messageId ? messages.find(m => m.id === messageId) : undefined;
      const isStreaming = !!msg && streamingIds.has(msg.id);

      let canComment = !readOnly && sameMessage && sameParagraph && !!msg && !isStreaming;
      let blockedReason: string | undefined;
      if (readOnly) {
        blockedReason = t("只读会话，不可写入", "Read-only conversation");
      } else if (!sameMessage || !msg || !sameParagraph) {
        canComment = false;
        blockedReason = t("跨消息或段落，仅支持复制和引用", "Copy or quote only across sections");
      } else if (isStreaming) {
        canComment = false;
        blockedReason = t("回答结束后可批注", "Comment when the reply ends");
      }

      const paragraphIndex = sameParagraph ? Number(startParagraphEl.dataset.citationParagraph) : 0;
      let startOffset = 0;
      let exactText = range.toString();
      if (sameParagraph && msg) {
        const prefix = range.cloneRange();
        prefix.selectNodeContents(startParagraphEl);
        prefix.setEnd(range.startContainer, range.startOffset);
        startOffset = prefix.toString().length;
        const fullParagraph = getParagraphTextWithoutControls(startParagraphEl);
        if (fullParagraph.slice(startOffset, startOffset + exactText.length) !== exactText) {
          exactText = range.toString().trim();
        }
      }

      const item: Excerpt = {
        id: makeExcerptId(),
        messageId: msg?.id ?? "cross",
        paragraph: paragraphIndex,
        start: startOffset,
        text: exactText,
        note: "",
        turnLabel: msg?.turnLabel ?? t("跨消息摘录", "Multiple messages"),
        ...(msg && sameParagraph ? { sectionLabel: resolveSectionLabel(msg.paragraphs, paragraphIndex) } : {}),
        sourceState: canComment ? "ok" : undefined,
      };

      const composerTop = composerBoxRef.current?.getBoundingClientRect().top ?? window.innerHeight - 16;
      returnFocusRef.current = null;
      setPopup({
        target: { item, canComment, ...(blockedReason ? { blockedReason } : {}) },
        rect: { left: rect.left, top: rect.top, bottom: rect.bottom, composerTop },
        mode,
      });
      return true;
    },
    [messages, readOnly, streamingIds, t],
  );

  // Focus menu item or edit textarea once when entering that mode.
  const popupMode = popup?.mode;
  const popupEditingId = popup?.editingId;
  const popupItemId = popup?.target.item.id;
  useEffect(() => {
    if (!popupMode) return;
    if (popupMode === "menu") {
      requestAnimationFrame(() => {
        popupRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
      });
    } else if (popupMode === "edit") {
      requestAnimationFrame(() => {
        const ta = editTextareaRef.current;
        if (ta) {
          ta.focus({ preventScroll: true });
          const len = ta.value.length;
          ta.setSelectionRange(len, len);
        }
      });
    }
  }, [popupMode, popupEditingId, popupItemId]);

  const saveExcerpt = useCallback(
    (item: Excerpt, editingId?: string) => {
      setItems(prev =>
        editingId ? prev.map(old => (old.id === editingId ? item : old)) : [...prev, item],
      );
      setLastRemoved(undefined);
      setNotice(editingId ? t("已更新批注", "Comment updated") : t("已加入草稿", "Added to draft"));
      if (!editingId) {
        requestAnimationFrame(() => {
          const list = draftListRef.current;
          if (list) list.scrollTop = list.scrollHeight;
        });
      }
      const restore = editingId !== undefined;
      closePopup(restore);
    },
    [closePopup, t],
  );

  const insertPlainQuote = useCallback(
    (text: string) => {
      const formatted = formatPlainQuote(text);
      if (!formatted) return;
      const input = inputRef.current;
      const start = caretRef.current?.start ?? input?.selectionStart ?? body.length;
      const end = caretRef.current?.end ?? input?.selectionEnd ?? body.length;
      const before = body.slice(0, start);
      const after = body.slice(end);
      const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
      const trail = after ? (after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n") : "\n\n";
      const inserted = `${lead}${formatted}${trail}`;
      const next = `${before}${inserted}${after}`;
      const nextCaret = before.length + inserted.length;
      setBody(next);
      caretRef.current = { start: nextCaret, end: nextCaret };
      setNotice(t("已插入引用文本", "Quote inserted"));
      closePopup(false);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          el.focus({ preventScroll: true });
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [body, closePopup, t],
  );

  const quoteTarget = useCallback(
    (target: PopupTarget) => {
      if (target.canComment) {
        setItems(prev => [...prev, { ...target.item, note: "" }]);
        setLastRemoved(undefined);
        setNotice(t("已加入引用", "Citation added"));
        closePopup(false);
        requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      } else {
        insertPlainQuote(target.item.text);
      }
    },
    [closePopup, insertPlainQuote, t],
  );

  const removeExcerpt = useCallback(
    (id: string) => {
      const index = items.findIndex(item => item.id === id);
      if (index < 0) return;
      const removed = items[index]!;
      if (popup?.editingId === id) closePopup(false);
      if (active?.id === id) setActive(undefined);
      if (historyLoad.status === "error" && historyLoad.targetItem?.id === id) {
        setHistoryLoad({ status: "idle" });
      }
      setItems(prev => prev.filter(item => item.id !== id));
      setLastRemoved({ item: removed, index });
      setNotice(t("已删除一条批注", "Comment removed"));
    },
    [active?.id, closePopup, historyLoad.status, historyLoad.targetItem?.id, items, popup?.editingId, t],
  );

  const undoRemove = useCallback(() => {
    if (!lastRemoved) return;
    const { item, index } = lastRemoved;
    setItems(prev => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, item);
      return next;
    });
    setLastRemoved(undefined);
    setNotice(t("已撤销删除", "Removal undone"));
    requestAnimationFrame(() => {
      document.getElementById(`edit-${item.id}`)?.focus({ preventScroll: true });
    });
  }, [lastRemoved, t]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const openEditForDraftItem = useCallback((item: Excerpt, opener: HTMLElement | null) => {
    returnFocusRef.current = opener;
    const anchor = composerBoxRef.current?.getBoundingClientRect();
    setPopup({
      target: { item: { ...item }, canComment: true },
      editingId: item.id,
      mode: "edit",
      rect: {
        left: anchor?.left ?? 12,
        top: (anchor?.top ?? innerHeight - 240) - 8,
        bottom: anchor?.top ?? innerHeight - 240,
        composerTop: anchor?.top ?? innerHeight - 16,
      },
    });
  }, []);

  const editing = popup?.mode === "edit";

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (popup) {
          e.preventDefault();
          closePopup(true);
        } else if (active) {
          setActive(undefined);
        }
        return;
      }
      if (e.shiftKey && e.key === "F10") {
        if (pick("menu")) e.preventDefault();
      }
    }
    function onPointerDown(e: PointerEvent) {
      if (!(e.target instanceof Element) || e.target.closest("[data-popup]")) return;
      if (popup && !editing) setPopup(undefined);
    }
    function onContextMenu(e: MouseEvent) {
      if (editing) return;
      if (e.target instanceof Element && readerRef.current?.contains(e.target) && pick("menu")) {
        e.preventDefault();
      }
    }
    function onMouseUp(e: MouseEvent) {
      if (editing || e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest("[data-popup]")) return;
      if (e.target instanceof Element && readerRef.current?.contains(e.target)) {
        pick("bar");
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [active, closePopup, editing, pick, popup]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (popup?.mode !== "menu") return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons[(current + 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      buttons[(current - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      buttons.at(-1)?.focus();
    }
  };

  function renderSourceStatus(item: Excerpt) {
    const state = item.sourceState ?? "ok";
    if (state === "ok") return null;
    if (state === "unloaded") {
      if (historyLoad.status === "loading" && historyLoad.targetItem?.id === item.id) {
        return (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-secondary">
            <Loader2 size={11} className="shrink-0 animate-spin" aria-hidden="true" />
            <span>{t(`正在加载${item.turnLabel}…`, `Loading ${item.turnLabel}…`)}</span>
          </p>
        );
      }
      if (historyLoad.status === "error" && historyLoad.targetItem?.id === item.id) {
        return (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-danger">
            <span className="inline-flex items-center gap-1">
              <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
              {t("历史读取失败，未跳转", "History failed to load")}
            </span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const page = resolvePageForMessage(item.messageId);
                startHistoryLoad({
                  pageKey: page.key,
                  messageIds: page.messageIds,
                  label: page.label || item.turnLabel,
                  source: "excerpt",
                  targetItem: item,
                  triggerId: historyLoad.triggerId,
                });
              }}
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              {t("重试", "Retry")}
            </Button>
          </div>
        );
      }
      return (
        <p className="mt-0.5 text-[11px] text-secondary">
          {t("位于未加载的历史分页，点击加载", "In earlier unloaded history; click to load")}
        </p>
      );
    }
    const isUnavailable = state === "unavailable";
    const defaultLabel =
      state === "rewritten"
        ? t("原文已改写，未自动跳转", "Source changed; snapshot retained")
        : state === "ambiguous"
          ? t("存在多处匹配，无法唯一定位", "Multiple matches; snapshot retained")
          : t("来源不可访问，仅保留摘录", "Source unavailable; snapshot retained");
    return (
      <p
        className={cn(
          "mt-0.5 flex items-center gap-1 text-[11px]",
          isUnavailable ? "text-stale" : "text-amber",
        )}
      >
        {isUnavailable ? (
          <Lock size={11} className="shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
        )}
        <span>{item.sourceReason ?? defaultLabel}</span>
      </p>
    );
  }

  function renderExcerpt(item: Excerpt, editable: boolean, scopePrefix: string) {
    const state = item.sourceState ?? "ok";
    const isExpanded = expandedIds.has(`${scopePrefix}-${item.id}`);
    const long = isLongExcerpt(item.text);
    const triggerId = `locate-${scopePrefix}-${item.id}`;
    const isUnloaded = state === "unloaded" && !loadedIds.has(item.messageId);
    const effectiveItem: Excerpt =
      state === "unloaded" && loadedIds.has(item.messageId) ? { ...item, sourceState: "ok" } : item;
    const stale = state === "rewritten" || state === "ambiguous";
    const unavailable = state === "unavailable";
    const borderClass = unavailable
      ? "border-stale"
      : stale
        ? "border-amber"
        : active?.id === item.id
          ? "border-ink"
          : "";

    return (
      <div
        key={`${scopePrefix}-${item.id}`}
        style={borderClass ? undefined : { borderLeftColor: citationAccent(!!item.note) }}
        className={cn(
          "flex items-start gap-1.5 rounded-md border-l-2 bg-subtle px-2.5 py-1.5",
          borderClass,
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start gap-1">
            <button
              id={triggerId}
              type="button"
              title={isExpanded ? undefined : item.text}
              onClick={() => handleLocate(effectiveItem, triggerId)}
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 text-left text-xs text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-strong focus-visible:outline-offset-1 rounded-sm",
                stale || unavailable ? "opacity-90" : "",
              )}
            >
              <Quote size={12} className="mt-1 shrink-0" aria-hidden="true" />
              <span
                className={cn(
                  "min-w-0 flex-1",
                  isExpanded ? "whitespace-pre-wrap break-words" : "truncate",
                )}
              >
                {item.text}
              </span>
            </button>
            {long && (
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-label={
                  isExpanded
                    ? t("收起原文", "Collapse excerpt")
                    : t("展开原文", "Expand excerpt")
                }
                onClick={() => toggleExpand(`${scopePrefix}-${item.id}`)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-sm px-1 py-0.5 text-[11px] text-secondary hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-strong"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp size={12} aria-hidden="true" />
                    <span>{t("收起", "Less")}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={12} aria-hidden="true" />
                    <span>{t("展开", "More")}</span>
                  </>
                )}
              </button>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
            <span>{item.turnLabel}</span>
            {item.sectionLabel && <span>· {item.sectionLabel}</span>}
            {isUnloaded && loadedIds.has(item.messageId) === false && historyLoad.status === "idle" && (
              <span>· {t("历史未加载", "Not loaded")}</span>
            )}
          </div>
          {renderSourceStatus({
            ...effectiveItem,
            sourceState: isUnloaded ? "unloaded" : state === "unloaded" ? "ok" : state,
          })}
          {item.note &&
            (editable ? (
              <button
                type="button"
                onClick={e => openEditForDraftItem(item, e.currentTarget)}
                className="mt-1 block w-full cursor-pointer rounded-sm text-left text-[13px]/5 text-primary break-words hover:underline focus-visible:outline-2 focus-visible:outline-strong"
              >
                {item.note}
              </button>
            ) : (
              <p className="mt-1 whitespace-pre-wrap break-words text-[13px]/5 text-primary">
                {item.note}
              </p>
            ))}
        </div>
        {editable && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              id={`edit-${item.id}`}
              size="iconSm"
              aria-label={t("编辑批注", "Edit comment")}
              onClick={e => openEditForDraftItem(item, e.currentTarget)}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              size="iconSm"
              aria-label={t("删除", "Remove")}
              onClick={() => removeExcerpt(item.id)}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    );
  }

  function renderParagraphContent(msg: ReviewMessage, text: string, paragraphIndex: number) {
    const marks = [
      ...(popup?.mode === "edit" && !popup.editingId ? [popup.target.item] : []),
      ...items.filter(m => (m.sourceState ?? "ok") === "ok"),
      ...sent.flatMap(s => s.items.filter(m => (m.sourceState ?? "ok") === "ok")),
      ...(active && (active.sourceState ?? "ok") === "ok" ? [active] : []),
    ].filter(m => m.messageId === msg.id && m.paragraph === paragraphIndex);

    if (!marks.length) return text;
    const cuts = [
      ...new Set([
        0,
        text.length,
        ...marks.flatMap(m => [
          Math.max(0, Math.min(text.length, m.start)),
          Math.max(0, Math.min(text.length, m.start + m.text.length)),
        ]),
      ]),
    ].sort((a, b) => a - b);

    return cuts.slice(0, -1).map((at, j) => {
      const end = cuts[j + 1]!;
      if (at === end) return null;
      const hits = marks.filter(m => m.start <= at && m.start + m.text.length >= end);
      const isFocused = !!active && hits.some(h => h.id === active.id);
      const annotated = hits.some(h => h.note || h.id === popup?.target.item.id);
      return (
        <span
          key={at}
          className={isFocused ? "rounded-[3px] bg-ink text-ink-fg" : undefined}
          style={!isFocused && hits.length ? citationHighlight(annotated) : undefined}
        >
          {text.slice(at, end)}
        </span>
      );
    });
  }

  const popupItem = popup?.target.item;
  const popupWidth = editing
    ? Math.min(340, typeof window !== "undefined" ? window.innerWidth - 16 : 340)
    : popup?.mode === "menu"
      ? 188
      : popup?.target.canComment
        ? 256
        : 184;
  const popupEstHeight = editing
    ? 228
    : popup?.mode === "menu"
      ? (popup.target.canComment ? 128 : readOnly ? 54 : 116)
      : 52;

  let popupTop = 8;
  let popupLeft = 8;
  if (popup && typeof window !== "undefined") {
    const composerTop = popup.rect.composerTop;
    const below = popup.rect.bottom + 8;
    const above = popup.rect.top - popupEstHeight - 8;
    const maxBottom = Math.min(window.innerHeight - 12, editing ? window.innerHeight - 12 : composerTop - 8);
    if (below + popupEstHeight <= maxBottom) {
      popupTop = below;
    } else if (above >= 8) {
      popupTop = above;
    } else {
      popupTop = Math.max(8, Math.min(below, window.innerHeight - popupEstHeight - 12));
    }
    popupLeft = Math.max(8, Math.min(popup.rect.left, window.innerWidth - popupWidth - 10));
  }

  const canSend = !readOnly && !editing && (items.length > 0 || body.trim().length > 0);

  return (
    <main className="relative flex h-dvh flex-col bg-canvas text-sm/6 text-primary">
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={readerRef}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={() => {
          if (popup && !editing) setPopup(undefined);
        }}
      >
        <div className="mx-auto max-w-2xl space-y-6 px-4 py-7">
          {hasUnloadedHistory && nextUnloadedPage && (
            <div data-non-excerpt className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-secondary">
              {historyLoad.status === "error" && historyLoad.source === "banner" ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-danger">
                    <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                    {t("历史读取失败，未跳转", "History failed to load")}
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      startHistoryLoad({
                        pageKey: nextUnloadedPage.key,
                        messageIds: nextUnloadedPage.messageIds,
                        label: nextUnloadedPage.label,
                        source: "banner",
                      })
                    }
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    {t("重试", "Retry")}
                  </Button>
                </>
              ) : (
                <>
                  <span>{t("更早的对话尚未加载", "Earlier turns are not loaded yet")}</span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={historyLoad.status === "loading"}
                    onClick={() =>
                      startHistoryLoad({
                        pageKey: nextUnloadedPage.key,
                        messageIds: nextUnloadedPage.messageIds,
                        label: nextUnloadedPage.label,
                        source: "banner",
                      })
                    }
                  >
                    {historyLoad.status === "loading" ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    ) : null}
                    {t("加载更早轮次", "Load earlier turns")}
                  </Button>
                </>
              )}
            </div>
          )}

          {visibleMessages.map(msg => {
            const isStreaming = streamingIds.has(msg.id);
            if (msg.role === "user") {
              return (
                <div key={msg.id} data-citation-message={msg.id} className="space-y-1.5">
                  <div className="ml-auto w-fit max-w-[90%] rounded-2xl bg-subtle px-4 py-2.5">
                    {msg.paragraphs.map((text, idx) => (
                      <p key={idx}
                      ref={node => {
                        const key = paragraphKey(msg.id, idx);
                        if (node) paragraphRefs.current.set(key, node);
                        else paragraphRefs.current.delete(key);
                      }}
                      data-citation-paragraph={idx} className="whitespace-pre-wrap break-words">
                        {renderParagraphContent(msg, text, idx)}
                      </p>
                    ))}
                  </div>
                </div>
              );
            }
            return (
              <section key={msg.id} data-citation-message={msg.id} className="space-y-3">
                <div
                  data-non-excerpt
                  className="flex flex-wrap items-center gap-2 text-xs text-muted"
                >
                  <span>{msg.turnLabel}</span>
                  {isStreaming ? (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-sage-soft px-1.5 py-0.5 text-[11px] text-sage">
                      {t("生成中 · 结束后可批注", "Generating · comment when done")}
                    </span>
                  ) : readOnly ? (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-stale-soft px-1.5 py-0.5 text-[11px] text-stale">
                      <Lock size={11} aria-hidden="true" />
                      {t("已归档 · 只读", "Archived · read-only")}
                    </span>
                  ) : null}
                </div>
                <article className="space-y-3">
                  {msg.paragraphs.map((text, idx) => (
                    <p
                      key={idx}
                      ref={node => {
                        const key = paragraphKey(msg.id, idx);
                        if (node) paragraphRefs.current.set(key, node);
                        else paragraphRefs.current.delete(key);
                      }}
                      data-citation-paragraph={idx}
                      className={cn(
                        "break-words",
                        idx === 0
                          ? "text-base font-semibold"
                          : /^\d{2}\s+/.test(text)
                            ? "pt-2 font-semibold"
                            : "",
                      )}
                    >
                      {renderParagraphContent(msg, text, idx)}
                    </p>
                  ))}
                </article>
                {isStreaming && (
                  <div data-non-excerpt className="pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setStreamingIds(prev => {
                          const next = new Set(prev);
                          next.delete(msg.id);
                          return next;
                        });
                        setPopup(undefined);
                        setNotice(t("回答已结束，重新选中文字即可批注", "Reply finished; select text to comment"));
                      }}
                    >
                      {t("模拟回答结束", "Finish reply")}
                    </Button>
                  </div>
                )}
              </section>
            );
          })}

          {sent.map(msg => (
            <div
              key={msg.id}
              data-non-excerpt
              className="ml-auto max-w-[90%] space-y-2 rounded-2xl border border-hairline bg-surface p-3"
            >
              <div className="space-y-1.5">
                {msg.items.map(m => renderExcerpt(m, false, `sent-${msg.id}`))}
              </div>
              {msg.body && <p className="whitespace-pre-wrap break-words text-sm/6">{msg.body}</p>}
            </div>
          ))}
        </div>
      </div>

      {returnOrigin && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <Button
            size="xs"
            variant="secondary"
            className="pointer-events-auto rounded-full shadow-popover"
            onClick={returnToOrigin}
          >
            <CornerUpLeft className="size-3.5" aria-hidden="true" />
            {t("返回原位置", "Return to reading position")}
          </Button>
        </div>
      )}
      </div>

      <div ref={composerBoxRef} className="mx-auto w-full max-w-2xl px-3 pb-4">
        {readOnly ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-composer border border-hairline bg-elevated px-4 py-3 text-xs text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Lock size={13} aria-hidden="true" />
              {t("此对话已归档，仅支持复制和查看历史批注。", "This conversation is archived. Copy and review only.")}
            </span>
            <output aria-live="polite" className="text-muted">
              {notice}
            </output>
          </div>
        ) : (
          <div className="rounded-composer border border-hairline bg-elevated p-3 shadow-composer focus-within:border-strong">
            {items.length > 0 && (
              <div ref={draftListRef} className="max-h-[34dvh] space-y-1.5 overflow-y-auto overscroll-contain pb-1 pr-0.5">
                {items.map(m => renderExcerpt(m, true, "draft"))}
              </div>
            )}
            <textarea
              ref={inputRef}
              rows={2}
              value={body}
              onChange={e => {
                setBody(e.target.value);
                caretRef.current = { start: e.target.selectionStart, end: e.target.selectionEnd };
              }}
              onSelect={e => {
                caretRef.current = {
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                };
              }}
              onBlur={e => {
                caretRef.current = {
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                };
              }}
              aria-label={t("消息", "Message")}
              placeholder={t("补充要求，或直接发送批注…", "Add instructions or send comments…")}
              className="mt-1.5 block w-full resize-none bg-transparent px-1 text-sm/6 text-primary placeholder:text-muted focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-secondary">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <output aria-live="polite" className="truncate">
                  {notice ||
                    (anyStreaming
                      ? t("生成中仅可复制或引用；已结束回答仍可批注", "Generating reply: copy/quote only; finished replies accept comments")
                      : t("选中提问或回答，浮层或右键批注", "Select question or reply text to quote or comment"))}
                </output>
                {lastRemoved && (
                  <Button size="xs" variant="outline" onClick={undoRemove}>
                    <Undo2 className="size-3" aria-hidden="true" />
                    {t("撤销", "Undo")}
                  </Button>
                )}
              </div>
              <Button
                variant="ink"
                size="icon"
                aria-label={t("模拟发送", "Simulate send")}
                disabled={!canSend}
                onClick={() => {
                  const snapshotItems = items.map(item => ({ ...item }));
                  setSent(prev => [...prev, { id: `sent-${Date.now()}`, items: snapshotItems, body }]);
                  setItems([]);
                  setBody("");
                  setLastRemoved(undefined);
                  setReturnOrigin(undefined);
                  setActive(undefined);
                  setNotice(t("已在预览中发送（已发送版本只读）", "Sent in preview (read-only snapshot)"));
                  requestAnimationFrame(() =>
                    readerRef.current?.scrollTo({ top: readerRef.current.scrollHeight, behavior: "instant" }),
                  );
                }}
              >
                <ArrowUp />
              </Button>
            </div>
          </div>
        )}
      </div>

      {popup && popupItem && (
        <div
          ref={popupRef}
          data-popup
          className="fixed z-20 max-w-[94vw] rounded-xl border border-hairline bg-elevated p-1 shadow-popover"
          style={{ width: popupWidth, left: popupLeft, top: popupTop }}
        >
          {editing ? (
            <dialog
              open
              aria-label={t("编辑批注", "Edit comment")}
              className="static m-0 block w-full space-y-2 border-0 bg-transparent p-2 text-inherit"
            >
              <p className="truncate text-xs text-secondary" title={popupItem.text}>
                ❝ {popupItem.text}
              </p>
              <textarea
                ref={editTextareaRef}
                rows={3}
                aria-label={t("批注意见", "Comment")}
                placeholder={t("写下你的意见…", "Add a comment…")}
                value={popupItem.note}
                onChange={e =>
                  setPopup({
                    ...popup,
                    target: { ...popup.target, item: { ...popupItem, note: e.target.value } },
                  })
                }
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (popupItem.note.trim()) saveExcerpt(popupItem, popup.editingId);
                  }
                }}
                className="block w-full resize-none rounded-md border border-hairline bg-subtle p-2 text-sm/5 text-primary placeholder:text-muted focus:border-strong focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <Button size="sm" onClick={() => closePopup(true)}>
                  {t("取消", "Cancel")}
                </Button>
                <Button
                  size="sm"
                  variant="ink"
                  disabled={!popupItem.note.trim()}
                  onClick={() => saveExcerpt(popupItem, popup.editingId)}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  {popup.editingId ? t("保存", "Save") : t("加入草稿", "Add to draft")}
                </Button>
              </div>
            </dialog>
          ) : popup.mode === "menu" ? (
            <div className="space-y-1">
              <div
                role="menu"
                tabIndex={-1}
                aria-label={t("选文操作菜单", "Selection menu")}
                onKeyDown={handleMenuKeyDown}
                className="grid gap-0.5 [&>button]:justify-start"
              >
                <Button
                  role="menuitem"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(popupItem.text);
                      setNotice(t("已复制", "Copied"));
                    } catch {
                      setNotice(t("请使用系统复制", "Use system copy"));
                    }
                    closePopup(false);
                  }}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  {t("复制", "Copy")}
                </Button>
                {!readOnly && (
                  <Button role="menuitem" size="sm" onClick={() => quoteTarget(popup.target)}>
                    <Quote className="size-3.5" aria-hidden="true" />
                    {t("引用", "Quote")}
                  </Button>
                )}
                {!readOnly && popup.target.canComment && (
                  <Button role="menuitem" size="sm" onClick={() => setPopup({ ...popup, mode: "edit" })}>
                    <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                    {t("批注", "Comment")}
                  </Button>
                )}
              </div>
              {!popup.target.canComment && popup.target.blockedReason && (
                <p className="border-t border-hairline px-2 pt-1 pb-0.5 text-[11px] text-muted">
                  {popup.target.blockedReason}
                </p>
              )}
            </div>
          ) : (
            <div
              role="toolbar"
              aria-label={t("选文操作", "Selection actions")}
              className="flex items-center justify-evenly gap-0.5 [&>button]:px-2"
            >
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(popupItem.text);
                    setNotice(t("已复制", "Copied"));
                  } catch {
                    setNotice(t("请使用系统复制", "Use system copy"));
                  }
                  closePopup(false);
                }}
              >
                <Copy className="size-3.5" aria-hidden="true" />
                {t("复制", "Copy")}
              </Button>
              {!readOnly && (
                <Button size="sm" onClick={() => quoteTarget(popup.target)}>
                  <Quote className="size-3.5" aria-hidden="true" />
                  {t("引用", "Quote")}
                </Button>
              )}
              {!readOnly && popup.target.canComment && (
                <Button size="sm" onClick={() => setPopup({ ...popup, mode: "edit" })}>
                  <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                  {t("批注", "Comment")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
