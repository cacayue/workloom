import { createContext, useCallback, useContext, useState, type ComponentProps } from "react";

// A command, an accepted run and its provider echo can own different DOM nodes.
// Keep only the entrance timeline, never the message body or a detached node.
type Entrance = {
  consumed: boolean;
  fade?: { start: number; duration: number; easing: string };
};
export const MessageEntries = createContext<Map<string, Entrance> | null>(null);

export function useConversationEntries(id: string | undefined) {
  const create = () => ({ id, entries: new Map<string, Entrance>() });
  const [view, setView] = useState(create);
  if (view.id !== id) {
    const next = create();
    setView(next);
    return next.entries;
  }
  return view.entries;
}

export function useMessageEntry(identity?: string) {
  const entries = useContext(MessageEntries);
  return useCallback((node: HTMLDivElement | null) => {
    if (!node || !entries || !identity) return;
    const previous = entries.get(identity);
    const suppressed = !!node.closest('[data-motion-suppressed="true"]') || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (previous?.consumed) {
      node.style.transition = "none";
      // Continue an interrupted fade from its original clock, without another transition.
      if (suppressed || !previous.fade) return;
      const { start, duration, easing } = previous.fade;
      if (performance.now() < start + duration) {
        const animation = node.animate([{ opacity: 0, translate: "var(--entry-offset, 0 6px)" }, { opacity: 1, translate: "none" }], { duration, easing });
        animation.startTime = start;
      }
      return;
    }
    // Before the first painted frame a replacement can still start the entrance.
    const entry: Entrance = { consumed: suppressed };
    entries.set(identity, entry);
    if (suppressed) return;
    const remember = (event: TransitionEvent) => {
      if (event.target !== node) return;
      // A background window can dispatch transitionrun after the fade has finished.
      entry.consumed = true;
      const fade = node.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === "opacity");
      const timing = fade?.effect?.getTiming();
      // Chrome can dispatch transitionrun before assigning the compositor start time.
      const start = fade?.startTime ?? document.timeline.currentTime;
      if (typeof start === "number" && typeof timing?.duration === "number" && timing.easing) {
        entry.fade = { start, duration: timing.duration, easing: timing.easing };
      }
      node.removeEventListener("transitionrun", remember);
    };
    node.addEventListener("transitionrun", remember);
    return () => node.removeEventListener("transitionrun", remember);
  }, [entries, identity]);
}

export function ReplyEntry({ identity, ...props }: ComponentProps<"div"> & { identity: string }) {
  return <div {...props} ref={useMessageEntry(identity)} />;
}
