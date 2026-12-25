import { useLayoutEffect, useRef, useState } from "react";

const maxWait = 120;
const settled = (text: string) => ({ text, growing: false, added: 0, lead: 0, spread: 0 });

// Prefer a complete line for structural Markdown. Never synthesize or split a token:
// each paint uses a prefix of the latest authoritative snapshot.
function batchEnd(source: string, shown: number) {
  const line = source.lastIndexOf("\n");
  if (line >= shown) return line + 1;
  if (/^ {0,3}(?:\||#{1,6} |[-*+] |\d+[.)] |~~~|```)/.test(source.slice(line + 1))) return shown;
  return source.length;
}

export function usePacedReply(source: string, live: boolean) {
  const [paint, setPaint] = useState(() => settled(source));
  const painted = paint.text;
  const clock = useRef({ waiting: 0, started: 0, gap: 32, frame: 0, last: 0, interval: 120, next: 0, lastPaint: 0 });
  const visible = live && painted.trim() && source.startsWith(painted) ? painted : source;

  if (visible !== painted || (!live && paint.growing)) setPaint(settled(visible));

  useLayoutEffect(() => {
    const state = clock.current;
    const now = performance.now();
    if (state.started) {
      // Leave room for input and scrolling after an expensive Markdown commit.
      state.gap = Math.min(maxWait, Math.max(32, (now - state.started) * 4));
      state.started = 0;
    }
    if (visible === source) {
      state.waiting = 0;
      return;
    }
    // Smooth packet jitter without tying the reveal speed to the monitor refresh rate.
    if (state.last && now > state.last) {
      state.interval = 0.7 * state.interval + 0.3 * Math.min(240, now - state.last);
    }
    state.last = now;
    state.waiting ||= now;
    const end = batchEnd(source, visible.length);
    const linePending = end === visible.length && source.length - visible.length < 64;
    const due = linePending ? state.waiting + maxWait : state.lastPaint + state.gap;

    const schedule = () => {
      state.frame = requestAnimationFrame(() => {
        state.started = performance.now();
        const flush = state.started - state.waiting >= maxWait || source.length - visible.length >= 64;
        const text = flush || end === visible.length ? source : source.slice(0, end);
        const added = text.length - visible.length;
        // A burst must not start ahead of the previous packet's last glyph.
        // Spend only the remaining latency budget after Markdown line buffering.
        const budget = Math.max(0, 200 - (state.started - state.waiting));
        state.waiting = flush || end === source.length ? 0 : state.started;
        const lead = Math.min(budget, Math.max(0, state.next - state.started));
        const step = Math.min(85, state.interval / added, (budget - lead) / added);
        const spread = step * (added - 1);
        state.next = state.started + lead + spread + step;
        state.lastPaint = state.started;
        setPaint({ text, growing: true, added, lead, spread });
      });
    };
    const timer = due > now ? window.setTimeout(schedule, due - now) : undefined;
    if (timer === undefined) schedule();
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(state.frame);
    };
  }, [source, visible]);
  return paint;
}
