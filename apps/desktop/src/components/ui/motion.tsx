import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domMax,
  m,
  type Transition,
} from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

/** High-damping spring for shared menu highlight transitions without overshoot. */
const MOTION_SPRING: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.8,
};

/** Fast ease-out curve for popups and chip arrivals. */
export const MOTION_FAST: Transition = {
  duration: 0.15,
  ease: [0.2, 0, 0, 1],
};

const HEIGHT_TRANSITION_FALLBACK_MS = 250;

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Smoothly animates container height with ResizeObserver; clips only mid-transition so focus rings are never clipped at rest. */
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
  const frameRef = useRef(0);
  const [prevOpen, setPrevOpen] = useState(open);
  const [heightState, setHeightState] = useState<{
    readonly height: number | null;
    readonly isClipping: boolean;
  }>(() => ({ height: open ? null : 0, isClipping: false }));

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (!open) {
      setHeightState(current =>
        current.height === 0 ? current : { height: 0, isClipping: current.height !== null && current.height > 0 },
      );
    }
  }

  useEffect(() => {
    if (!heightState.isClipping) return;
    const timeoutId = window.setTimeout(() => {
      setHeightState(current => (current.isClipping ? { ...current, isClipping: false } : current));
    }, HEIGHT_TRANSITION_FALLBACK_MS);
    return () => window.clearTimeout(timeoutId);
  }, [heightState.height, heightState.isClipping]);

  useLayoutEffect(() => {
    if (!open) return;
    const element = contentRef.current;
    if (!element) return;

    const updateHeight = () => {
      const nextHeight = Math.ceil(element.scrollHeight || element.getBoundingClientRect().height);
      setHeightState(current => {
        if (current.height === nextHeight) return current;
        return { height: nextHeight, isClipping: current.height !== null };
      });
    };

    const scheduleUpdate = () => {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = window.requestAnimationFrame(updateHeight);
    };

    scheduleUpdate();
    if (typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(frameRef.current);
    }
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frameRef.current);
    };
  }, [open]);

  return (
    <div
      data-slot="animated-height"
      inert={!open || undefined}
      className={cn("motion-height [overflow-clip-margin:2px]", className)}
      style={
        !open
          ? { height: 0, overflow: "clip" }
          : heightState.height === null
            ? undefined
            : {
                height: heightState.height,
                overflow: heightState.isClipping ? "clip" : "visible",
              }
      }
      onTransitionEnd={event => {
        if (event.target !== event.currentTarget || event.propertyName !== "height") return;
        setHeightState(current => (current.isClipping ? { ...current, isClipping: false } : current));
      }}
    >
      <div ref={contentRef}>{children}</div>
    </div>
  );
}

/** Smoothly animates inline width when a compact control changes its label or icon. */
export function AnimatedWidth({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const contentRef = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const nextWidth = Math.ceil(element.getBoundingClientRect().width);
      setWidth(nextWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <span
      data-slot="animated-width"
      className={cn("motion-width inline-block overflow-hidden", className)}
      style={width === null ? undefined : { width }}
    >
      <span ref={contentRef} className="inline-flex w-max items-center whitespace-nowrap">
        {children}
      </span>
    </span>
  );
}

/** Animated floating popup container for inline composer trigger menus. */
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
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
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
      initial={false}
      layoutId={layoutId}
      aria-hidden="true"
      transition={MOTION_SPRING}
      className={cn("motion-menu-highlight pointer-events-none absolute inset-0 rounded-md bg-hover", className)}
    />
  );
}

/** Anchors a CSS animation on animationstart to the document timeline so concurrent shimmers share one beat. */
export function anchorToDocumentClock(
  event: AnimationEvent<HTMLElement>,
  animationName?: string,
): void {
  if (animationName !== undefined && event.animationName !== animationName) return;
  const el = event.target;
  if (!(el instanceof Element) || typeof el.getAnimations !== "function") return;
  const animation = el
    .getAnimations()
    .find(candidate => "animationName" in candidate && candidate.animationName === event.animationName);
  if (animation !== undefined) {
    animation.startTime = 0;
  }
}

/** Suppresses panel/message entry animations for the first two frames after switching threads. */
export function usePanelNavigationSuppression(navigationKey: string): boolean {
  const [paintedKey, setPaintedKey] = useState<string | null>(null);
  const suppressed = paintedKey !== navigationKey;

  useEffect(() => {
    if (!suppressed) return;
    let releaseFrame = 0;
    const paintFrame = window.requestAnimationFrame(() => {
      releaseFrame = window.requestAnimationFrame(() => setPaintedKey(navigationKey));
    });
    return () => {
      window.cancelAnimationFrame(paintFrame);
      window.cancelAnimationFrame(releaseFrame);
    };
  }, [navigationKey, suppressed]);

  return suppressed;
}
