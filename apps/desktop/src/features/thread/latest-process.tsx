import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProcessProps } from "@/lib/review-slots";

export function LatestProcess({ calls, running, elapsed, reveal, onOpenChange, children }: ProcessProps) {
  const fold = useRef<HTMLDetailsElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    observer.observe(fold.current!.querySelector("summary")!);
    return () => observer.disconnect();
  }, []);
  const latest = calls.at(-1)!;
  const action = [latest.actionKind === "read" ? "读取" : latest.name, latest.target].filter(Boolean).join(" ");
  const failures = calls.filter(call => call.status === "failed" || call.status === "declined");
  useLayoutEffect(() => {
    if (reveal) fold.current!.open = true;
  }, [reveal]);
  const lastFailure = useRef<string | undefined>(undefined);
  function locate() {
    const previous = failures.findIndex(call => call.toolCallId === lastFailure.current);
    const id = failures[(previous + 1) % failures.length]!.toolCallId;
    lastFailure.current = id;
    const root = fold.current!;
    root.open = true;
    const row = Array.from(root.querySelectorAll<HTMLElement>("[data-find-item]"))
      .find(item => item.dataset.findItem === "tool_call:" + id);
    const trigger = row?.querySelector<HTMLButtonElement>("button");
    // Expansion captures the trigger position for subsequent reflows.
    trigger?.scrollIntoView({ block: "center", behavior: "instant" });
    trigger?.focus({ preventScroll: true });
    if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
  }
  return <div className="relative text-xs text-secondary">
    <details ref={fold} onToggle={event => onOpenChange(event.currentTarget.open)}>
      <summary className="flex h-7 cursor-pointer items-center gap-1.5 pr-16">
        <span className="shrink-0">{calls.length} 步 ›</span>
        <span title={action} className={running && visible && latest.status === "running" ? "review-action truncate" : "truncate"}>{action}</span>
        {visible && elapsed}
      </summary>
      <div className="space-y-1 border-l border-hairline pl-3">{children}</div>
    </details>
    {failures.length > 0 && <button className="absolute right-0 top-0 h-7 text-danger"
      onClick={locate}>{failures.length} 项异常</button>}
  </div>;
}
