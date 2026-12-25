import { useState } from "react";
import { QueueTray, type QueueTrayItem } from "@/features/thread/queue-tray";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ReviewText, ReviewTranscript } from "./review-transcript";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { requestDockHeight } from "@/features/thread/request-dock-height";
import { RuntimeRequestView } from "@/features/thread/runtime-request-card";
import type { PendingRequest } from "@workloom/contracts";

export function ReviewApproval({
  request,
  onAction,
}: {
  request: PendingRequest;
  onAction: (action: string) => void;
}) {
  const [open, show] = useState(true);
  return (
    <section
      aria-label="待处理审批"
      className={
        "relative z-10 mb-2 overflow-auto rounded-xl border border-hairline bg-surface shadow-popover " +
        requestDockHeight
      }
    >
      <button
        aria-expanded={open}
        onClick={() => show(!open)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium hover:bg-hover"
      >
        <ShieldCheck className="size-4 text-amber" />
        等待审批
        <span className="ml-auto text-xs text-secondary">
          {open ? "收起" : "查看待办"}
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
      {open && (
        <div className="border-t border-hairline [&>div]:border-0 [&>div]:shadow-none">
          <RuntimeRequestView
            source="主对话"
            labelled
            request={request}
            onRespond={async (body) => {
              if (body.kind === "approval")
                onAction(body.decision === "decline" ? "拒绝" : "批准");
            }}
          />
        </div>
      )}
    </section>
  );
}

export function ReviewComposer() {
  return (
    <footer className="mx-auto w-full max-w-3xl p-4">
      <textarea
        aria-label="消息草稿"
        placeholder="继续对话…"
        className="w-full resize-none rounded-xl border border-hairline bg-surface p-4"
      />
    </footer>
  );
}

export function QueueReview() {
  const [items, setItems] = useState<QueueTrayItem[]>([
    { id: "a", sourceKind: "user", prompt: "补一份变更摘要。" },
    { id: "b", sourceKind: "user", prompt: "先别合并，把验收结果发给我。" },
  ]);
  const [editing, edit] = useState<string>();
  const [paused, pause] = useState(false);
  const [events, record] = useState([
    { kind: "user", text: "整理本期计划，补齐索引和审阅说明。" },
    {
      kind: "reply",
      text: "已核对四份文档。索引里缺少验收入口，我正在补充对应链接。",
    },
  ]);
  const last = events.at(-1)!;
  const active = last.kind !== "end";
  function deliver(id: string, steer: boolean) {
    const item = items.find((i) => i.id === id)!;
    record((prev) => [
      ...prev,
      ...(active && !steer
        ? [{ kind: "end", text: "已完成本轮索引更新。" }]
        : []),
      { kind: steer ? "steer" : "user", text: item.prompt },
    ]);
    setItems(items.filter((i) => i.id !== id));
    pause(false);
  }
  return (
    <TooltipProvider>
      <main className="flex h-dvh flex-col bg-surface text-sm text-primary">
        <div className="flex items-center gap-4 border-b border-hairline bg-subtle px-4 py-2 text-xs text-secondary">
          情景回放
          <button
            disabled={!active || !!editing}
            onClick={() =>
              items[0]
                ? deliver(items[0].id, false)
                : record([...events, { kind: "end", text: "本轮已完成" }])
            }
          >
            本轮完成
          </button>
        </div>
        <ReviewTranscript revision={String(events.length)}>
          {events.map((e, i) =>
            e.kind === "reply" ? (
              <ReviewText key={i} text={e.text} />
            ) : e.kind === "end" ? (
              <p key={i} className="text-secondary">
                {e.text}
              </p>
            ) : (
              <div
                key={i}
                className="ml-auto w-fit max-w-full break-words rounded-xl bg-subtle px-4 py-3"
              >
                {e.kind === "steer" && (
                  <div className="text-xs text-secondary">本轮插话</div>
                )}
                {e.text}
              </div>
            ),
          )}
          {active && (
            <div className="flex gap-4 text-xs text-secondary">
              <span className="review-action">
                {last.kind === "reply"
                  ? "正在更新文档"
                  : last.kind === "steer"
                    ? "正在按补充要求继续"
                    : "正在处理下一轮"}
              </span>
              <button
                onClick={() => {
                  pause(items.length > 0);
                  record([...events, { kind: "end", text: "已停止" }]);
                }}
              >
                停止
              </button>
            </div>
          )}
          <div>
            {items.length > 0 && (
              <QueueTray
                items={items}
                queueState={paused ? "paused" : "active"}
                queuePauseReason={paused ? "user_stop" : null}
                canSteer={active && !editing}
                onResumeQueue={() => {
                  if (!editing) deliver(items[0]!.id, false);
                }}
                onPromoteToSteer={(id) => deliver(id, true)}
                onCancel={(id) => {
                  setItems(items.filter((i) => i.id !== id));
                  if (editing === id) edit(undefined);
                }}
                onEdit={edit}
                editingInputId={editing}
                onCancelEdit={() => edit(undefined)}
                onReorder={(id, to) => {
                  const ordered = items.filter((i) => i.id !== id);
                  ordered.splice(
                    to,
                    0,
                    items.find((i) => i.id === id)!,
                  );
                  setItems(ordered);
                }}
              />
            )}
            {editing && (
              <form
                key={editing}
                className="flex gap-3 py-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const prompt = String(
                    new FormData(e.currentTarget).get("text"),
                  ).trim();
                  if (prompt) {
                    setItems(
                      items.map((i) =>
                        i.id === editing ? { ...i, prompt } : i,
                      ),
                    );
                    edit(undefined);
                  }
                }}
              >
                <input
                  name="text"
                  aria-label="待发内容"
                  className="min-w-0 flex-1 bg-subtle p-2"
                  defaultValue={items.find((i) => i.id === editing)?.prompt}
                />
                <button>保存</button>
              </form>
            )}
          </div>
        </ReviewTranscript>
        <ReviewComposer />
      </main>
    </TooltipProvider>
  );
}
