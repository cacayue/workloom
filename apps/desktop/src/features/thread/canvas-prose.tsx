import { layoutWithLines, prepareWithSegments } from "@chenglou/pretext";
import { useLayoutEffect, useRef } from "react";

// The DOM owns wrapping, selection and accessibility. Paint only the growing tail;
// a width or font change must never leave stale pixels covering the native text.
export function CanvasProse({ text, added }: { text: string; added: number }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const motion = useRef({ text: "", remaining: 0 });

  useLayoutEffect(() => {
    const p = paragraph.current;
    const canvas = surface.current;
    if (!p || !canvas) return;
    const state = motion.current;
    // Read geometry after layout, not while React is committing the new text.
    const paint = { dispose: undefined as (() => void) | undefined };
    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      if (paint.dispose) {
        paint.dispose();
        state.remaining = 0;
        resize.disconnect();
        return;
      }
      paint.dispose = animateTail(p, canvas, text, added, state, entry.contentRect);
    });
    resize.observe(p);
    return () => {
      resize.disconnect();
      paint.dispose?.();
    };
  }, [text, added]);

  return <div className="relative">
    <p ref={paragraph}>{text}</p>
    {added > 0 && <canvas ref={surface} hidden aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 w-full" />}
  </div>;
}

function animateTail(p: HTMLParagraphElement, canvas: HTMLCanvasElement, text: string, added: number,
  motion: { text: string; remaining: number }, { width, height }: DOMRectReadOnly) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
  const selected = () => {
    const selection = window.getSelection();
    return selection && !selection.isCollapsed && selection.containsNode(p, true);
  };
  if (!added || reduce.matches || selected() || /[\u0590-\u08ff\u202a-\u202e\u2066-\u2069]/u.test(text)) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const style = getComputedStyle(p);
  const font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
  const size = parseFloat(style.fontSize);
  const lineHeight = parseFloat(style.lineHeight);
  if (!width || !lineHeight || style.direction !== "ltr" || style.textAlign === "center") return;
  const prepared = prepareWithSegments(text, font);
  const { lines, height: planned } = layoutWithLines(prepared, width, lineHeight);
  if (Math.abs(planned - height) > 1) return;

  const backlog = text.startsWith(motion.text) ? motion.remaining : 0;
  const count = Math.min(text.length, added + backlog);
  // Measure the visible suffix, including proportional Latin characters.
  ctx.font = font;
  const previousEnd = Math.max(0, text.length - Math.ceil(count));
  const suffix = ctx.measureText(text.slice(previousEnd)).width;
  const length = lines.reduce((sum, line) => sum + line.width, 0);
  const fade = size * 2;
  const distance = Math.min(length, suffix);
  let offset = 0;
  const rows = lines.map((line, index) => {
    const start = offset;
    offset += line.width;
    return { ...line, index, start };
  }).filter(row => row.start + row.width >= length - distance);
  const first = rows[0]?.index;
  if (first === undefined) return;
  const h = rows.length * lineHeight;
  const scale = window.devicePixelRatio;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(h * scale);
  canvas.style.height = h + "px";
  ctx.scale(scale, scale);
  ctx.font = font;
  const metrics = ctx.measureText("国Ag");
  const baseline = (lineHeight + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
  const color = style.color;
  const started = performance.now();
  const duration = Math.min(300, 130 + 22 * count);
  let frame = 0;
  const restore = () => {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    p.style.removeProperty("mask-image");
    p.removeAttribute("data-canvas-tail");
    motion.remaining = 0;
  };
  const draw = (now: number) => {
    const progress = Math.min(1, Math.max(0, (now - started) / duration));
    const left = (1 - progress) ** 2;
    motion.text = text;
    motion.remaining = count * left;
    const cursor = length + fade - (distance + fade) * left;
    ctx.clearRect(0, 0, width, h);
    for (const row of rows) {
      const x = cursor - row.start;
      const edge = Math.max(length - distance - row.start, x - fade);
      const gradient = ctx.createLinearGradient(edge, 0, Math.max(edge + 0.01, x), 0);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.fillText(row.text, 0, (row.index - first) * lineHeight + baseline);
    }
    if (progress < 1) frame = requestAnimationFrame(draw);
    else restore();
  };
  const onSelection = () => { if (selected()) restore(); };
  document.addEventListener("selectionchange", onSelection);
  reduce.addEventListener("change", restore);
  canvas.hidden = false;
  p.style.maskImage = "linear-gradient(to top, transparent " + h + "px, black " + h + "px)";
  p.dataset.canvasTail = "";
  draw(started);
  return () => {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    p.style.removeProperty("mask-image");
    p.removeAttribute("data-canvas-tail");
    document.removeEventListener("selectionchange", onSelection);
    reduce.removeEventListener("change", restore);
  };
}
