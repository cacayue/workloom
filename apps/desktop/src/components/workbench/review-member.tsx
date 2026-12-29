import { MessageMarkdown } from "@/features/thread/message-markdown";
import { MarkdownLinks } from "@/features/thread/markdown-links";
import { StaticHtmlCodeBlock } from "@/features/thread/rich-code-previews";
import { AudioLines, CheckCircle2, ChevronRight } from "lucide-react";
import { rewriteMarkdownFileUri } from "@/lib/workspace-links";
export interface ReviewMember {
  childThreadId: string;
  title: string;
  agent: string;
  assignment: string;
  activity: string;
  running: boolean;
  elapsed: string;
  body: string;
  report: { path: string; source: string };
}
export function MemberRows({
  members,
  onOpen,
}: {
  members: readonly ReviewMember[];
  onOpen: (member: ReviewMember, button: HTMLButtonElement) => void;
}) {
  return (
    <div className="space-y-1 border-l border-hairline pl-2">
      {members.map((m) => (
        <button
          type="button"
          key={m.childThreadId}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-hover ${m.running ? "bg-subtle" : ""}`}
          onClick={(e) => onOpen(m, e.currentTarget)}
        >
          {m.running ? (
            <AudioLines
              aria-hidden
              className="size-4 shrink-0 text-sage motion-safe:animate-pulse"
            />
          ) : (
            <CheckCircle2
              aria-hidden
              className="size-4 shrink-0 text-secondary"
            />
          )}
          <span className="min-w-0 flex-1 truncate font-medium">
            {m.title}{" "}
            <span className="ml-1 text-xs font-normal text-secondary">
              {m.agent}
            </span>
          </span>
          <span className="hidden min-w-0 flex-1 truncate text-xs text-secondary md:block">
            {m.activity}
          </span>
          <span className="shrink-0 text-xs text-secondary">
            {m.running ? "运行中" : "已完成"} ·{" "}
            <span className="tabular-nums">{m.elapsed}</span>
          </span>
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-secondary"
          />
        </button>
      ))}
    </div>
  );
}
export function ReviewMemberPane({
  member: m,
  active,
  report,
  hasReport,
  onReport,
}: {
  member: ReviewMember;
  active: boolean;
  report: boolean;
  hasReport: boolean;
  onReport: (button: HTMLButtonElement) => void;
}) {
  return (
    <div key={m.childThreadId} className="contents">
      <div
        hidden={!active || report}
        className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden"
      >
        <div className="review-body min-h-0 flex-1 overflow-auto p-4 leading-6">
          <p className="mb-5 ml-auto w-fit max-w-[92%] rounded-xl bg-subtle px-3 py-2">
            {m.assignment}
          </p>
          <div className="mb-2 font-medium">
            {m.title}{" "}
            <span className="ml-1 text-xs font-normal text-secondary">
              {m.agent}
            </span>
          </div>
          <p className="mb-3 text-xs text-secondary">
            <span className={m.running ? "review-action" : ""}>
              {m.activity}
            </span>{" "}
            · {m.elapsed}
          </p>
          <MarkdownLinks.Provider
            value={{
              threadKey: m.childThreadId,
              open: undefined,
              openThread: undefined,
              transform: rewriteMarkdownFileUri,
              render: (url, label) =>
                url === m.report.path ? (
                  <button
                    className="text-left underline"
                    onClick={(e) => {
                      onReport(e.currentTarget);
                    }}
                  >
                    {label}
                  </button>
                ) : (
                  <span>{label}</span>
                ),
            }}
          >
            <MessageMarkdown
              text={m.body}
              threadId={m.childThreadId}
              files={[]}
            />
          </MarkdownLinks.Provider>
        </div>
        <textarea
          aria-label={"追问 " + m.title}
          placeholder={"追问 " + m.title}
          className="m-3 resize-none rounded-xl border border-hairline bg-surface p-3"
        />
      </div>
      {hasReport && (
        <div
          hidden={!active || !report}
          className="min-h-0 flex-1 overflow-auto p-3"
        >
          <StaticHtmlCodeBlock initialPreview source={m.report.source} />
        </div>
      )}
    </div>
  );
}
