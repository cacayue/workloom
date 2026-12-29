import { useTranslation } from "react-i18next";
import { useEffect, useRef } from "react";
import { useUiStore } from "@/stores/ui-store";
import { setDocumentResizing } from "./resize-state";

export function ResizeHandle() {
  const { t } = useTranslation("workbench");
  const width = useUiStore((s) => s.rightSurfaceWidth);
  const resize = useUiStore((s) => s.setRightSurfaceWidth);
  const origin = useRef(0);

  useEffect(() => () => setDocumentResizing("pointer", false), []);

  const release = (target: HTMLDivElement, pointerId: number) => {
    if (target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
    setDocumentResizing("pointer", false);
  };
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A focusable splitter adjusts width; a native hr is not an interactive control.
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("resize")}
      aria-valuemin={320}
      aria-valuemax={680}
      aria-valuenow={width}
      aria-valuetext={`${width}px`}
      className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none hover:bg-active"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        origin.current = width + e.clientX;
        setDocumentResizing("pointer", true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          resize(origin.current - e.clientX);
        }
      }}
      onPointerUp={(e) => release(e.currentTarget, e.pointerId)}
      onPointerCancel={(e) => release(e.currentTarget, e.pointerId)}
      onLostPointerCapture={() => setDocumentResizing("pointer", false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          resize(width + (e.key === "ArrowLeft" ? 16 : -16));
        }
      }}
    />
  );
}
