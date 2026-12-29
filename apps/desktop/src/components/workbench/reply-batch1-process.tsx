import { Collapsible } from "@base-ui/react/collapsible";
import { AlertCircle, ChevronDown, ShieldCheck, Users } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { ThreadToolCall } from "@workloom/contracts";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { StatusDot } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { TraceEntry } from "./reply-batch1-fixtures";

type GroupedItem =
  | { kind: "boundary"; entry: TraceEntry }
  | {
      kind: "group";
      key: string;
      name: string;
      items: { stepNumber: number; call: ThreadToolCall }[];
    };

const ACTION_LABELS: Record<string, string> = {
  read: "读取文件",
  bash: "执行命令",
  edit: "编辑文件",
  write: "写入文件",
  search: "检索内容",
};

function groupTraceEntries(entries: readonly TraceEntry[]): GroupedItem[] {
  const result: GroupedItem[] = [];
  for (const entry of entries) {
    if (entry.kind === "boundary") {
      result.push({ kind: "boundary", entry });
      continue;
    }
    const call = entry.call;
    const stepNumber = entry.stepNumber ?? 0;
    if (!call) continue;
    const last = result.at(-1);
    const prev = last?.kind === "group" ? last.items.at(-1)?.call : undefined;
    // Never merge across failure/declined, approval boundary, or member boundary.
    const canMerge =
      last?.kind === "group" &&
      prev &&
      prev.name === call.name &&
      prev.providerTurnId === call.providerTurnId &&
      prev.status === "completed" &&
      (call.status === "completed" || call.status === "running");
    if (canMerge) {
      last.items.push({ stepNumber, call });
    } else {
      result.push({
        kind: "group",
        key: call.toolCallId,
        name: call.name,
        items: [{ stepNumber, call }],
      });
    }
  }
  return result;
}

function CallDetailsRow({ stepNumber, call }: { stepNumber: number; call: ThreadToolCall }) {
  const detail = call.detail;
  const isFailure = call.status === "failed" || call.status === "declined";
  return (
    <details
      className="review-fold"
      data-call={call.toolCallId}
      data-step-number={stepNumber}
    >
      <summary className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-xs hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1">
        <span className="shrink-0 tabular-nums text-muted">第 {stepNumber} 步</span>
        <span className="shrink-0 font-mono text-[11px] text-secondary">{call.name}</span>
        <span className="min-w-0 truncate text-primary" title={call.target ?? call.name}>
          {call.target ?? call.name}
        </span>
        {call.status === "failed" && <span className="ml-auto shrink-0 text-danger">失败</span>}
        {call.status === "declined" && <span className="ml-auto shrink-0 text-muted">已停止</span>}
        {call.status === "running" && <span className="ml-auto shrink-0 text-sage">执行中</span>}
      </summary>
      <div
        className={cn(
          "mt-1 space-y-1.5 rounded-md border px-3 py-2 text-xs",
          isFailure ? "border-danger/30 bg-danger-soft/40" : "border-hairline bg-subtle",
        )}
      >
        {detail?.inputSummary && (
          <p className="text-secondary">
            <span className="text-muted">输入：</span>
            {detail.inputSummary}
          </p>
        )}
        {detail?.command && (
          <code className="block break-all font-mono text-[11px] text-primary">
            $ {detail.command}
          </code>
        )}
        {detail?.output && (
          <pre
            className={cn(
              "max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]",
              isFailure ? "text-danger" : "text-primary",
            )}
          >
            {detail.output}
          </pre>
        )}
        {detail?.diff && (
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-secondary">
            {detail.diff}
          </pre>
        )}
        {detail?.exitCode !== undefined && (
          <p className={cn("tabular-nums", detail.exitCode !== 0 ? "text-danger" : "text-muted")}>
            退出码 {detail.exitCode}
          </p>
        )}
      </div>
    </details>
  );
}

export function ProcessTrace({
  entries,
  durationLabel,
  runStatus,
  approvalState,
  latestActionText,
  expanded,
  onExpandedChange,
  focusStepRequest,
  onFocusStep,
  extraFooter,
}: {
  entries: readonly TraceEntry[];
  durationLabel: string;
  runStatus: "running" | "finalizing" | "succeeded" | "failed" | "stopped";
  approvalState: "none" | "pending" | "approved" | "declined";
  latestActionText: string;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  focusStepRequest: { stepNumber: number; seq: number } | null;
  onFocusStep: (stepNumber: number) => void;
  extraFooter?: ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const grouped = useMemo(() => groupTraceEntries(entries), [entries]);
  const failedSteps = useMemo(
    () =>
      entries
        .filter((e): e is TraceEntry & { call: ThreadToolCall; stepNumber: number } =>
          e.kind === "call" && !!e.call && e.call.status === "failed",
        )
        .map((e) => ({ stepNumber: e.stepNumber, toolCallId: e.call.toolCallId })),
    [entries],
  );
  const callCount = useMemo(() => entries.filter((e) => e.kind === "call").length, [entries]);
  const isActive = runStatus === "running" || runStatus === "finalizing";
  const showSweep = isActive && approvalState !== "pending";

  useEffect(() => {
    if (!focusStepRequest) return;
    const id = requestAnimationFrame(() => {
      const details = listRef.current?.querySelector<HTMLDetailsElement>(
        `details[data-step-number="${focusStepRequest.stepNumber}"]`,
      );
      if (!details) return;
      details.open = true;
      const parentGroup = details.parentElement?.closest("details");
      if (parentGroup) parentGroup.open = true;
      details.scrollIntoView({ block: "nearest" });
      details.querySelector("summary")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [focusStepRequest]);

  return (
    <div className="border-b border-hairline pb-2 text-sm text-secondary">
      <Collapsible.Root open={expanded} onOpenChange={onExpandedChange}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Collapsible.Trigger className="group inline-flex min-h-6 items-center gap-1.5 rounded-sm py-0.5 text-left text-sm hover:text-primary focus-visible:outline-1 focus-visible:outline-offset-2">
            <StatusDot
              tone={
                runStatus === "failed"
                  ? "danger"
                  : approvalState === "pending"
                    ? "amber"
                    : isActive
                      ? "sage"
                      : "muted"
              }
              pulse={showSweep}
            />
            <span className="tabular-nums">{durationLabel}</span>
            {callCount > 0 && <span className="text-xs text-muted tabular-nums">· {callCount} 步</span>}
            <ChevronDown
              aria-hidden
              className="size-3.5 shrink-0 text-muted transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
            />
          </Collapsible.Trigger>

          {failedSteps.length > 0 && (
            <button
              type="button"
              onClick={() => onFocusStep(failedSteps[0]!.stepNumber)}
              className="inline-flex min-h-6 items-center gap-1 rounded-sm px-1.5 text-xs text-danger hover:bg-danger-soft/60 focus-visible:outline-1 focus-visible:outline-offset-1"
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden />
              <span className="tabular-nums">
                {failedSteps.length} 处失败 · 定位第 {failedSteps[0]!.stepNumber} 步
              </span>
            </button>
          )}
        </div>

        {approvalState !== "pending" && (
          <div className="mt-1 flex min-w-0 items-center gap-2 text-xs text-secondary">
            <span title={latestActionText} className={cn("min-w-0 truncate", showSweep && "review-action")}>
              {latestActionText}
            </span>
          </div>
        )}

        <CollapsiblePanel keepMounted>
          <div
            ref={listRef}
            className="mt-2 space-y-1 border-l border-tree-guide pl-2.5 text-xs text-secondary"
            aria-label="调用记录"
          >
            {grouped.map((item) => {
              if (item.kind === "boundary") {
                const isApproval = item.entry.boundaryKind === "approval";
                const Icon = isApproval ? ShieldCheck : Users;
                return (
                  <div
                    key={item.entry.id}
                    role="note"
                    className={cn(
                      "my-1.5 flex items-center gap-1.5 rounded-sm px-2 py-1 text-[11px]",
                      isApproval
                        ? "bg-amber-soft/50 text-amber"
                        : "bg-subtle text-secondary",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span>{item.entry.boundaryLabel}</span>
                  </div>
                );
              }

              const first = item.items[0]!;
              const last = item.items.at(-1)!;
              if (
                first.call.status === "failed" ||
                first.call.status === "declined" ||
                item.items.length === 1
              ) {
                return (
                  <CallDetailsRow
                    key={item.key}
                    stepNumber={first.stepNumber}
                    call={first.call}
                  />
                );
              }
              return (
                <details className="review-fold" key={item.key}>
                  <summary className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 hover:bg-subtle focus-visible:outline-1 focus-visible:outline-offset-1">
                    <span className="w-16 shrink-0 tabular-nums text-muted">
                      {first.stepNumber}–{last.stepNumber} 步
                    </span>
                    <span className="text-primary">
                      {ACTION_LABELS[item.name] ?? item.name}
                    </span>
                    <span className="tabular-nums text-muted">· {item.items.length} 次</span>
                  </summary>
                  <div className="mt-1 space-y-1 border-l border-hairline pl-3">
                    {item.items.map((sub) => (
                      <CallDetailsRow
                        key={sub.call.toolCallId}
                        stepNumber={sub.stepNumber}
                        call={sub.call}
                      />
                    ))}
                  </div>
                </details>
              );
            })}
            {extraFooter}
          </div>
        </CollapsiblePanel>
      </Collapsible.Root>
    </div>
  );
}
