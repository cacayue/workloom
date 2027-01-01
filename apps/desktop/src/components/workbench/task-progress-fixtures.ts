import {
  delegationSummarySchema,
  threadChangeSchema,
  threadsContract,
  type AttemptPlanSnapshot,
  type DelegationMemberSummary,
  type DelegationSummary,
  type LivePlan,
  type PendingRequest,
} from "@workloom/contracts";
import { createStoryMemberData } from "@/components/workbench/execution-presets-fixtures";

export type TaskProgressLocale = "zh-Hans" | "en";

export const BASE_STEP_LABELS: Record<TaskProgressLocale, readonly string[]> = {
  "zh-Hans": [
    "删除旧权限链路",
    "独立查漏",
    "权限契约与数据迁移",
    "接入 Host 与驱动",
    "接入界面与交互",
    "独立验收",
  ],
  en: [
    "Remove legacy permission path",
    "Independent gap review",
    "Permission contract & data migration",
    "Wire Host and providers",
    "Wire UI and interactions",
    "Independent acceptance",
  ],
};

export const LONG_PLAN_EXTRA_STEPS: Record<TaskProgressLocale, readonly string[]> = {
  "zh-Hans": [
    "校验历史会话与分叉记录在重启后的计划快照归属（防止跨尝试串写）",
    "确认 Codex 全量快照与 ACP 多组计划移除后的空数组清空语义一致",
    "验证 400px 窄容器下的弹出层遮挡、长标题换行及 Esc 焦点的原路返回",
    "复核断线只读状态下不播放运行脉冲动画，仅展示最后已知进度",
    "核对全部勾选仍处于运行态时显示正在收尾，不提前宣告运行成功",
    "验证成员线程失败或停止时不会自动勾选主计划，且计数彼此独立",
    "核查中文输入法组合编辑过程中触发步骤更新不会清空草稿或抢焦点",
    "检查从原回复重试新尝试时不含旧计数，原尝试记录仍可只读回看",
    "核实多活动步骤时摘要显示首项并折叠其余数量，无活动项不猜测下一步",
    "审计明暗双主题（Loom Obsidian / Loom Vellum）的对比度与层级",
    "核对读屏软件对完成、进行中、待处理和展开状态的语义播报",
    "归档 P3 同构 Story 的双视口截图与交互回放记录待人工签字",
  ],
  en: [
    "Verify attempt ownership of persisted plan snapshots across restart and branch forks",
    "Confirm Codex full snapshots and ACP multi-group removal emit empty arrays consistently",
    "Check 400px narrow popover collision, long text wrapping, and Escape focus return",
    "Confirm offline read-only state pauses all live pulse animations and keeps last known count",
    "Ensure all-checked running plans display Finishing up without declaring premature success",
    "Verify failed or stopped member threads never check off the main plan or merge counts",
    "Confirm plan updates during active IME composition preserve draft text and focus",
    "Verify retrying from an original reply starts a fresh attempt without stale counts",
    "Check multi-active summaries show the first step plus remaining count without guessing",
    "Audit contrast and visual hierarchy in both Loom Obsidian and Loom Vellum themes",
    "Check screen reader announcements for step statuses and disclosure state",
    "Archive dual-viewport screenshots and interaction notes for P3 human sign-off",
  ],
};

export const EXTRA_STEP_TEXT: Record<TaskProgressLocale, string> = {
  "zh-Hans": "补充核对并发切换会话 A/B 的焦点归属与计数隔离",
  en: "Double-check focus ownership and count isolation when switching threads A/B",
};

export function makePlan(steps: readonly string[], completedCount: number, activeIndexes: readonly number[] = []): LivePlan {
  const activeSet = new Set(activeIndexes);
  return steps.map((step, index) => ({
    step,
    status: index < completedCount ? "completed" : activeSet.has(index) ? "inProgress" : "pending",
  }));
}

export function makeSnapshot(options: {
  runId: string;
  attemptId: string;
  revision: number;
  plan: LivePlan;
  updatedAt?: string;
}): AttemptPlanSnapshot {
  const validated = threadChangeSchema.parse({
    kind: "planUpdated",
    runId: options.runId,
    attemptId: options.attemptId,
    revision: options.revision,
    plan: options.plan,
  });
  if (validated.kind !== "planUpdated") throw new Error("Expected planUpdated event");
  return {
    runId: validated.runId,
    attemptId: validated.attemptId,
    revision: validated.revision,
    plan: validated.plan,
    updatedAt: options.updatedAt ?? "2026-12-16T08:12:00Z",
  };
}

function validatePendingRequest(raw: PendingRequest): PendingRequest {
  const snapshotSchema = threadsContract.snapshot["~orpc"].outputSchema!;
  const shape = "shape" in snapshotSchema ? (snapshotSchema.shape as Record<string, { parse: (v: unknown) => unknown }>) : undefined;
  if (shape?.pendingRequests) {
    const parsed = shape.pendingRequests.parse([raw]) as PendingRequest[];
    return parsed[0]!;
  }
  return raw;
}

export function makeApprovalRequest(locale: TaskProgressLocale, attemptId = "attempt-1"): PendingRequest {
  return validatePendingRequest({
    id: "req-migrate-cfg",
    attemptId,
    providerSessionId: "sess-codex-1",
    providerTurnId: "turn-1",
    status: "pending",
    kind: "approval",
    prompt:
      locale === "zh-Hans"
        ? "迁移脚本需要写入项目配置文件（config/permissions.json），是否允许执行一次？"
        : "The migration script needs to write project configuration (config/permissions.json). Allow once?",
    allowedDecisions: ["accept", "acceptForSession", "decline"],
  });
}

export function makeUserInputRequest(locale: TaskProgressLocale, attemptId = "attempt-1"): PendingRequest {
  return validatePendingRequest({
    id: "req-target-env",
    attemptId,
    providerSessionId: "sess-codex-1",
    providerTurnId: "turn-1",
    status: "pending",
    kind: "user_input",
    questions: [
      {
        id: "env",
        header: locale === "zh-Hans" ? "目标环境" : "Target environment",
        prompt:
          locale === "zh-Hans"
            ? "请选择本次迁移脚本默认写入的环境。"
            : "Select which environment the migration script should target.",
        options: [
          { id: "staging", label: locale === "zh-Hans" ? "预发环境" : "Staging" },
          { id: "local", label: locale === "zh-Hans" ? "本地隔离" : "Local sandbox" },
        ],
      },
    ],
  });
}

export type StoryMemberSet = {
  members: readonly DelegationMemberSummary[];
  tasks: readonly DelegationSummary[];
  requests: readonly { task: DelegationSummary; request: PendingRequest }[];
};

export function makeStoryMembers(
  locale: TaskProgressLocale,
  mode: "default" | "waiting" | "done" | "stopped" | "failed" | "multi" = "default",
): StoryMemberSet {
  const base = createStoryMemberData();
  const basePair = base.tasks.slice(0, 2);
  const firstName = locale === "zh-Hans" ? "前端专家" : "Frontend specialist";
  const secondName = locale === "zh-Hans" ? "后端专家" : "Backend specialist";
  const thirdName = locale === "zh-Hans" ? "验收专员" : "QA reviewer";

  const secondStatus: DelegationSummary["status"] =
    mode === "done"
      ? "completed"
      : mode === "stopped"
        ? "cancelled"
        : mode === "failed"
          ? "failed"
          : "running";

  const tasks: DelegationSummary[] = basePair.map((task, idx) => {
    const { role: _role, ...rest } = task;
    return delegationSummarySchema.parse({
      ...rest,
      parentThreadId: "thread-perm-a",
      title: idx === 0 ? firstName : secondName,
      status: idx === 0 ? "completed" : secondStatus,
    });
  });

  if (mode === "multi" && base.tasks[2]) {
    const { role: _role, ...rest } = base.tasks[2];
    tasks.push(
      delegationSummarySchema.parse({
        ...rest,
        parentThreadId: "thread-perm-a",
        title: thirdName,
        status: "failed",
      }),
    );
  }

  const members: DelegationMemberSummary[] = tasks.map((task, idx) => {
    const raw = base.members.find(item => item.childThreadId === task.childThreadId) ?? base.members[idx]!;
    const rawTask = raw.tasks[0];
    const nextTasks = rawTask
      ? [(() => {
          const { role: _role, title: _title, ...rest } = rawTask;
          return {
            ...rest,
            delegationId: task.id,
            handle: task.handle,
            ...(task.title ? { title: task.title } : {}),
            status: task.status,
            createdAt: task.createdAt,
            finishedAt: task.status === "completed" || task.status === "failed" || task.status === "cancelled"
              ? "2026-12-16T08:04:00Z"
              : null,
          };
        })()]
      : raw.tasks;
    return {
      ...raw,
      parentThreadId: "thread-perm-a",
      childThreadId: task.childThreadId,
      displayName: task.title ?? raw.displayName,
      latestStatus: task.status,
      latestDelegationId: task.id,
      tasks: nextTasks,
    };
  });

  const requests =
    mode === "waiting" && tasks[1]
      ? [{ task: tasks[1], request: makeApprovalRequest(locale) }]
      : [];

  return { members, tasks, requests };
}

import type { HistoryAttemptRecord } from "@/features/thread/task-progress/derive-task-progress";
export type { HistoryAttemptRecord };

export function makeHistoryAttempts(locale: TaskProgressLocale): readonly HistoryAttemptRecord[] {
  const steps = BASE_STEP_LABELS[locale];
  return [
    {
      id: "attempt-1",
      labelIndex: 1,
      runStatus: "cancelled",
      finishedAt: "2026-12-16T08:05:10Z",
      duration: locale === "zh-Hans" ? "5 分 08 秒" : "5m 08s",
      snapshot: makeSnapshot({
        runId: "run-perm-1",
        attemptId: "attempt-1",
        revision: 3,
        plan: makePlan(steps, 2, [2]),
      }),
    },
    {
      id: "attempt-2",
      labelIndex: 2,
      runStatus: "succeeded",
      finishedAt: "2026-12-16T08:11:44Z",
      duration: locale === "zh-Hans" ? "3 分 12 秒" : "3m 12s",
      snapshot: undefined,
    },
  ];
}
