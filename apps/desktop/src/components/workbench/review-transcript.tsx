import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { MessageMarkdown } from "@/features/thread/message-markdown";

export function ReviewText({ text }: { text: string }) {
  return (
    <div className="review-body min-w-0 break-words text-base leading-7">
      <MessageMarkdown text={text} threadId="" files={[]} />
    </div>
  );
}

export function ReviewTranscript({
  children,
  revision,
  history,
}: {
  children: ReactNode;
  revision: string;
  history?: ReactNode;
}) {
  const hasHistory = !!history;
  const previous = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const [reading, setReading] = useState(false);
  const following = useRef(true);
  useLayoutEffect(() => {
    const block = previous.current;
    if (!block) return;
    const observer = new ResizeObserver(() => {
      const el = article.current!;
      if (following.current && !window.getSelection()?.toString())
        el.scrollTop = el.scrollHeight;
    });
    observer.observe(block);
    return () => observer.disconnect();
  }, [hasHistory]);
  useLayoutEffect(() => {
    const el = article.current!;
    if (following.current && !window.getSelection()?.toString())
      el.scrollTop = el.scrollHeight;
  }, [revision]);
  return (
    <>
      <article
        ref={article}
        className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable_both-edges]"
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 24;
          setReading(!following.current);
        }}
      >
        <div className="mx-auto max-w-3xl space-y-5 px-5 py-8 leading-6">
          {history && <div ref={previous}>{history}</div>}
          {children}
        </div>
      </article>
      {reading && (
        <button
          className="mx-auto flex shrink-0 items-center gap-1 rounded-full border border-hairline bg-surface px-3 py-1 text-xs text-secondary shadow-sm hover:text-primary"
          onClick={() => {
            const el = article.current!;
            el.scrollTop = el.scrollHeight;
          }}
        >
          <ArrowDown className="size-3.5" aria-hidden />
          回到最新
        </button>
      )}
    </>
  );
}
