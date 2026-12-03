import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  type Transition,
} from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** High-damping spring for tactile layout shifts without bouncy overshoot. */
const MOTION_SPRING: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.8,
};

/** Fast ease-out curve for popups and micro-feedback. */
export const MOTION_FAST: Transition = {
  duration: 0.16,
  ease: [0.2, 0, 0, 1],
};

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Smoothly animates container height for trays (queue, attachments, notices). */
export function AnimatedHeight({
  open = true,
  className,
  children,
}: {
  open?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useEffect(() => {
    const node = contentRef.current;
    if (!node || !open) return;
    const measure = () => setHeight(node.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open]);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={MOTION_SPRING}
          className={cn("overflow-hidden", className)}
        >
          <div ref={contentRef}>{children}</div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

/** Animated floating popup container for composer menus and overlays. */
export function MotionPopup({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <m.div
          initial={{ opacity: 0, y: 4, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.985 }}
          transition={MOTION_FAST}
          className={className}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}

/** Sliding highlight backdrop shared across keyboard-navigable menu rows. */
export function MotionMenuHighlight({
  layoutId,
  className,
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <m.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={MOTION_SPRING}
      className={cn("pointer-events-none absolute inset-0 rounded-md bg-hover", className)}
    />
  );
}

/** Animated pill/chip with subtle enter/exit scaling and layout reflow. */
export function MotionChip({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <m.span
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={MOTION_FAST}
      className={className}
    >
      {children}
    </m.span>
  );
}
