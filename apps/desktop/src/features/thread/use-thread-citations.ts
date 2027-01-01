import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  resolveCitationAnchor,
  type CitationFragment,
  type CitationSource,
  type ThreadSegment,
} from "@workloom/contracts";
import { threads } from "./api";
import {
  applyCitationHighlights,
  citationSourceKey,
  clearCitationHighlights,
  findCitationDomRange,
  type CitationBodyEntry,
} from "./citation-anchor";
import { ensureCitationHighlightStyles } from "./citation-highlight";
import type { CitationFeedback, CitationRuntimeContextValue } from "./citation-context";

type ActiveHighlight = {
  readonly fragment: CitationFragment;
  readonly start: number;
  readonly end: number;
  readonly body: string;
  readonly source: CitationSource;
};

type ReturnOrigin = {
  readonly promptScrollTop?: number | undefined;
  readonly anchorRunId: string;
  readonly anchorInputId?: string | undefined;
  readonly anchorOffsetTop: number;
  readonly wasTail: boolean;
  readonly triggerId?: string | undefined;
};

type PendingLocate =
  | {
      readonly phase: "segment";
      readonly fragment: CitationFragment;
      readonly trigger: HTMLButtonElement | null;
      readonly triggerId?: string | undefined;
      readonly origin?: ReturnOrigin | undefined;
      readonly seq: number;
    }
  | {
      readonly phase: "page";
      readonly fragment: CitationFragment;
      readonly trigger: HTMLButtonElement | null;
      readonly triggerId?: string | undefined;
      readonly origin?: ReturnOrigin | undefined;
      readonly seq: number;
      readonly targetRunId: string;
      readonly targetKey: string;
      readonly source: CitationSource;
      readonly body: string;
      readonly start: number;
      readonly end: number;
    };

export type CitationNavigationCommand =
  | {
      readonly kind: "jump";
      readonly inputId: string;
      readonly runId: string;
      readonly messageId?: string | undefined;
      readonly seq: number;
    }
  | {
      readonly kind: "return";
      readonly anchorRunId: string;
      readonly anchorInputId?: string | undefined;
      readonly anchorOffsetTop: number;
      readonly wasTail: boolean;
      readonly triggerId?: string | undefined;
      readonly seq: number;
    }
  | {
      readonly kind: "cancel";
      readonly seq?: number | undefined;
    };

export type CitationNavigationResult =
  | {
      readonly seq: number;
      readonly kind: "jump";
      readonly runId: string;
      readonly status: "page_ready" | "error" | "unavailable";
    }
  | {
      readonly seq: number;
      readonly kind: "return";
      readonly runId: string;
      readonly status: "restored" | "error" | "unavailable";
    };

function restorePromptScroll(origin: ReturnOrigin | null) {
  if (!origin?.triggerId || origin.promptScrollTop === undefined) return;
  const prompt = document.getElementById(origin.triggerId)?.closest<HTMLElement>("[data-prompt-viewport]");
  if (prompt) prompt.scrollTop = origin.promptScrollTop;
}

function captureViewportAnchor(view: HTMLElement | null, trigger: HTMLButtonElement | null): ReturnOrigin | undefined {
  if (!view) return undefined;
  const viewRect = view.getBoundingClientRect();
  const wasTail = view.dataset.readingTail === "true";
  const triggerRow = trigger && view.contains(trigger) ? trigger.closest<HTMLElement>("[data-run-id]") : null;
  if (triggerRow?.dataset.runId) {
    const rect = triggerRow.getBoundingClientRect();
    if (rect.bottom > viewRect.top + 1 && rect.top < viewRect.bottom - 1) {
      return {
        anchorRunId: triggerRow.dataset.runId,
        promptScrollTop: trigger?.closest<HTMLElement>("[data-prompt-viewport]")?.scrollTop,
        ...(triggerRow.dataset.inputId ? { anchorInputId: triggerRow.dataset.inputId } : {}),
        anchorOffsetTop: rect.top - viewRect.top,
        wasTail,
      };
    }
  }
  const rows = view.querySelectorAll<HTMLElement>("[data-run-id]");
  for (const el of rows) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom > viewRect.top + 1 && el.dataset.runId) {
      return {
        anchorRunId: el.dataset.runId,
        ...(el.dataset.inputId ? { anchorInputId: el.dataset.inputId } : {}),
        anchorOffsetTop: rect.top - viewRect.top,
        wasTail,
      };
    }
  }
  return undefined;
}

function extractSegmentTarget(
  segment: ThreadSegment,
  source: CitationSource,
): { current: CitationSource | undefined; body: string; runId: string } | null {
  if (!("view" in segment) || segment.view !== "input") return null;
  const runId = segment.run?.id;
  if (!runId) return null;
  if (source.kind === "user") {
    const input = segment.inputs.find(item => item.inputId === source.inputId);
    return input ? { current: input.citationSource, body: input.prompt, runId } : null;
  }
  for (const turn of segment.turns) {
    const msg = turn.messages.find(item => item.messageId === source.messageId);
    if (msg) return { current: msg.citationSource, body: msg.text, runId };
  }
  return null;
}

export function useThreadCitations({
  threadId,
  citationSupported,
  readOnly,
  draftCitations,
  sentCitations = [],
  onJumpToSource,
}: {
  threadId: string | undefined;
  citationSupported: boolean;
  readOnly: boolean;
  draftCitations: readonly CitationFragment[];
  sentCitations?: readonly CitationFragment[] | undefined;
  onJumpToSource?: ((cmd: CitationNavigationCommand) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const registryRef = useRef(new Map<string, CitationBodyEntry>());
  const [registryVersion, setRegistryVersion] = useState(0);
  const [active, setActive] = useState<ActiveHighlight | null>(null);
  const [feedbackById, setFeedbackById] = useState<Record<string, CitationFeedback>>({});
  const [returnOrigin, setReturnOrigin] = useState<ReturnOrigin | null>(null);
  const [notice, setNotice] = useState("");
  const pendingRef = useRef<PendingLocate | null>(null);
  const pendingReturnSeqRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const onJumpRef = useRef(onJumpToSource);
  const locateRef = useRef<(fragment: CitationFragment, trigger: HTMLButtonElement | null) => void>(() => {});
  useLayoutEffect(() => { onJumpRef.current = onJumpToSource; }, [onJumpToSource]);

  // Reset all ephemeral citation state when switching threads.
  const [ownerThread, setOwnerThread] = useState(threadId);
  if (ownerThread !== threadId) {
    setOwnerThread(threadId);
    setActive(null);
    setFeedbackById({});
    setReturnOrigin(null);
    setNotice("");
  }
  const prevThreadRef = useRef(threadId);
  useEffect(() => {
    if (prevThreadRef.current === threadId) return;
    prevThreadRef.current = threadId;
    abortRef.current?.abort();
    abortRef.current = null;
    pendingRef.current = null;
    pendingReturnSeqRef.current = null;
    onJumpRef.current?.({ kind: "cancel" });
    registryRef.current.clear();
    clearCitationHighlights();
  }, [threadId]);

  useEffect(() => {
    ensureCitationHighlightStyles();
    return () => {
      abortRef.current?.abort();
      clearCitationHighlights();
    };
  }, []);

  const registerBody = useCallback((key: string, entry: CitationBodyEntry) => {
    const prev = registryRef.current.get(key);
    registryRef.current.set(key, entry);
    if (!prev || prev.body !== entry.body || prev.streaming !== entry.streaming) {
      setRegistryVersion(v => v + 1);
    }
  }, []);

  const unregisterBody = useCallback((key: string) => {
    if (registryRef.current.delete(key)) {
      setRegistryVersion(v => v + 1);
    }
  }, []);

  const lookupBody = useCallback((key: string) => registryRef.current.get(key), []);

  const setFeedback = useCallback((id: string, value: CitationFeedback | null) => {
    setFeedbackById(prev => {
      if (!value) {
        if (!(id in prev)) return prev;
        const { [id]: _dropped, ...rest } = prev;
        return rest;
      }
      return { ...prev, [id]: value };
    });
  }, []);

  const findLocalEntry = useCallback((source: CitationSource): CitationBodyEntry | undefined => {
    for (const entry of registryRef.current.values()) {
      if (!entry.source) continue;
      if (source.kind === "user" && entry.source.kind === "user") {
        if (entry.source.threadId === source.threadId && entry.source.inputId === source.inputId) return entry;
      } else if (source.kind === "assistant" && entry.source.kind === "assistant") {
        if (
          entry.source.threadId === source.threadId &&
          entry.source.inputId === source.inputId &&
          entry.source.messageId === source.messageId
        ) return entry;
      }
    }
    return undefined;
  }, []);

  const scrollToDomRange = useCallback((key: string, body: string, start: number, end: number) => {
    const view = viewportRef.current;
    if (!view) return false;
    const bodyEl = view.querySelector<HTMLElement>(`[data-citation-body="${CSS.escape(key)}"]`);
    if (!bodyEl) return false;
    const range = findCitationDomRange(bodyEl, body, start, end);
    if (range) {
      const rect = range.getBoundingClientRect();
      const viewRect = view.getBoundingClientRect();
      if (rect.width || rect.height) {
        view.scrollBy({ top: rect.top - viewRect.top - viewRect.height / 2 + rect.height / 2, behavior: "instant" });
        return true;
      }
    }
    bodyEl.scrollIntoView({ block: "center", behavior: "instant" });
    return true;
  }, []);

  const hasMountedBody = useCallback((key: string) => {
    const view = viewportRef.current;
    return Boolean(view && registryRef.current.has(key) && view.querySelector(`[data-citation-body="${CSS.escape(key)}"]`));
  }, []);

  const finishResolved = useCallback(
    (
      fragment: CitationFragment,
      source: CitationSource,
      body: string,
      start: number,
      end: number,
      origin: ReturnOrigin | undefined,
      triggerId: string | undefined,
    ) => {
      const key = citationSourceKey(source);
      setFeedback(fragment.id, null);
      setNotice("");
      setActive({ fragment, start, end, body, source });
      if (origin) {
        setReturnOrigin(prev => prev ?? { ...origin, ...(triggerId ? { triggerId } : {}) });
      }
      requestAnimationFrame(() => {
        scrollToDomRange(key, body, start, end);
      });
    },
    [scrollToDomRange, setFeedback],
  );

  const applyResolved = useCallback(
    (
      fragment: CitationFragment,
      current: CitationSource | undefined,
      body: string,
      origin: ReturnOrigin | undefined,
      triggerId: string | undefined,
    ) => {
      const result = resolveCitationAnchor(fragment, current, body);
      if (result.kind === "located" && current) {
        finishResolved(fragment, current, body, result.start, result.end, origin, triggerId);
        return true;
      }
      setActive(null);
      if (result.kind === "located") return false;
      const message =
        result.kind === "weak_identity"
          ? t("citationWeakHint")
          : result.kind === "ambiguous"
            ? t("citationAmbiguousHint")
            : result.kind === "unavailable"
              ? t("citationUnavailableHint")
              : t("citationNotFoundHint");
      setFeedback(fragment.id, { status: result.kind, message });
      setNotice(message);
      return false;
    },
    [finishResolved, setFeedback, t],
  );

  const clearSupersededLoading = useCallback((nextId: string) => {
    const prev = pendingRef.current;
    if (prev && prev.fragment.id !== nextId) {
      setFeedback(prev.fragment.id, null);
    }
  }, [setFeedback]);

  const locateCitation = useCallback(
    (fragment: CitationFragment, trigger: HTMLButtonElement | null) => {
      if (!threadId || fragment.source.threadId !== threadId) {
        const message = t("citationUnavailableHint");
        setFeedback(fragment.id, { status: "unavailable", message });
        setNotice(message);
        return;
      }
      if (fragment.source.kind === "assistant" && fragment.source.identity === "weak") {
        const message = t("citationWeakHint");
        setFeedback(fragment.id, { status: "weak_identity", message });
        setNotice(message);
        return;
      }

      // Cancel any previous in-flight segment read or cross-page navigation.
      abortRef.current?.abort();
      abortRef.current = null;
      pendingReturnSeqRef.current = null;
      clearSupersededLoading(fragment.id);
      pendingRef.current = null;

      const triggerId = trigger?.id || undefined;
      const origin = captureViewportAnchor(viewportRef.current, trigger);
      const local = findLocalEntry(fragment.source);
      if (local && local.source) {
        onJumpRef.current?.({ kind: "cancel" });
        applyResolved(fragment, local.source, local.body, origin, triggerId);
        return;
      }

      // Source is off the current history page: fetch authoritative segment FIRST so we have segment.run.id.
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++seqRef.current;
      pendingRef.current = { phase: "segment", fragment, trigger, triggerId, origin, seq };
      setFeedback(fragment.id, { status: "loading", message: t("citationLoadingSource") });
      setNotice(t("citationLoadingSource"));

      void threads
        .readInputSegment(threadId, fragment.source.inputId, controller.signal, citationSupported)
        .then(segment => {
          if (controller.signal.aborted || pendingRef.current?.seq !== seq) return;
          const extracted = extractSegmentTarget(segment, fragment.source);
          if (!extracted) {
            pendingRef.current = null;
            const message = t("citationUnavailableHint");
            setFeedback(fragment.id, { status: "unavailable", message });
            setNotice(message);
            return;
          }
          const result = resolveCitationAnchor(fragment, extracted.current, extracted.body);
          if (result.kind !== "located" || !extracted.current) {
            pendingRef.current = null;
            const status = result.kind === "located" ? "unavailable" : result.kind;
            const message =
              status === "weak_identity"
                ? t("citationWeakHint")
                : status === "ambiguous"
                  ? t("citationAmbiguousHint")
                  : status === "unavailable"
                    ? t("citationUnavailableHint")
                    : t("citationNotFoundHint");
            setFeedback(fragment.id, { status, message });
            setNotice(message);
            return;
          }

          const targetKey = citationSourceKey(extracted.current);
          if (hasMountedBody(targetKey)) {
            pendingRef.current = null;
            onJumpRef.current?.({ kind: "cancel", seq });
            finishResolved(fragment, extracted.current, extracted.body, result.start, result.end, origin, triggerId);
            return;
          }

          // Keep loading state visible until TranscriptReader loads the page and mounts the target body.
          pendingRef.current = {
            phase: "page",
            fragment,
            trigger,
            triggerId,
            origin,
            seq,
            targetRunId: extracted.runId,
            targetKey,
            source: extracted.current,
            body: extracted.body,
            start: result.start,
            end: result.end,
          };
          if (onJumpRef.current) {
            onJumpRef.current({
              kind: "jump",
              inputId: fragment.source.inputId,
              runId: extracted.runId,
              ...(fragment.source.kind === "assistant" && { messageId: fragment.source.messageId }),
              seq,
            });
          } else {
            pendingRef.current = null;
            const message = t("citationUnavailableHint");
            setFeedback(fragment.id, { status: "unavailable", message });
            setNotice(message);
          }
        })
        .catch(() => {
          if (controller.signal.aborted || pendingRef.current?.seq !== seq) return;
          pendingRef.current = null;
          const message = t("citationLoadFailed");
          setFeedback(fragment.id, {
            status: "error",
            message,
            onRetry: () => locateRef.current(fragment, trigger),
          });
          setNotice(message);
        });
    },
    [applyResolved, citationSupported, clearSupersededLoading, findLocalEntry, finishResolved, hasMountedBody, setFeedback, t, threadId],
  );
  useLayoutEffect(() => { locateRef.current = locateCitation; }, [locateCitation]);

  const handleNavigationResult = useCallback(
    (res: CitationNavigationResult) => {
      if (res.kind === "jump") {
        const pending = pendingRef.current;
        if (!pending || pending.phase !== "page" || pending.seq !== res.seq) return;
        pendingRef.current = null;
        if (res.status === "error") {
          const message = t("citationLoadFailed");
          setFeedback(pending.fragment.id, {
            status: "error",
            message,
            onRetry: () => locateRef.current(pending.fragment, pending.trigger),
          });
          setNotice(message);
          return;
        }
        if (res.status === "unavailable" || !hasMountedBody(pending.targetKey)) {
          const message = t("citationUnavailableHint");
          setFeedback(pending.fragment.id, { status: "unavailable", message });
          setNotice(message);
          return;
        }
        finishResolved(
          pending.fragment,
          pending.source,
          pending.body,
          pending.start,
          pending.end,
          pending.origin,
          pending.triggerId,
        );
        return;
      }

      if (pendingReturnSeqRef.current !== res.seq) return;
      pendingReturnSeqRef.current = null;
      if (res.status === "restored") {
        restorePromptScroll(returnOrigin);
        setReturnOrigin(null);
        setActive(null);
        setNotice("");
        return;
      }
      if (res.status === "error") {
        setNotice(t("citationLoadFailed"));
        return;
      }
      setReturnOrigin(null);
      setActive(null);
      setNotice(t("citationUnavailableHint"));
    },
    [finishResolved, hasMountedBody, returnOrigin, setFeedback, t],
  );

  // Paint Palette B CSS Custom Highlights for sent + draft citations & active located citation.
  useEffect(() => {
    const view = viewportRef.current;
    if (!view || !citationSupported) {
      clearCitationHighlights();
      return;
    }
    ensureCitationHighlightStyles();
    const allCitations = [...sentCitations, ...draftCitations];
    const marks: { range: Range; annotated: boolean; active: boolean }[] = [];
    for (const fragment of allCitations) {
      if (fragment.source.threadId !== threadId) continue;
      if (fragment.source.kind === "assistant" && fragment.source.identity === "weak") continue;
      const entry = findLocalEntry(fragment.source);
      if (!entry?.source) continue;
      const located = resolveCitationAnchor(fragment, entry.source, entry.body);
      if (located.kind !== "located") continue;
      const key = citationSourceKey(entry.source);
      const bodyEl = view.querySelector<HTMLElement>(`[data-citation-body="${CSS.escape(key)}"]`);
      if (!bodyEl) continue;
      const range = findCitationDomRange(bodyEl, entry.body, located.start, located.end);
      if (!range) continue;
      marks.push({
        range,
        annotated: Boolean(fragment.note?.trim()),
        active: active?.fragment.id === fragment.id,
      });
    }
    if (active && !allCitations.some(f => f.id === active.fragment.id)) {
      const key = citationSourceKey(active.source);
      const bodyEl = view.querySelector<HTMLElement>(`[data-citation-body="${CSS.escape(key)}"]`);
      if (bodyEl) {
        const range = findCitationDomRange(bodyEl, active.body, active.start, active.end);
        if (range) {
          marks.push({ range, annotated: Boolean(active.fragment.note?.trim()), active: true });
        }
      }
    }
    applyCitationHighlights(marks);
  }, [active, citationSupported, draftCitations, findLocalEntry, registryVersion, sentCitations, threadId]);

  const returnToOrigin = useCallback(() => {
    const origin = returnOrigin;
    if (!origin) return;
    abortRef.current?.abort();
    abortRef.current = null;
    if (pendingRef.current) {
      setFeedback(pendingRef.current.fragment.id, null);
      pendingRef.current = null;
    }
    const seq = ++seqRef.current;
    pendingReturnSeqRef.current = seq;
    const view = viewportRef.current;
    const onCurrentPage = Boolean(view?.querySelector(`[data-run-id="${CSS.escape(origin.anchorRunId)}"]`));
    if (!onCurrentPage) setNotice(t("citationLoadingSource"));
    if (onJumpRef.current) {
      onJumpRef.current({
        kind: "return",
        anchorRunId: origin.anchorRunId,
        ...(origin.anchorInputId ? { anchorInputId: origin.anchorInputId } : {}),
        anchorOffsetTop: origin.anchorOffsetTop,
        wasTail: origin.wasTail,
        ...(origin.triggerId ? { triggerId: origin.triggerId } : {}),
        seq,
      });
      return;
    }
    pendingReturnSeqRef.current = null;
    setReturnOrigin(null);
    setActive(null);
    if (view) {
      const el = view.querySelector<HTMLElement>(`[data-run-id="${CSS.escape(origin.anchorRunId)}"]`);
      if (el) {
        const viewRect = view.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        view.scrollTop += elRect.top - viewRect.top - origin.anchorOffsetTop;
      }
    }
    restorePromptScroll(origin);
    if (origin.triggerId) {
      const id = origin.triggerId;
      requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
    }
  }, [returnOrigin, setFeedback, t]);

  const runtime = useMemo<CitationRuntimeContextValue>(
    () => ({
      enabled: Boolean(threadId && citationSupported),
      supported: citationSupported,
      readOnly,
      activeCitationId: active?.fragment.id,
      feedbackById,
      locateCitation,
      registerBody,
      unregisterBody,
    }),
    [active?.fragment.id, citationSupported, feedbackById, locateCitation, readOnly, registerBody, threadId, unregisterBody],
  );

  return {
    runtime,
    viewportRef,
    lookupBody,
    active,
    notice,
    setNotice,
    returnOrigin,
    returnToOrigin,
    handleNavigationResult,
    clearActive: useCallback(() => setActive(null), []),
  };
}
