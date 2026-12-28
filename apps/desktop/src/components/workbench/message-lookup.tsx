import { useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { ThreadSegment } from "@workloom/contracts";

export type SourceRound = {
  project: string;
  title: string;
  detail: Extract<ThreadSegment, { view: "input" }>;
};

export function SourceText({ source, term }: { source: SourceRound; term: string }) {
  return <article className="space-y-4 text-sm leading-relaxed wrap-anywhere">
    <p className="text-xs text-secondary">{source.project} · {source.title}</p>
    {source.detail.turns.flatMap(turn => turn.messages.map(message => {
      const start = term ? message.text.toLowerCase().indexOf(term.toLowerCase()) : -1;
      return <section key={message.messageId} className="space-y-1">
        <h3 className="text-xs font-medium text-secondary">{message.role === "user" ? "你" : "助手"}</h3>
        <p className="whitespace-pre-wrap">{start < 0 ? message.text : <>
          {message.text.slice(0, start)}<mark className="rounded-sm bg-amber/20 text-primary">{message.text.slice(start, start + term.length)}</mark>{message.text.slice(start + term.length)}
        </>}</p>
      </section>;
    }))}
  </article>;
}

export function MessageLookup({ sources, term, dismiss }: { sources: readonly SourceRound[]; term: string; dismiss: (() => void) | undefined }) {
  const [open, show] = useState(false);
  const [selected, select] = useState<SourceRound>();
  const hits = open ? sources.flatMap(source => {
    const message = source.detail.turns.flatMap(turn => turn.messages).find(item => item.text.toLowerCase().includes(term.toLowerCase()));
    if (!message) return [];
    const offset = message.text.toLowerCase().indexOf(term.toLowerCase());
    return [{ source, snippet: message.text.slice(Math.max(0, offset - 24), offset + term.length + 36) }];
  }) : [];
  const current = hits.find(hit => hit.source === selected);
  return <div className="space-y-2 px-2 py-2 text-xs text-secondary">
    <p>对话信息中没有匹配项。</p>
    <Button size="sm" variant="outline" onClick={() => show(true)}><Search className="size-3.5" />查找消息正文</Button>
    {open && <Dialog size="md" open onOpenChange={value => {
      if (value) return;
      show(false);
      select(undefined);
      dismiss?.();
      // Restore focus after the modal releases the document, before the next keystroke.
      queueMicrotask(() => document.getElementById("message-input")?.focus());
    }}
      title={current ? "原轮消息" : "查找消息正文"} closeLabel="返回原稿" finalFocus={false}
      description={current ? "只读查看，不会切换对话。" : "仅查当前范围内可读取的用户消息和助手回复。"}>
      {current ? <>
        <SourceText source={current.source} term={term} />
        <Button size="sm" variant="outline" onClick={() => select(undefined)}>返回结果</Button>
      </> : <>
        <p className="text-sm wrap-anywhere">“{term}” · {hits.length} 条结果</p>
        {hits.map(({ source, snippet }) => <button type="button" key={source.detail.threadId + ":" + source.detail.first.inputId}
          className="flex w-full items-start gap-3 rounded-md border border-hairline p-3 text-left hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
          onClick={() => select(source)}>
          <BookOpen className="mt-0.5 size-4 shrink-0 text-secondary" />
          <span className="min-w-0 space-y-1 wrap-anywhere">
            <span className="block text-sm font-medium">{source.title}</span>
            <span className="block text-xs text-secondary">{source.project} · {snippet}</span>
          </span>
        </button>)}
      </>}
    </Dialog>}
  </div>;
}
