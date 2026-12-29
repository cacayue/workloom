import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { Minus, Plus, RotateCcw } from "lucide-react";

const fit = { scale: 1, x: 0, y: 0 };
function clamp(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, value));
}

function offset(position: number, limit: number) {
  return clamp(position, Math.max(0, limit / 2));
}
function ImageViewport({
  src,
  name,
  expand,
  failed,
}: {
  src: string;
  name: string;
  expand?: () => void;
  failed: () => void;
}) {
  const frame = useRef<HTMLButtonElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [view, setView] = useState(fit);
  const [natural, setNatural] = useState(1);

  function zoom(factor: number, point?: { clientX: number; clientY: number }) {
    const rect = frame.current!.getBoundingClientRect();
    const px = point ? point.clientX - rect.left - rect.width / 2 : 0;
    const py = point ? point.clientY - rect.top - rect.height / 2 : 0;
    const { clientWidth: w, clientHeight: h } = image.current!;
    setView((prev) => {
      const scale = Math.min(32, Math.max(1, prev.scale * factor));
      const ratio = scale / prev.scale;
      return {
        scale,
        x: offset(px - (px - prev.x) * ratio, w * scale - rect.width),
        y: offset(py - (py - prev.y) * ratio, h * scale - rect.height),
      };
    });
  }
  useEffect(() => {
    const node = frame.current!;
    const observer = new ResizeObserver(() => {
      setNatural(
        image.current!.naturalWidth / (image.current!.clientWidth || 1) || 1,
      );
      setView(fit);
    });
    observer.observe(node);
    observer.observe(image.current!);
    function wheel(e: WheelEvent) {
      if (!e.deltaY) return;
      e.preventDefault();
      zoom(
        Math.exp(-clamp(e.deltaY * (e.deltaMode === 0 ? 1 : 16), 240) * 0.002),
        e,
      );
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      node.removeEventListener("wheel", wheel);
    };
  }, []);
  return (
    <span
      className={
        "inline-flex max-w-full flex-col items-center gap-1 align-top " +
        (expand ? "w-full rounded-xl border border-hairline bg-subtle/50 p-3" : "w-full")
      }
    >
      <button
        ref={frame}
        type="button"
        aria-label={expand ? name : "复位图片"}
        title="滚轮缩放，放大后拖动查看"
        className={
          "relative flex justify-center max-w-full overflow-hidden rounded-md touch-none " +
          (expand ? "" : "w-full ") +
          (view.scale > 1
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-zoom-in")
        }
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const last = drag.current;
          if (
            !last ||
            !e.currentTarget.hasPointerCapture(e.pointerId) ||
            view.scale === 1
          )
            return;
          const dx = e.clientX - last.x,
            dy = e.clientY - last.y;
          if (!last.moved && Math.hypot(dx, dy) < 3) return;
          drag.current = { x: e.clientX, y: e.clientY, moved: true };
          const { clientWidth: w, clientHeight: h } = e.currentTarget;
          const { clientWidth: iw, clientHeight: ih } = image.current!;
          setView((v) => ({
            ...v,
            x: offset(v.x + dx, iw * v.scale - w),
            y: offset(v.y + dy, ih * v.scale - h),
          }));
        }}
        onClick={(e) => {
          if (e.detail && drag.current?.moved) return;
          if (expand) expand();
          else setView(fit);
        }}
      >
        <img
          ref={image}
          src={src}
          alt={name}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={failed}
          className={
            "block h-auto w-auto max-w-full origin-center select-none " +
            (expand ? "max-h-[36vh]" : "max-h-[65vh]")
          }
          style={{
            transform:
              "translate(" +
              view.x +
              "px," +
              view.y +
              "px) scale(" +
              view.scale +
              ")",
          }}
        />
      </button>
      {expand && (
        <span className="mt-1 max-w-full truncate text-xs text-secondary">
          {name}
        </span>
      )}
      {(!expand || view.scale > 1) && (
        <span className="inline-flex items-center gap-2 text-xs text-secondary">
          <button
            type="button"
            aria-label="缩小"
            onClick={() => zoom(1 / 1.25)}
          >
            <Minus className="size-4" />
          </button>
          <button
            type="button"
            title="原始尺寸"
            className="tabular-nums"
            onClick={() => zoom(natural / view.scale)}
          >
            {Math.round((100 * view.scale) / natural)}%
          </button>
          <button type="button" aria-label="放大" onClick={() => zoom(1.25)}>
            <Plus className="size-4" />
          </button>
          <button
            type="button"
            aria-label="适应窗口"
            onClick={() => setView(fit)}
          >
            <RotateCcw className="size-4" />
          </button>
        </span>
      )}
    </span>
  );
}
export function ZoomableImage({ src, name }: { src: string; name: string }) {
  const { t } = useTranslation("workbench");
  const [open, show] = useState(false);
  const [broken, fail] = useState(false);
  if (broken)
    return (
      <span>
        {t("attBroken")} · {name}
      </span>
    );
  return (
    <>
      <ImageViewport
        src={src}
        name={name}
        expand={() => show(true)}
        failed={() => fail(true)}
      />
      <Dialog
        open={open}
        onOpenChange={show}
        size="xl"
        title={name}
        closeLabel={t("close", { ns: "settings" })}
      >
        <div className="flex justify-center">
          {open && (
            <ImageViewport src={src} name={name} failed={() => fail(true)} />
          )}
        </div>
      </Dialog>
    </>
  );
}
