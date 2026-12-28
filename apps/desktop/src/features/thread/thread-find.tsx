import { historyOwner } from "./history-owner";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { ThreadLiveSnapshot, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { threads } from "./api";

export type FindHit = { runId: string; item: string; occurrence: number; query: string; excerpt: string };

function matches(snapshot: ThreadSnapshotWithHistory, live: ThreadLiveSnapshot | null, query: string) {
  const resolve = historyOwner(snapshot.attempts);
  const items = new Map<string, { runId: string; item: string; text: string }>();
  const add = (runId: string, item: string, text: string) => {
    if (runId || !branched) items.set(JSON.stringify([runId, item]), { runId, item, text });
  };
  const echoed = new Set<string>();
  const branched = snapshot.systemMarkers?.some(e => e.marker.markerKind === "branchOrigin");
  for (const h of snapshot.history ?? []) {
    if (h.status !== "available") continue;
    for (const m of h.value.messages) {
      const id = resolve(h.binding, m)?.runId ?? "";
      if (m.role === "user") echoed.add(id);
      add(id, m.role + "_message:" + m.messageId, m.text);
    }
    for (const r of h.value.reasonings ?? []) add(resolve(h.binding, r)?.runId ?? "", "reasoning:" + r.reasoningId, r.text);
    for (const c of h.value.toolCalls) add(resolve(h.binding, c)?.runId ?? "", "tool_call:" + c.toolCallId,
      [c.title ?? c.name, c.target, c.detail?.command, c.detail?.inputSummary, c.detail?.output, c.detail?.diff].filter(Boolean).join("\n"));
  }
  const inputs = new Map(snapshot.inputs?.map(i => [i.id, i]));
  for (const run of snapshot.runs) {
    const input = inputs.get(run.inputId);
    if (!echoed.has(run.id) && input?.sourceKind === "user") add(run.id, "input:" + input.id, input.prompt);
  }
  if (live) {
    for (const m of live.streamingMessages) add(live.runId, "assistant_message:" + m.messageId, m.text);
    for (const r of live.reasonings ?? []) add(live.runId, "reasoning:" + r.reasoningId, r.text);
    for (const c of live.toolCalls) add(live.runId, "tool_call:" + c.toolCallId,
      [c.title ?? c.name, c.target, c.detail?.command, c.detail?.inputSummary, c.detail?.output, c.detail?.diff].filter(Boolean).join("\n"));
  }
  const order = new Map(snapshot.runs.map((run, i) => [run.id, i]));
  const groups: { runId: string; item: string; text: string; start: number; offsets: number[] }[] = [];
  const needle = query.toLowerCase();
  let length = 0;
  for (const { runId, item, text } of [...items.values()].sort((a, b) => (order.get(a.runId) ?? -1) - (order.get(b.runId) ?? -1))) {
    const value = text.toLowerCase();
    const offsets = [];
    for (let at = value.indexOf(needle); at >= 0; at = value.indexOf(needle, at + needle.length)) offsets.push(at);
    if (offsets.length) groups.push({ runId, item, text, start: length, offsets });
    length += offsets.length;
  }
  return { length, at(index: number): FindHit | undefined {
    const group = groups.find(g => index >= g.start && index < g.start + g.offsets.length);
    if (!group) return undefined;
    const occurrence = index - group.start, at = group.offsets[occurrence]!;
    return { runId: group.runId, item: group.item, query, occurrence, excerpt: group.text.slice(Math.max(0, at - 24), at + needle.length + 40) };
  } };
}

type FindProps = {
  threadId: string; live: ThreadLiveSnapshot | null; tail: ThreadSnapshotWithHistory | undefined; view: RefObject<HTMLDivElement | null>;
  onHit: (hit: FindHit | undefined) => void;
  onLand: () => void;
};

export function ThreadFind(props: FindProps) {
  const { view, onHit, onLand } = props;
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const landing = useRef<AbstractRange | undefined>(undefined);
  function close() {
    landing.current = CSS.highlights.get("thread-find")?.values().next().value;
    setOpen(false);
    onHit(undefined);
    back.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((!e.ctrlKey && !e.metaKey) || e.altKey || e.key.toLowerCase() !== "f" || !view.current || view.current.closest("[inert]") || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!open && e.target instanceof HTMLElement && e.target !== document.body && !view.current.closest("article")?.contains(e.target)) return;
      e.preventDefault();
      if (!open) back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true); input.current?.select();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, view]);
  useLayoutEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useLayoutEffect(() => {
    const range = landing.current;
    landing.current = undefined;
    const el = view.current;
    if (!(range instanceof Range) || !el?.contains(range.startContainer)) return;
    const rect = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (rect.bottom > box.bottom || rect.top < box.top)
      el.scrollBy({ top: rect.top - box.top - el.clientHeight / 3, behavior: "instant" });
    onLand();
  }, [open, view, onLand]);
  return open ? <FindBar {...props} input={input} close={close} /> : null;
}

function FindBar({ threadId, live, tail, onHit, input, close }: FindProps & {
  input: RefObject<HTMLInputElement | null>; close: () => void;
}) {
  const { t } = useTranslation("workbench");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const full = useQuery({ queryKey: ["transcript-find", threadId, tail?.history?.map(h => h.status === "available" ? h.value.capturedAt : h.status).join("|")],
    enabled: !!query.trim(), gcTime: 0, retry: false,
    queryFn: ({ signal }) => threads.snapshot(threadId, signal, true, null) });
  const hits = useMemo(() => query.trim() && full.data ? matches(full.data, live, query.trim()) : undefined, [query, full.data, live]);
  const count = hits?.length ?? 0;
  const selected = useMemo(() => hits?.at(Math.min(index, count - 1)), [hits, index, count]);
  useEffect(() => { onHit(selected); }, [selected, onHit]);
  const advance = (delta: number) => setIndex(i => count ? (Math.min(i, count - 1) + delta + count) % count : 0);
  function onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    if (e.key === "Enter" && e.target === input.current) { e.preventDefault(); advance(e.shiftKey ? -1 : 1); }
  }
  return <search aria-label={t("findThread")} className="field-frame @container/find relative z-20 mt-1 mr-1 max-h-[60%] w-[21rem] max-w-[calc(100%-0.5rem)] shrink-0 self-end overflow-y-auto rounded-lg border border-hairline bg-elevated px-1.5 py-1 shadow-popover">
    <div className="flex flex-wrap items-center gap-1">
      <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-1">
        <Search className="size-4 shrink-0 text-secondary @max-[12rem]/find:hidden" aria-hidden="true" />
        <input onKeyDown={onKeyDown} ref={input} aria-label={t("findThread")} placeholder={t("findThread")} value={query}
          className="field-editor h-6 w-36 min-w-0 grow bg-transparent text-ui text-primary" onChange={e => { setQuery(e.target.value); setIndex(0); }} />
        <output className="shrink-0 text-meta tabular-nums text-muted">{full.isFetching ? "…" : count ? (Math.min(index + 1, count) + "/" + count) : "0"}</output>
      </div>
      <div className="ml-auto flex gap-1">
        <Button onKeyDown={onKeyDown} size="iconSm" disabled={!count} aria-label={t("previousMatch")} onClick={() => advance(-1)}><ChevronUp /></Button>
        <Button onKeyDown={onKeyDown} size="iconSm" disabled={!count} aria-label={t("nextMatch")} onClick={() => advance(1)}><ChevronDown /></Button>
        <Button onKeyDown={onKeyDown} size="iconSm" aria-label={t("closePanel")} onClick={close}><X /></Button>
      </div>
    </div>
    {full.isError && <Button onKeyDown={onKeyDown} size="xs" onClick={() => void full.refetch()}>{t("retryHistory")}</Button>}
    {full.data?.history?.some(h => h.status === "unavailable") && <p className="text-meta text-amber">{t("partialFind")}</p>}
    {selected && <p data-i18n-preserve title={selected.excerpt} className="truncate text-meta text-secondary">{selected.excerpt}</p>}
  </search>;
}

export function useFindHighlight(view: RefObject<HTMLDivElement | null>, hit: FindHit | undefined, snapshot: ThreadSnapshotWithHistory | undefined, recordFind: (item: HTMLElement) => void) {
  const { runId, item: itemId, query, occurrence: wanted } = hit ?? {};
  const threadId = snapshot?.thread.id;
  useLayoutEffect(() => {
    const el = view.current;
    if (!el || !query || itemId === undefined || !threadId) return;
    const locate = () => {
      const run = runId ? el.querySelector('[data-run-id="' + CSS.escape(runId) + '"]') : el;
      const item = run?.querySelector<HTMLElement>('[data-find-item="' + CSS.escape(itemId) + '"]');
      if (!item || !item.getClientRects().length) return;
      const walker = document.createTreeWalker(item.querySelector("[data-find-body]") ?? item, NodeFilter.SHOW_TEXT);
      const needle = query.toLowerCase();
      let occurrence = 0;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const value = node.textContent?.toLowerCase() ?? "";
        for (let at = value.indexOf(needle); at >= 0; at = value.indexOf(needle, at + needle.length)) {
          if (occurrence++ !== wanted || at + needle.length > (node.textContent?.length ?? 0)) continue;
          const range = new Range();
          range.setStart(node, at); range.setEnd(node, at + needle.length);
          const rect = range.getBoundingClientRect();
          if (!rect.height) continue;
          CSS.highlights.set("thread-find", new Highlight(range));
          observer.disconnect();
          const output = item.querySelector("pre");
          if (output?.contains(node)) {
            const box = output.getBoundingClientRect();
            output.scrollBy({ top: rect.top - box.top - box.height / 2, left: rect.left - box.left - box.width / 2, behavior: "instant" });
          }
          el.scrollBy({ top: range.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight / 3, behavior: "instant" });
          recordFind(item);
          return;
        }
      }
      observer.disconnect();
      item.scrollIntoView({ block: "center", behavior: "instant" });
      recordFind(item);
    };
    // Measure after the process and its nested panel have committed their open state.
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(locate);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(el, { subtree: true, childList: true, characterData: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      CSS.highlights.delete("thread-find");
    };
  }, [view, threadId, runId, itemId, query, wanted, recordFind]);
}
