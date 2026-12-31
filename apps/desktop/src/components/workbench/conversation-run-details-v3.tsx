import { AlertCircle, Check, LoaderCircle, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CommandReading } from "@/features/thread/command-reading";
import { actionLabel } from "@/features/thread/review-actions";
import { cn } from "@/lib/cn";
import type { ConversationTurnV3Data } from "./conversation-stream-v3";

const STATUS_LABELS: Record<ConversationTurnV3Data["status"], string> = {
  thinking: "思考中",
  running: "运行中",
  completed: "已完成",
  stopped: "已取消",
  failed: "运行失败",
};

/**
 * Full per-turn run details panel rendered inside a Dialog.
 * Displays the selected turn's prompt, timing, plan progress, aligned tool calls,
 * commands, exit codes, outputs/errors, and provides an explicit return button.
 */
export function RunDetailsPanelV3({
  turn,
  onReturn,
}: {
  readonly turn: ConversationTurnV3Data;
  readonly onReturn: () => void;
}) {
  const { t } = useTranslation("workbench");
  const plan = turn.plan ?? [];
  const calls = [
    ...(turn.toolCalls ?? []),
    ...(turn.currentTool &&
    !(turn.toolCalls ?? []).some((item) => item.toolCallId === turn.currentTool?.toolCallId)
      ? [turn.currentTool]
      : []),
  ];
  const completedPlanCount = plan.filter((item) => item.status === "completed").length;

  return (
    <div data-v3-run-details={turn.id} className="space-y-4 text-sm text-secondary">
      <section className="space-y-1.5 border-b border-hairline pb-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span
            className={cn(
              "font-medium",
              turn.status === "failed"
                ? "text-danger"
                : turn.status === "completed"
                  ? "text-sage"
                  : "text-primary",
            )}
          >
            {STATUS_LABELS[turn.status]}
          </span>
          <span className="tabular-nums text-muted">{turn.durationLabel}</span>
          {turn.time && <time className="tabular-nums text-muted">{turn.time}</time>}
        </div>
        {(turn.userPrompt || turn.originalInstruction) && (
          <p className="text-[13.5px] leading-6 text-primary [overflow-wrap:anywhere]">
            {turn.userPrompt ?? turn.originalInstruction}
          </p>
        )}
        {turn.status === "stopped" && (
          <p className="text-xs leading-5 text-muted">
            本轮已取消；未发送当前输入框草稿与待发队列。
          </p>
        )}
        {turn.status === "failed" && turn.errorMessage && (
          <p className="border-l-2 border-danger pl-2.5 text-xs leading-5 text-danger [overflow-wrap:anywhere]">
            {turn.errorMessage}
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-primary">
          执行计划
          {plan.length > 0 && (
            <span className="ml-2 font-normal tabular-nums text-muted">
              {completedPlanCount}/{plan.length}
            </span>
          )}
        </h3>
        {plan.length > 0 ? (
          <ol className="space-y-1 text-[13px]">
            {plan.map((item, index) => (
              <li key={`${index}:${item.step}`} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 w-4 shrink-0 text-center text-xs leading-4",
                    item.status === "completed"
                      ? "text-sage"
                      : item.status === "inProgress"
                        ? "text-blue"
                        : "text-muted",
                  )}
                >
                  {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
                </span>
                <span
                  className={cn(
                    "min-w-0 [overflow-wrap:anywhere]",
                    item.status === "completed" ? "text-secondary" : "text-primary",
                  )}
                >
                  {item.step}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted">本轮未生成执行计划。</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-primary">
          调用步骤与结果
          {calls.length > 0 && (
            <span className="ml-2 font-normal tabular-nums text-muted">共 {calls.length} 步</span>
          )}
        </h3>
        {calls.length > 0 ? (
          <ol className="space-y-2.5">
            {calls.map((call, index) => {
              const label = actionLabel(call, t);
              const detail = call.detail;
              const isCommand = call.actionKind === "command" || detail?.command !== undefined;
              const hasAnyDetail = Boolean(
                detail?.inputSummary ||
                  detail?.command ||
                  detail?.output ||
                  detail?.diff ||
                  detail?.errorSummary ||
                  detail?.exitCode !== undefined ||
                  detail?.additions !== undefined ||
                  detail?.deletions !== undefined,
              );

              return (
                <li
                  key={`${call.attemptId ?? ""}:${call.toolCallId}:${index}`}
                  className="space-y-1.5 rounded-lg bg-subtle px-3 py-2.5 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0">
                      {call.status === "failed" ? (
                        <AlertCircle className="size-3.5 text-danger" aria-label="失败" />
                      ) : call.status === "running" ? (
                        <LoaderCircle
                          className="size-3.5 text-sage motion-safe:animate-spin"
                          aria-label="运行中"
                        />
                      ) : call.status === "declined" ? (
                        <Square className="size-3 text-muted" aria-label="已停止" />
                      ) : (
                        <Check className="size-3.5 text-sage" aria-label="已完成" />
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">第 {index + 1} 步</span>
                    <span
                      data-i18n-preserve
                      className="min-w-0 flex-1 font-medium text-primary [overflow-wrap:anywhere]"
                    >
                      {label}
                    </span>
                  </div>

                  {detail?.inputSummary && (
                    <p className="text-secondary [overflow-wrap:anywhere]">
                      <span className="text-muted">说明：</span>
                      {detail.inputSummary}
                    </p>
                  )}

                  {isCommand && detail ? (
                    <CommandReading detail={detail} status={call.status} />
                  ) : detail ? (
                    <div className="space-y-1">
                      {detail.errorSummary && (
                        <p className="text-danger [overflow-wrap:anywhere]">
                          错误：{detail.errorSummary}
                        </p>
                      )}
                      {detail.output && (
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-canvas/70 p-2 font-mono-code text-[11px] leading-5 text-primary">
                          {detail.output}
                        </pre>
                      )}
                      {(detail.additions !== undefined || detail.deletions !== undefined) && (
                        <p className="font-mono-code tabular-nums">
                          {detail.additions !== undefined && (
                            <span className="text-sage">+{detail.additions}</span>
                          )}
                          {detail.additions !== undefined && detail.deletions !== undefined && " "}
                          {detail.deletions !== undefined && (
                            <span className="text-danger">−{detail.deletions}</span>
                          )}
                        </p>
                      )}
                      {detail.diff && (
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-canvas/70 p-2 font-mono-code text-[11px] leading-5 text-secondary">
                          {detail.diff}
                        </pre>
                      )}
                      {detail.exitCode !== undefined && (
                        <p
                          className={cn(
                            "tabular-nums",
                            detail.exitCode !== 0 ? "text-danger" : "text-muted",
                          )}
                        >
                          退出码：{detail.exitCode}
                        </p>
                      )}
                    </div>
                  ) : null}

                  {call.status === "failed" && !hasAnyDetail && (
                    <p className="text-muted">未提供原始日志，不能据此判断失败原因。</p>
                  )}
                  {call.status !== "failed" && !hasAnyDetail && (
                    <p className="text-muted">本步骤无额外命令或输出记录。</p>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-xs text-muted">本轮无工具调用记录。</p>
        )}
      </section>

      <div className="flex justify-end border-t border-hairline pt-3">
        <Button variant="outline" size="md" onClick={onReturn}>
          返回对话
        </Button>
      </div>
    </div>
  );
}
