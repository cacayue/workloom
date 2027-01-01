import {
  captureCitationAnchor,
  type CitationAnchor,
  type CitationFragment,
  type CitationSource,
} from "@workloom/contracts";
import { CITATION_HIGHLIGHT_NAMES } from "./citation-highlight";

export interface CitationBodyEntry {
  readonly key: string;
  readonly runId: string;
  readonly source: CitationSource | undefined;
  readonly body: string;
  readonly streaming: boolean;
  readonly prompt?: boolean;
}

export type CapturedSelection =
  | {
      readonly kind: "citation";
      readonly source: CitationSource;
      readonly body: string;
      readonly excerpt: string;
      readonly anchor: CitationAnchor;
      readonly plainQuote: string;
      readonly rect: DOMRect;
    }
  | {
      readonly kind: "plain";
      readonly plainQuote: string;
      readonly reason: "streaming" | "cross" | "unmapped" | "unavailable";
      readonly rect: DOMRect;
    };

export function citationSourceKey(source: CitationSource): string {
  return source.kind === "user"
    ? `u:${source.threadId}:${source.inputId}`
    : `a:${source.threadId}:${source.inputId}:${source.messageId}:${source.revision}`;
}

function isNodeIgnoredForCitation(node: Node, root: HTMLElement): boolean {
  let el: Element | null = node instanceof Element ? node : node.parentElement;
  while (el && el !== root) {
    if (el.hasAttribute("data-citation-ignore")) return true;
    el = el.parentElement;
  }
  return false;
}

function collectVisibleText(root: HTMLElement, range?: Range): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let out = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (isNodeIgnoredForCitation(node, root)) continue;
    const text = node.nodeValue ?? "";
    if (!text) continue;
    if (!range) {
      out += text;
      continue;
    }
    if (!range.intersectsNode(node)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : text.length;
    if (end > start) out += text.slice(start, end);
  }
  return out;
}

function findAllOccurrences(haystack: string, needle: string, from = 0, to = haystack.length): number[] {
  if (!needle) return [];
  const hits: number[] = [];
  let cursor = Math.max(0, from);
  const limit = Math.min(haystack.length, to);
  while (cursor <= limit - needle.length) {
    const idx = haystack.indexOf(needle, cursor);
    if (idx < 0 || idx + needle.length > limit) break;
    hits.push(idx);
    cursor = idx + 1;
  }
  return hits;
}

function findMdScopeElement(node: Node, root: HTMLElement): HTMLElement | null {
  let el: Element | null = node instanceof Element ? node : node.parentElement;
  while (el && el !== root) {
    if (el instanceof HTMLElement && el.hasAttribute("data-md-start") && el.hasAttribute("data-md-end")) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

function rangeTextBeforeInScope(scope: HTMLElement, range: Range): string {
  const prefix = document.createRange();
  prefix.selectNodeContents(scope);
  prefix.setEnd(range.startContainer, range.startOffset);
  return collectVisibleText(scope, prefix);
}

function mapSelectionInSource(
  bodyEl: HTMLElement,
  range: Range,
  body: string,
): { start: number; end: number } | null {
  const selectedText = collectVisibleText(bodyEl, range);
  if (!selectedText.trim()) return null;

  // Fast path: exact visible text equals raw body (ordinary user prompts).
  const fullVisible = collectVisibleText(bodyEl);
  if (fullVisible === body) {
    const before = rangeTextBeforeInScope(bodyEl, range);
    const start = before.length;
    const end = start + selectedText.length;
    if (body.slice(start, end) === selectedText) return { start, end };
  }

  // Scoped path: use remark's exact UTF-16 [data-md-start, data-md-end] when available.
  const startScope = findMdScopeElement(range.startContainer, bodyEl);
  const endScope = findMdScopeElement(range.endContainer, bodyEl);
  if (startScope && startScope === endScope) {
    const mdStart = Number(startScope.dataset.mdStart);
    const mdEnd = Number(startScope.dataset.mdEnd);
    if (Number.isInteger(mdStart) && Number.isInteger(mdEnd) && mdStart >= 0 && mdEnd <= body.length && mdEnd > mdStart) {
      const hits = findAllOccurrences(body, selectedText, mdStart, mdEnd);
      if (hits.length === 1) {
        return { start: hits[0]!, end: hits[0]! + selectedText.length };
      }
      if (hits.length > 1) {
        // Count how many times selectedText appeared BEFORE this range inside the exact same block.
        const beforeText = rangeTextBeforeInScope(startScope, range);
        const visibleHitsBefore = findAllOccurrences(beforeText, selectedText).length;
        // Also check direct rendered match inside scope text to reject ambiguous Markdown transforms.
        const scopeText = collectVisibleText(startScope);
        const totalVisibleHits = findAllOccurrences(scopeText, selectedText).length;
        if (totalVisibleHits === hits.length && visibleHitsBefore < hits.length) {
          const pos = hits[visibleHitsBefore]!;
          return { start: pos, end: pos + selectedText.length };
        }
        return null;
      }
    }
  }

  // Cross-block within the same message: try matching trimmed selected text only if unique.
  const trimmed = selectedText.trim();
  const bodyHits = findAllOccurrences(body, trimmed);
  if (bodyHits.length === 1) {
    return { start: bodyHits[0]!, end: bodyHits[0]! + trimmed.length };
  }
  return null;
}

export function captureSelectionCitation(
  selection: Selection,
  readerEl: HTMLElement,
  lookup: (key: string) => CitationBodyEntry | undefined,
): CapturedSelection | null {
  if (!selection.rangeCount || selection.isCollapsed) return null;
  const rawRange = selection.getRangeAt(0).cloneRange();
  if (!readerEl.contains(rawRange.startContainer) || !readerEl.contains(rawRange.endContainer)) {
    return null;
  }

  const startEl = rawRange.startContainer instanceof Element ? rawRange.startContainer : rawRange.startContainer.parentElement;
  const endEl = rawRange.endContainer instanceof Element ? rawRange.endContainer : rawRange.endContainer.parentElement;
  if (startEl?.closest("[data-citation-ignore]") && endEl?.closest("[data-citation-ignore]")) return null;

  // Triple-click can include offset 0 of the next sibling paragraph.
  const startBlock = startEl?.closest<HTMLElement>("p, li, h2, h3, h4, h5, h6, blockquote");
  if (startBlock && !startBlock.contains(rawRange.endContainer) && rawRange.endOffset === 0) {
    const next = startBlock.nextElementSibling;
    if (next?.contains(rawRange.endContainer)) {
      rawRange.setEnd(startBlock, startBlock.childNodes.length);
    }
  }

  const rect = rawRange.getBoundingClientRect();
  if (!rect.width && !rect.height) return null;

  const startBody = startEl?.closest<HTMLElement>("[data-citation-body]");
  const finalEndEl = rawRange.endContainer instanceof Element ? rawRange.endContainer : rawRange.endContainer.parentElement;
  const endBody = finalEndEl?.closest<HTMLElement>("[data-citation-body]");

  if (!startBody || startBody !== endBody) {
    // Unregistered messages are still copyable. Never include the chrome between bodies.
    const parts: string[] = [];
    for (const body of readerEl.querySelectorAll<HTMLElement>("[data-citation-body]")) {
      if (!rawRange.intersectsNode(body)) continue;
      const text = collectVisibleText(body, rawRange).trim();
      if (text) parts.push(text);
    }
    const fallbackText = parts.join("\n\n");
    if (!fallbackText) return null;
    return { kind: "plain", plainQuote: fallbackText, reason: "cross", rect };
  }

  const key = startBody.dataset.citationBody;
  const entry = key ? lookup(key) : undefined;
  const visibleSelected = collectVisibleText(startBody, rawRange).trim();
  if (!visibleSelected) return null;

  if (!entry || !entry.source) {
    return { kind: "plain", plainQuote: visibleSelected, reason: entry?.streaming ? "streaming" : "unavailable", rect };
  }
  if (entry.streaming) {
    return { kind: "plain", plainQuote: visibleSelected, reason: "streaming", rect };
  }

  const mapped = mapSelectionInSource(startBody, rawRange, entry.body);
  if (!mapped) {
    return { kind: "plain", plainQuote: visibleSelected, reason: "unmapped", rect };
  }

  const anchor = captureCitationAnchor(entry.body, mapped.start, mapped.end);
  if (!anchor) {
    return { kind: "plain", plainQuote: visibleSelected, reason: "unmapped", rect };
  }

  return {
    kind: "citation",
    source: entry.source,
    body: entry.body,
    excerpt: entry.body.slice(mapped.start, mapped.end),
    anchor,
    plainQuote: visibleSelected,
    rect,
  };
}

function buildRangeFromVisibleOffset(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (isNodeIgnoredForCitation(node, root)) continue;
    const len = node.nodeValue?.length ?? 0;
    if (!len) continue;
    if (!startNode && offset + len > start) {
      startNode = node;
      startOff = start - offset;
    }
    if (offset + len >= end) {
      endNode = node;
      endOff = end - offset;
      break;
    }
    offset += len;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOff);
  range.setEnd(endNode, endOff);
  return range;
}

export function findCitationDomRange(
  bodyEl: HTMLElement,
  body: string,
  start: number,
  end: number,
): Range | null {
  const excerpt = body.slice(start, end);
  if (!excerpt) return null;

  // Fast path for plain text bodies.
  const fullVisible = collectVisibleText(bodyEl);
  if (fullVisible === body) {
    return buildRangeFromVisibleOffset(bodyEl, start, end);
  }

  // Exact AST scope match via [data-md-start][data-md-end].
  const scopedEls = Array.from(bodyEl.querySelectorAll<HTMLElement>("[data-md-start][data-md-end]"));
  let bestScope: { el: HTMLElement; mdStart: number; mdEnd: number } | undefined;
  for (const el of scopedEls) {
    const mdStart = Number(el.dataset.mdStart);
    const mdEnd = Number(el.dataset.mdEnd);
    if (!Number.isInteger(mdStart) || !Number.isInteger(mdEnd)) continue;
    if (mdStart <= start && end <= mdEnd) {
      if (!bestScope || mdEnd - mdStart <= bestScope.mdEnd - bestScope.mdStart) {
        bestScope = { el, mdStart, mdEnd };
      }
    }
  }

  if (bestScope) {
    const rawHitsBefore = findAllOccurrences(body, excerpt, bestScope.mdStart, start).length;
    const scopeText = collectVisibleText(bestScope.el);
    const visHits = findAllOccurrences(scopeText, excerpt);
    if (rawHitsBefore < visHits.length) {
      const visStart = visHits[rawHitsBefore]!;
      return buildRangeFromVisibleOffset(bestScope.el, visStart, visStart + excerpt.length);
    }
  }

  // Fallback only if excerpt is unique in visible body.
  const allVisHits = findAllOccurrences(fullVisible, excerpt);
  if (allVisHits.length === 1) {
    return buildRangeFromVisibleOffset(bodyEl, allVisHits[0]!, allVisHits[0]! + excerpt.length);
  }
  return null;
}

export function clearCitationHighlights() {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;
  CSS.highlights.delete(CITATION_HIGHLIGHT_NAMES.markPlain);
  CSS.highlights.delete(CITATION_HIGHLIGHT_NAMES.markNote);
  CSS.highlights.delete(CITATION_HIGHLIGHT_NAMES.active);
}

export function applyCitationHighlights(
  marks: readonly { range: Range; annotated: boolean; active: boolean }[],
) {
  if (typeof CSS === "undefined" || !("highlights" in CSS) || typeof Highlight === "undefined") return;
  const groups = {
    markPlain: [] as Range[],
    markNote: [] as Range[],
    active: [] as Range[],
  };
  for (const item of marks) {
    if (item.active) {
      groups.active.push(item.range);
    } else {
      (item.annotated ? groups.markNote : groups.markPlain).push(item.range);
    }
  }
  const set = (name: string, ranges: Range[], priority: number) => {
    if (ranges.length) {
      const highlight = new Highlight(...ranges);
      highlight.priority = priority;
      CSS.highlights.set(name, highlight);
    } else {
      CSS.highlights.delete(name);
    }
  };
  set(CITATION_HIGHLIGHT_NAMES.markPlain, groups.markPlain, 1);
  set(CITATION_HIGHLIGHT_NAMES.markNote, groups.markNote, 2);
  set(CITATION_HIGHLIGHT_NAMES.active, groups.active, 3);
}

export function createCitationFragment(
  captured: Extract<CapturedSelection, { kind: "citation" }>,
  note?: string,
): CitationFragment {
  const trimmed = note?.trim();
  return {
    kind: "citation",
    id: crypto.randomUUID(),
    source: captured.source,
    excerpt: captured.excerpt,
    anchor: captured.anchor,
    ...(trimmed ? { note: trimmed } : {}),
  };
}
