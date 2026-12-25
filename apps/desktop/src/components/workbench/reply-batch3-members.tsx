import { AudioLines, CheckCircle2, ChevronRight, FileCode2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarkdownLinks } from "@/features/thread/markdown-links";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { StaticHtmlCodeBlock } from "@/features/thread/rich-code-previews";
import { cn } from "@/lib/cn";
import { rewriteMarkdownFileUri } from "@/lib/workspace-links";
import type { Batch3Member } from "./reply-batch3-fixtures";
import { formatElapsedCompact } from "./reply-batch3-tabs";

const EMPTY_FILES: readonly string[] = [];

export function Batch3MemberRows({
  members,
  unreadByMember,
  activeMemberId,
  onOpen,
}: {
  members: readonly Batch3Member[];
  unreadByMember: Readonly<Record<string, number>>;
  activeMemberId: string | null;
  onOpen: (member: Batch3Member, button: HTMLButtonElement) => void;
}) {
  return (
    <section aria-label="协作成员" className="space-y-1">
      <div className="space-y-1 border-l border-hairline pl-2">
        {members.map((m) => {
          const unread = unreadByMember[m.childThreadId] ?? 0;
          const isOpen = activeMemberId === m.childThreadId;
          return (
            <button
              key={m.childThreadId}
              type="button"
              data-member-row={m.childThreadId}
              aria-current={isOpen ? "true" : undefined}
              onClick={(e) => onOpen(m, e.currentTarget)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-hover focus-visible:outline-1 focus-visible:outline-offset-1",
                isOpen
                  ? "border-strong bg-active/70"
                  : m.running
                    ? "border-hairline bg-subtle/80"
                    : "border-transparent bg-subtle/30",
              )}
            >
              {m.running ? (
                <AudioLines
                  aria-hidden
                  className="size-4 shrink-0 text-sage motion-safe:animate-pulse motion-reduce:animate-none"
                />
              ) : (
                <CheckCircle2
                  aria-hidden
                  className="size-4 shrink-0 text-secondary"
                />
              )}

              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-medium text-primary">{m.title}</span>
                  <Badge tone={m.running ? "sage" : "neutral"}>{m.roleBadge}</Badge>
                  {unread > 0 && (
                    <Badge tone="amber" data-unread-badge={m.childThreadId}>
                      新消息 {unread}
                    </Badge>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-xs text-secondary">
                  {m.activity}
                </span>
              </span>

              <span className="shrink-0 text-right text-xs text-secondary tabular-nums">
                <span className={cn("block font-medium", m.running ? "text-sage" : "text-secondary")}>
                  {m.running ? "运行中" : "已完成"}
                </span>
                <span className="text-[11px] text-muted">
                  {formatElapsedCompact(m.elapsedSeconds)}
                </span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Batch3MemberPane({
  member,
  draft,
  onDraftChange,
  onOpenReport,
}: {
  member: Batch3Member;
  draft: string;
  onDraftChange: (value: string) => void;
  onOpenReport: (member: Batch3Member, button: HTMLButtonElement) => void;
}) {
  return (
    <div
      data-member-pane={member.childThreadId}
      className="flex min-h-0 flex-1 flex-col bg-surface"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/60 px-3 py-1.5 text-[11px] text-secondary">
        <Badge tone={member.running ? "sage" : "neutral"}>
          {member.running ? "运行中" : "已完成"} · {formatElapsedCompact(member.elapsedSeconds)}
        </Badge>
        <span className="text-primary">{member.roleBadge}</span>
        <span className="ml-auto text-muted">{member.agent}</span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4 text-sm leading-6">
        <p className="ml-auto w-fit max-w-[92%] rounded-xl bg-subtle px-3 py-2 text-primary">
          {member.assignment}
        </p>

        <div className="space-y-1">
          <MarkdownLinks.Provider
            value={{
              threadKey: member.childThreadId,
              open: undefined,
              openThread: undefined,
              transform: rewriteMarkdownFileUri,
              render: (url, label) =>
                url === member.report.path ? (
                  <button
                    type="button"
                    data-member-report-link={member.childThreadId}
                    onClick={(e) => onOpenReport(member, e.currentTarget)}
                    className="inline-flex items-center gap-1 rounded-sm text-left text-primary underline underline-offset-2 hover:text-sage focus-visible:outline-1 focus-visible:outline-offset-1"
                  >
                    <FileCode2 aria-hidden className="size-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                ) : (
                  <span>{label}</span>
                ),
            }}
          >
            <div className="min-w-0 break-words">
              <MessageMarkdown
                text={member.body}
                threadId={member.childThreadId}
                files={EMPTY_FILES}
              />
            </div>
          </MarkdownLinks.Provider>
        </div>

        {member.messages.length > 0 && (
          <div className="space-y-1.5 border-t border-hairline pt-2.5">
            <p className="text-[11px] text-muted">最新消息</p>
            {member.messages.map((msg, idx) => (
              <p
                key={`${member.childThreadId}-m-${idx}`}
                className="rounded-lg border border-hairline bg-subtle/50 px-3 py-2 text-xs text-primary"
              >
                {msg}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-hairline bg-canvas/60 p-3">
        <textarea
          aria-label={`追问 ${member.title} · ${member.roleBadge}`}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={`追问 ${member.roleBadge}…`}
          rows={2}
          className="w-full resize-none rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted focus:border-strong focus:outline-none"
        />
      </div>
    </div>
  );
}

export function Batch3StaticReportPane({
  sourceLabel,
  path,
  content,
  onBackToSource,
}: {
  sourceLabel: string;
  path: string;
  content: string;
  onBackToSource?: () => void;
}) {
  return (
    <div
      data-report-pane={sourceLabel}
      className="flex min-h-0 flex-1 flex-col bg-surface"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-subtle/70 px-3 py-1.5 text-[11px] text-secondary">
        <ShieldCheck
          aria-hidden
          className="size-3.5 shrink-0 text-sage"
        />
        <span className="min-w-0 flex-1 truncate font-medium text-primary" title={`${sourceLabel} · ${path}`}>
          {sourceLabel} · {path}
        </span>
        {onBackToSource && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={onBackToSource}
          >
            返回来源
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <StaticHtmlCodeBlock initialPreview source={content} />
      </div>
    </div>
  );
}
