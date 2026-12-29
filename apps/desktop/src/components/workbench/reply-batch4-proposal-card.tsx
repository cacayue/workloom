import { useState } from "react";
import { FileEdit, History, Lock } from "lucide-react";
import type { RespondRuntimeRequestBody } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Batch2DecisionCard, Batch2DecisionReceiptRow } from "./reply-batch2-decision-card";
import type { DecisionReceiptItem, DecisionRequestItem } from "./reply-batch2-fixtures";
import type { ProposalVersion } from "./reply-batch4-fixtures";

export function Batch4ProposalCard({
  versions,
  viewedRevision,
  onSelectRevision,
  confirmRequest,
  confirmReceipt,
  confirmSubmitting,
  executionState,
  onRequestRevision,
  onRespondConfirm,
}: {
  versions: readonly ProposalVersion[];
  viewedRevision: number;
  onSelectRevision: (revision: number) => void;
  confirmRequest: DecisionRequestItem | null;
  confirmReceipt: DecisionReceiptItem | null;
  confirmSubmitting: boolean;
  executionState: "not_started" | "running" | "done";
  onRequestRevision: (feedback: string) => void;
  onRespondConfirm: (item: DecisionRequestItem, body: RespondRuntimeRequestBody) => Promise<void>;
}) {
  const [editingRevision, setEditingRevision] = useState(false);
  const [feedback, setFeedback] = useState("");
  const latest = versions.at(-1)!;
  const viewed = versions.find((v) => v.block.revision === viewedRevision) ?? latest;
  const isLatest = viewed.block.revision === latest.block.revision;
  const isReadOnly = !isLatest || viewed.block.superseded || confirmReceipt !== null;

  function submitRevision() {
    const trimmed = feedback.trim();
    if (!trimmed) return;
    onRequestRevision(trimmed);
    setFeedback("");
    setEditingRevision(false);
  }

  return (
    <section
      aria-label="方案"
      data-proposal-card={viewed.block.blockId}
      data-proposal-version={viewed.block.revision}
      data-proposal-readonly={isReadOnly ? "true" : "false"}
      className={cn(
        "overflow-hidden rounded-xl border bg-surface",
        isLatest && !confirmReceipt ? "border-blue/40" : "border-hairline",
      )}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/70 px-3.5 py-2">
        <Badge tone={isLatest ? (confirmReceipt ? "sage" : "blue") : "neutral"}>
          {isLatest
            ? confirmReceipt
              ? `v${viewed.block.revision} · 已确认`
              : `v${viewed.block.revision} · 当前`
            : `v${viewed.block.revision} · 只读`}
        </Badge>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">
          {viewed.block.title}
        </span>
      </header>

      {versions.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-canvas/50 px-3.5 py-1.5 text-xs">
          <History aria-hidden className="size-3.5 shrink-0 text-muted" />
          <div role="tablist" aria-label="方案版本" className="flex flex-wrap items-center gap-1">
            {versions.map((entry) => {
              const active = entry.block.revision === viewed.block.revision;
              const entryLatest = entry.block.revision === latest.block.revision;
              return (
                <button
                  key={entry.block.revision}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-proposal-tab={`v${entry.block.revision}`}
                  onClick={() => {
                    setEditingRevision(false);
                    onSelectRevision(entry.block.revision);
                  }}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-1 focus-visible:outline-offset-1",
                    active
                      ? "border-strong bg-surface text-primary"
                      : "border-transparent text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  v{entry.block.revision}
                  {entryLatest ? "" : "（只读）"}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!isLatest && (
        <div className="flex items-center gap-2 border-b border-hairline bg-amber-soft/25 px-3.5 py-1.5 text-xs text-amber">
          <Lock aria-hidden className="size-3.5 shrink-0" />
          <span>
            正在查看旧版 v{viewed.block.revision}，已被 v{latest.block.revision} 替代，不可修改或确认。
          </span>
        </div>
      )}

      <div className="space-y-3 px-3.5 py-3 text-sm leading-6">
        <div>
          <p className="text-[11px] font-medium text-muted">目标</p>
          <p className="text-primary">{viewed.goal}</p>
        </div>

        <div>
          <p className="mb-1 text-[11px] font-medium text-muted">步骤</p>
          <ol className="list-decimal space-y-1 pl-5 text-xs leading-5 text-primary">
            {viewed.steps.map((step, idx) => (
              <li key={`${viewed.block.revision}-s-${idx}`}>{step}</li>
            ))}
          </ol>
        </div>

        {viewed.revisionNote && (
          <div className="rounded-lg border border-blue/25 bg-blue-soft/20 px-3 py-1.5 text-xs text-primary">
            <span className="font-medium text-blue">修订：</span>
            {viewed.revisionNote}
          </div>
        )}

        {viewed.constraints.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {viewed.constraints.map((rule) => (
              <Badge key={rule} tone="neutral">
                {rule}
              </Badge>
            ))}
          </div>
        )}

        {isLatest && !confirmReceipt && (
          <div className="space-y-2 border-t border-hairline pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                确认仅记录同意本版方案，不会自动开始执行。
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => setEditingRevision((v) => !v)}
              >
                <FileEdit aria-hidden className="size-3" />
                <span>{editingRevision ? "收起修改意见" : "请求修改"}</span>
              </Button>
            </div>

            {editingRevision && (
              <div className="space-y-2 rounded-lg border border-hairline bg-subtle/60 p-2.5">
                <label className="block text-xs font-medium text-primary" htmlFor="b4-revision-note">
                  修改意见（生成 v{latest.block.revision + 1}）
                </label>
                <textarea
                  id="b4-revision-note"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  rows={2}
                  placeholder="说明需要调整的内容…"
                  className="w-full resize-none rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-primary placeholder:text-muted focus:border-strong focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="xs" variant="ghost" onClick={() => setEditingRevision(false)}>
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    disabled={!feedback.trim()}
                    onClick={submitRevision}
                  >
                    生成 v{latest.block.revision + 1}
                  </Button>
                </div>
              </div>
            )}

            {confirmRequest && (
              <Batch2DecisionCard
                item={confirmRequest}
                offline={false}
                submitting={confirmSubmitting}
                onRespond={onRespondConfirm}
              />
            )}
          </div>
        )}

        {isLatest && confirmReceipt && (
          <div className="space-y-1.5 border-t border-hairline pt-2.5">
            <Batch2DecisionReceiptRow receipt={confirmReceipt} />
            {executionState === "not_started" && (
              <p className="text-[11px] text-muted">
                已确认 v{viewed.block.revision}，尚未开始执行。
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
