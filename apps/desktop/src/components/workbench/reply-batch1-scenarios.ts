import type { LivePlan } from "@workloom/contracts";
import {
  PLAN_COMPLETED_5_OF_5,
  PLAN_PARTIAL_3_OF_5,
  PLAN_RETRY_ATTEMPT2_0_OF_3,
  PLAN_REVISED_1_OF_4,
  PLAN_RUNNING_1_OF_5,
  PLAN_STOPPED_2_OF_5,
  type AttemptRecord,
  type ScenarioId,
} from "./reply-batch1-fixtures";
import type { TaskRunStatus } from "./reply-batch1-task-progress";

export function formatElapsedDuration(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} 分 ${String(s).padStart(2, "0")} 秒` : `${s} 秒`;
}

export function formatElapsedClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const SCENARIO_OPTIONS: readonly { label: string; value: ScenarioId }[] = [
  { label: "执行中 1/5（选区与 11 步）", value: "running" },
  { label: "等待确认 1/5", value: "waiting" },
  { label: "收尾中 5/5（计时继续）", value: "finalizing" },
  { label: "已完成 5/5（默认折叠）", value: "completed" },
  { label: "未报齐成功 3/5", value: "partial-success" },
  { label: "已停止 2/5", value: "stopped" },
  { label: "执行失败 2/5", value: "failed" },
  { label: "重试隔离（旧 2/5 · 新 0/3）", value: "retry-isolation" },
  { label: "无计划（不造分母）", value: "no-plan" },
  { label: "迟到更新（不覆盖最新）", value: "late-update" },
  { label: "计划修订 1/4（不累加删项）", value: "plan-revision" },
];

export interface ScenarioSeed {
  attemptId: string;
  runStatus: TaskRunStatus;
  approvalState: "none" | "pending" | "approved" | "declined";
  plan: LivePlan;
  planRevision: number;
  step5Failed: boolean;
  step11Status: "running" | "completed" | "failed" | "declined";
  latestAction: string;
  errorReason?: string;
  priorAttempt?: AttemptRecord;
  includeFinalAnswer: boolean;
  elapsedSeconds: number;
}

export function getScenarioSeed(id: ScenarioId): ScenarioSeed {
  switch (id) {
    case "waiting":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        approvalState: "pending",
        plan: PLAN_RUNNING_1_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "running",
        latestAction: "等待确认读取 docs/plans/refund-export.md",
        includeFinalAnswer: false,
        elapsedSeconds: 42,
      };
    case "finalizing":
      return {
        attemptId: "attempt-1",
        runStatus: "finalizing",
        approvalState: "approved",
        plan: PLAN_COMPLETED_5_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "running",
        latestAction: "正在收尾：等待最后检查完成",
        includeFinalAnswer: true,
        elapsedSeconds: 78,
      };
    case "completed":
      return {
        attemptId: "attempt-1",
        runStatus: "succeeded",
        approvalState: "approved",
        plan: PLAN_COMPLETED_5_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "completed",
        latestAction: "已完成：pnpm --filter billing test:export",
        includeFinalAnswer: true,
        elapsedSeconds: 97,
      };
    case "partial-success":
      return {
        attemptId: "attempt-1",
        runStatus: "succeeded",
        approvalState: "approved",
        plan: PLAN_PARTIAL_3_OF_5,
        planRevision: 1,
        step5Failed: false,
        step11Status: "completed",
        latestAction: "已完成：导出检查通过",
        includeFinalAnswer: true,
        elapsedSeconds: 65,
      };
    case "stopped":
      return {
        attemptId: "attempt-1",
        runStatus: "stopped",
        approvalState: "none",
        plan: PLAN_STOPPED_2_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "declined",
        latestAction: "已停止在第 11 步",
        errorReason: "已手动停止当前排查，未完成步骤保持原状。",
        includeFinalAnswer: false,
        elapsedSeconds: 51,
      };
    case "failed":
      return {
        attemptId: "attempt-1",
        runStatus: "failed",
        approvalState: "none",
        plan: PLAN_STOPPED_2_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "failed",
        latestAction: "执行失败：未找到 statement_timeout 配置",
        errorReason: "第 5 步检查未找到查询超时上限配置。",
        includeFinalAnswer: false,
        elapsedSeconds: 54,
      };
    case "retry-isolation":
      return {
        attemptId: "attempt-2",
        runStatus: "running",
        approvalState: "none",
        plan: PLAN_RETRY_ATTEMPT2_0_OF_3,
        planRevision: 1,
        step5Failed: false,
        step11Status: "running",
        latestAction: "正在重跑退款查询超时检查",
        includeFinalAnswer: false,
        elapsedSeconds: 12,
        priorAttempt: {
          attemptId: "attempt-1",
          runStatus: "stopped",
          planRevision: 1,
          elapsedLabel: "上次尝试 · 0 分 51 秒",
          plan: PLAN_STOPPED_2_OF_5,
          summaryNote: "上次尝试已停止，进度单独保留。",
        },
      };
    case "no-plan":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        approvalState: "none",
        plan: [],
        planRevision: 0,
        step5Failed: false,
        step11Status: "running",
        latestAction: "正在运行 pnpm --filter billing test:export",
        includeFinalAnswer: false,
        elapsedSeconds: 29,
      };
    case "late-update":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        approvalState: "approved",
        plan: PLAN_RUNNING_1_OF_5,
        planRevision: 1,
        step5Failed: false,
        step11Status: "running",
        latestAction: "正在执行第 11 步：pnpm --filter billing test:export",
        includeFinalAnswer: false,
        elapsedSeconds: 46,
      };
    case "plan-revision":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        approvalState: "approved",
        plan: PLAN_REVISED_1_OF_4,
        planRevision: 2,
        step5Failed: false,
        step11Status: "running",
        latestAction: "正在合并游标分页与超时配置复核",
        includeFinalAnswer: false,
        elapsedSeconds: 38,
      };
    default:
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        approvalState: "approved",
        plan: PLAN_RUNNING_1_OF_5,
        planRevision: 1,
        step5Failed: true,
        step11Status: "running",
        latestAction: "正在执行第 11 步：pnpm --filter billing test:export",
        includeFinalAnswer: false,
        elapsedSeconds: 42,
      };
  }
}
