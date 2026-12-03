# AI黑话解析 Canvas 内容导出

导出时间：2026-12-03

## 内容块 1

**代码块** (语言: unknown):

```unknown
Plaintext[阶段1: 主代理聊透设计 & 冻结计划]
        │  落盘 plan.md + manifest.json (含 dependsOn 与 targetPaths)
        ▼
[阶段2: 编排层按 Wave 自动调度子代理] ──► [右侧抽屉实时展示各子代理进度/日志/Diff]
        │
        ├──(正常推进)──────────────────────────┐
        │                                      ▼
        └──(子代理遇歧义提问)          [阶段4: 确定性验证门禁 (verifying)]
                │                              ├── 失败 -> 带报错回炉修正 (限次熔断)
                ▼                              └── 通过 -> 落盘结果 -> 精简回执唤醒主代理
        [阶段3: 提问仲裁与聚焦交互]
          ├─ 1. 父代理优先自解 (查 plan/契约直接回复，不打扰人)
          ├─ 2. 需人拍板 -> 父代理整理选项 (检索过重时派只读轻量检索子代理)
          └─ 3. 主对话框底部聚焦卡片 (1/N 切换 + 归属跳转) -> 逐题提交立即唤醒子代理
```

---

## 内容块 2

**代码块** (语言: unknown):

```unknown
[阶段1: 主代理聊透设计 & 冻结计划]
        │  落盘 plan.md + manifest.json (含 dependsOn 与 targetPaths)
        ▼
[阶段2: 编排层按 Wave 自动调度子代理] ──► [右侧抽屉实时展示各子代理进度/日志/Diff]
        │
        ├──(正常推进)──────────────────────────┐
        │                                      ▼
        └──(子代理遇歧义提问)          [阶段4: 确定性验证门禁 (verifying)]
                │                              ├── 失败 -> 带报错回炉修正 (限次熔断)
                ▼                              └── 通过 -> 落盘结果 -> 精简回执唤醒主代理
        [阶段3: 提问仲裁与聚焦交互]
          ├─ 1. 父代理优先自解 (查 plan/契约直接回复，不打扰人)
          ├─ 2. 需人拍板 -> 父代理整理选项 (检索过重时派只读轻量检索子代理)
          └─ 3. 主对话框底部聚焦卡片 (1/N 切换 + 归属跳转) -> 逐题提交立即唤醒子代理
```

---

## 内容块 3

**代码块** (语言: unknown):

```unknown
Plaintextcreated ──► running ──┬──(遇歧义/红线)──► preparing_question (父代理/检索子代理整理选项)
               ▲      │                         │
               │      │                         ▼
               │      │                   awaiting_user (主对话框聚焦卡片 1/N)
               │      │                         │
               │      │                   [用户逐题确认]
               │      └─────────────────────────┘
               │      │
               │      ├──(瞬时故障, 未超限)──► retry_pending ──► running
               │      │
               │      ├──(编码完成)──► verifying (跑确定性检查)
               │      │                  ├── 通过 ──► completed (落盘 -> 唤醒父)
               │      │                  └── 失败 ──► running (带报错修正, 限次)
               │      │
               │      └──(超限 / 不可恢复 / 拒绝)──► failed (落盘 -> 唤醒父)
```

---

## 内容块 4

**代码块** (语言: unknown):

```unknown
created ──► running ──┬──(遇歧义/红线)──► preparing_question (父代理/检索子代理整理选项)
               ▲      │                         │
               │      │                         ▼
               │      │                   awaiting_user (主对话框聚焦卡片 1/N)
               │      │                         │
               │      │                   [用户逐题确认]
               │      └─────────────────────────┘
               │      │
               │      ├──(瞬时故障, 未超限)──► retry_pending ──► running
               │      │
               │      ├──(编码完成)──► verifying (跑确定性检查)
               │      │                  ├── 通过 ──► completed (落盘 -> 唤醒父)
               │      │                  └── 失败 ──► running (带报错修正, 限次)
               │      │
               │      └──(超限 / 不可恢复 / 拒绝)──► failed (落盘 -> 唤醒父)
```

---

## 内容块 5

**代码块** (语言: unknown):

```unknown
TypeScriptimport { Effect, Schema } from "effect";

// 1. 契约与状态 Schema（前后端/编排层共享）
export const SubtaskState = Schema.Literal(
  "created",
  "running",
  "preparing_question",
  "awaiting_user",
  "verifying",
  "retry_pending",
  "completed",
  "failed",
  "cancelled"
);
export type SubtaskState = typeof SubtaskState.Type;

export interface TaskSpec {
  taskId: string;
  title: string;
  role: "implementer" | "validator" | "context_gatherer";
  dependsOn: ReadonlyArray<string>;
  targetPaths: ReadonlyArray<string>;
  goal: string;
  inScope: ReadonlyArray<string>;
  outOfScope: ReadonlyArray<string>;
  contextRefs: ReadonlyArray<string>;
  verificationCommands: ReadonlyArray<string>;
}

export interface FocusedQuestionCard {
  requestId: string;
  version: number;
  taskId: string;
  attribution: {
    childAlias: string;
    role: string;
    jumpThreadId: string;
  };
  question: string;
  evidenceSummary?: string;
  selectionMode: "single" | "multiple";
  options: ReadonlyArray<{ id: string; label: string; recommended?: boolean }>;
  allowCustomInput: boolean;
}

export interface ChildWakeupReceipt {
  taskId: string;
  terminalState: "completed" | "failed";
  summary: string; // <= 200 字
  changedFiles: ReadonlyArray<string>;
  verificationPassed: boolean;
  artifactRef: string;
}
```

---

## 内容块 6

**代码块** (语言: unknown):

```unknown
import { Effect, Schema } from "effect";

// 1. 契约与状态 Schema（前后端/编排层共享）
export const SubtaskState = Schema.Literal(
  "created",
  "running",
  "preparing_question",
  "awaiting_user",
  "verifying",
  "retry_pending",
  "completed",
  "failed",
  "cancelled"
);
export type SubtaskState = typeof SubtaskState.Type;

export interface TaskSpec {
  taskId: string;
  title: string;
  role: "implementer" | "validator" | "context_gatherer";
  dependsOn: ReadonlyArray<string>;
  targetPaths: ReadonlyArray<string>;
  goal: string;
  inScope: ReadonlyArray<string>;
  outOfScope: ReadonlyArray<string>;
  contextRefs: ReadonlyArray<string>;
  verificationCommands: ReadonlyArray<string>;
}

export interface FocusedQuestionCard {
  requestId: string;
  version: number;
  taskId: string;
  attribution: {
    childAlias: string;
    role: string;
    jumpThreadId: string;
  };
  question: string;
  evidenceSummary?: string;
  selectionMode: "single" | "multiple";
  options: ReadonlyArray<{ id: string; label: string; recommended?: boolean }>;
  allowCustomInput: boolean;
}

export interface ChildWakeupReceipt {
  taskId: string;
  terminalState: "completed" | "failed";
  summary: string; // <= 200 字
  changedFiles: ReadonlyArray<string>;
  verificationPassed: boolean;
  artifactRef: string;
}
```

---

## 内容块 7

**代码块** (语言: unknown):

```unknown
TypeScriptconst hasPathOverlap = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.some((pa) => b.some((pb) => pa === pb || pa.startsWith(pb) || pb.startsWith(pa)));

export const buildExecutionWaves = (
  tasks: ReadonlyArray<TaskSpec>
): Effect.Effect<ReadonlyArray<ReadonlyArray<TaskSpec>>, Error> =>
  Effect.gen(function* () {
    const completedIds = new Set<string>();
    const remaining = [...tasks];
    const waves: Array<Array<TaskSpec>> = [];

    while (remaining.length > 0) {
      // 找出前置依赖已全部满足的任务
      const ready = remaining.filter((t) => t.dependsOn.every((dep) => completedIds.has(dep)));
      if (ready.length === 0) {
        return yield* Effect.fail(new Error("检测到循环依赖或缺失前置任务"));
      }

      // 同层内若 targetPaths 重叠，只取不冲突的子集进当前波次，其余留到下一波次串行
      const currentWave: Array<TaskSpec> = [];
      for (const task of ready) {
        const conflict = currentWave.some((placed) =>
          hasPathOverlap(placed.targetPaths, task.targetPaths)
        );
        if (!conflict) {
          currentWave.push(task);
        }
      }

      waves.push(currentWave);
      for (const item of currentWave) {
        completedIds.add(item.taskId);
        const idx = remaining.findIndex((r) => r.taskId === item.taskId);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }

    return waves;
  });
```

---

## 内容块 8

**代码块** (语言: unknown):

```unknown
const hasPathOverlap = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.some((pa) => b.some((pb) => pa === pb || pa.startsWith(pb) || pb.startsWith(pa)));

export const buildExecutionWaves = (
  tasks: ReadonlyArray<TaskSpec>
): Effect.Effect<ReadonlyArray<ReadonlyArray<TaskSpec>>, Error> =>
  Effect.gen(function* () {
    const completedIds = new Set<string>();
    const remaining = [...tasks];
    const waves: Array<Array<TaskSpec>> = [];

    while (remaining.length > 0) {
      // 找出前置依赖已全部满足的任务
      const ready = remaining.filter((t) => t.dependsOn.every((dep) => completedIds.has(dep)));
      if (ready.length === 0) {
        return yield* Effect.fail(new Error("检测到循环依赖或缺失前置任务"));
      }

      // 同层内若 targetPaths 重叠，只取不冲突的子集进当前波次，其余留到下一波次串行
      const currentWave: Array<TaskSpec> = [];
      for (const task of ready) {
        const conflict = currentWave.some((placed) =>
          hasPathOverlap(placed.targetPaths, task.targetPaths)
        );
        if (!conflict) {
          currentWave.push(task);
        }
      }

      waves.push(currentWave);
      for (const item of currentWave) {
        completedIds.add(item.taskId);
        const idx = remaining.findIndex((r) => r.taskId === item.taskId);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }

    return waves;
  });
```

---

## 内容块 9

**代码块** (语言: unknown):

```unknown
TypeScriptexport interface QuestionDeps {
  setTaskState: (taskId: string, state: SubtaskState) => Effect.Effect<void>;
  tryParentAutoResolve: (taskId: string, rawQuestion: string) => Effect.Effect<string | null>;
  gatherEvidenceWithTimeout: (
    taskId: string,
    rawQuestion: string
  ) => Effect.Effect<{ summary: string; options: FocusedQuestionCard["options"] }>;
  publishFocusedCard: (card: FocusedQuestionCard) => Effect.Effect<void>;
  injectAnswerAndResume: (taskId: string, answer: string) => Effect.Effect<void>;
}

export const handleSubtaskQuestion = (
  deps: QuestionDeps,
  params: {
    taskId: string;
    childAlias: string;
    role: string;
    jumpThreadId: string;
    rawQuestion: string;
  }
) =>
  Effect.gen(function* () {
    // 1. 先由父代理对照既有计划/约束尝试自解
    const autoAnswer = yield* deps.tryParentAutoResolve(params.taskId, params.rawQuestion);
    if (autoAnswer) {
      yield* deps.injectAnswerAndResume(params.taskId, autoAnswer);
      return { handledBy: "parent_auto" as const };
    }

    // 2. 需用户拍板：切入 preparing_question，由父代理/只读检索子代理整理选项（带超时兜底）
    yield* deps.setTaskState(params.taskId, "preparing_question");
    const gathered = yield* deps
      .gatherEvidenceWithTimeout(params.taskId, params.rawQuestion)
      .pipe(
        Effect.timeout("15 seconds"),
        Effect.catchAll(() =>
          Effect.succeed({
            summary: "资料收集超时，已直接透出原始问题，请结合上下文确认。",
            options: []
          })
        )
      );

    // 3. 推送主对话框聚焦卡片，子任务进入 awaiting_user
    yield* deps.setTaskState(params.taskId, "awaiting_user");
    const card: FocusedQuestionCard = {
      requestId: `q_${params.taskId}_${Date.now()}`,
      version: 1,
      taskId: params.taskId,
      attribution: {
        childAlias: params.childAlias,
        role: params.role,
        jumpThreadId: params.jumpThreadId
      },
      question: params.rawQuestion,
      evidenceSummary: gathered.summary,
      selectionMode: "single",
      options: gathered.options,
      allowCustomInput: true
    };

    yield* deps.publishFocusedCard(card);
    return { handledBy: "focused_card" as const, requestId: card.requestId };
  });
```

---

## 内容块 10

**代码块** (语言: unknown):

```unknown
export interface QuestionDeps {
  setTaskState: (taskId: string, state: SubtaskState) => Effect.Effect<void>;
  tryParentAutoResolve: (taskId: string, rawQuestion: string) => Effect.Effect<string | null>;
  gatherEvidenceWithTimeout: (
    taskId: string,
    rawQuestion: string
  ) => Effect.Effect<{ summary: string; options: FocusedQuestionCard["options"] }>;
  publishFocusedCard: (card: FocusedQuestionCard) => Effect.Effect<void>;
  injectAnswerAndResume: (taskId: string, answer: string) => Effect.Effect<void>;
}

export const handleSubtaskQuestion = (
  deps: QuestionDeps,
  params: {
    taskId: string;
    childAlias: string;
    role: string;
    jumpThreadId: string;
    rawQuestion: string;
  }
) =>
  Effect.gen(function* () {
    // 1. 先由父代理对照既有计划/约束尝试自解
    const autoAnswer = yield* deps.tryParentAutoResolve(params.taskId, params.rawQuestion);
    if (autoAnswer) {
      yield* deps.injectAnswerAndResume(params.taskId, autoAnswer);
      return { handledBy: "parent_auto" as const };
    }

    // 2. 需用户拍板：切入 preparing_question，由父代理/只读检索子代理整理选项（带超时兜底）
    yield* deps.setTaskState(params.taskId, "preparing_question");
    const gathered = yield* deps
      .gatherEvidenceWithTimeout(params.taskId, params.rawQuestion)
      .pipe(
        Effect.timeout("15 seconds"),
        Effect.catchAll(() =>
          Effect.succeed({
            summary: "资料收集超时，已直接透出原始问题，请结合上下文确认。",
            options: []
          })
        )
      );

    // 3. 推送主对话框聚焦卡片，子任务进入 awaiting_user
    yield* deps.setTaskState(params.taskId, "awaiting_user");
    const card: FocusedQuestionCard = {
      requestId: `q_${params.taskId}_${Date.now()}`,
      version: 1,
      taskId: params.taskId,
      attribution: {
        childAlias: params.childAlias,
        role: params.role,
        jumpThreadId: params.jumpThreadId
      },
      question: params.rawQuestion,
      evidenceSummary: gathered.summary,
      selectionMode: "single",
      options: gathered.options,
      allowCustomInput: true
    };

    yield* deps.publishFocusedCard(card);
    return { handledBy: "focused_card" as const, requestId: card.requestId };
  });
```

---

## 内容块 11

**代码块** (语言: unknown):

```unknown
TypeScriptexport interface CompletionDeps {
  setTaskState: (taskId: string, state: SubtaskState) => Effect.Effect<void>;
  runVerificationCommands: (commands: ReadonlyArray<string>) => Effect.Effect<{
    ok: boolean;
    outputSummary: string;
  }>;
  persistArtifact: (taskId: string, payload: unknown) => Effect.Effect<string>;
  wakeParentThread: (parentThreadId: string, receipt: ChildWakeupReceipt) => Effect.Effect<void>;
}

export const finalizeSubtask = (
  deps: CompletionDeps,
  params: {
    taskId: string;
    parentThreadId: string;
    verificationCommands: ReadonlyArray<string>;
    changedFiles: ReadonlyArray<string>;
    summary: string;
  }
) =>
  Effect.gen(function* () {
    yield* deps.setTaskState(params.taskId, "verifying");
    const check = yield* deps.runVerificationCommands(params.verificationCommands);

    const terminalState: "completed" | "failed" = check.ok ? "completed" : "failed";
    const artifactRef = yield* deps.persistArtifact(params.taskId, {
      terminalState,
      summary: params.summary,
      changedFiles: params.changedFiles,
      verification: check
    });

    // 先写终态，再发精简回执唤醒父线程
    yield* deps.setTaskState(params.taskId, terminalState);
    yield* deps.wakeParentThread(params.parentThreadId, {
      taskId: params.taskId,
      terminalState,
      summary: params.summary.slice(0, 200),
      changedFiles: params.changedFiles,
      verificationPassed: check.ok,
      artifactRef
    });
  });
```

---

## 内容块 12

**代码块** (语言: unknown):

```unknown
export interface CompletionDeps {
  setTaskState: (taskId: string, state: SubtaskState) => Effect.Effect<void>;
  runVerificationCommands: (commands: ReadonlyArray<string>) => Effect.Effect<{
    ok: boolean;
    outputSummary: string;
  }>;
  persistArtifact: (taskId: string, payload: unknown) => Effect.Effect<string>;
  wakeParentThread: (parentThreadId: string, receipt: ChildWakeupReceipt) => Effect.Effect<void>;
}

export const finalizeSubtask = (
  deps: CompletionDeps,
  params: {
    taskId: string;
    parentThreadId: string;
    verificationCommands: ReadonlyArray<string>;
    changedFiles: ReadonlyArray<string>;
    summary: string;
  }
) =>
  Effect.gen(function* () {
    yield* deps.setTaskState(params.taskId, "verifying");
    const check = yield* deps.runVerificationCommands(params.verificationCommands);

    const terminalState: "completed" | "failed" = check.ok ? "completed" : "failed";
    const artifactRef = yield* deps.persistArtifact(params.taskId, {
      terminalState,
      summary: params.summary,
      changedFiles: params.changedFiles,
      verification: check
    });

    // 先写终态，再发精简回执唤醒父线程
    yield* deps.setTaskState(params.taskId, terminalState);
    yield* deps.wakeParentThread(params.parentThreadId, {
      taskId: params.taskId,
      terminalState,
      summary: params.summary.slice(0, 200),
      changedFiles: params.changedFiles,
      verificationPassed: check.ok,
      artifactRef
    });
  });
```

---

## 内容块 13

**代码块** (语言: unknown):

```unknown
TypeScriptimport { it, expect } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

it.effect("TC-02: verifying 失败 2 次自动回炉，第 3 次挂起并推送聚焦卡片", () =>
  Effect.gen(function* () {
    const verifyCount = yield* Ref.make(0);

    // 1. 构造可控的校验器 Fake：前 3 次全部失败
    const FakeVerifierLayer = Layer.succeed(VerifierService, {
      run: () =>
        Ref.updateAndGet(verifyCount, (n) => n + 1).pipe(
          Effect.map((attempt) => ({
            ok: false,
            outputSummary: `TS2322 error on attempt #${attempt}`
          }))
        )
    });

    // 2. 运行真实编排器（挂上内存仓储 + Fake 子代理 + Fake 校验器）
    const orchestrator = yield* OrchestratorService;
    const taskId = yield* orchestrator.dispatchSingleTask({
      goal: "实现登录表单校验",
      verificationCommands: ["pnpm tsc --noEmit"]
    });

    // 3. 双断言：持久化状态 + UI 投影队列
    const finalTask = yield* orchestrator.getTaskState(taskId);
    const focusedCards = yield* orchestrator.getFocusedCardQueue();
    const totalAttempts = yield* Ref.get(verifyCount);

    expect(totalAttempts).toBe(3); // 初次 1 次 + 自动回炉 2 次
    expect(finalTask.state).toBe("awaiting_user");
    expect(focusedCards).toHaveLength(1);
    expect(focusedCards[0].taskId).toBe(taskId);
    expect(focusedCards[0].options.map((o) => o.id)).toEqual([
      "retry_once",
      "adjust_plan",
      "mark_failed"
    ]);
  }).pipe(Effect.provide(WorkloomOrchestratorTestLayer))
);
```

---

## 内容块 14

**代码块** (语言: unknown):

```unknown
import { it, expect } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

it.effect("TC-02: verifying 失败 2 次自动回炉，第 3 次挂起并推送聚焦卡片", () =>
  Effect.gen(function* () {
    const verifyCount = yield* Ref.make(0);

    // 1. 构造可控的校验器 Fake：前 3 次全部失败
    const FakeVerifierLayer = Layer.succeed(VerifierService, {
      run: () =>
        Ref.updateAndGet(verifyCount, (n) => n + 1).pipe(
          Effect.map((attempt) => ({
            ok: false,
            outputSummary: `TS2322 error on attempt #${attempt}`
          }))
        )
    });

    // 2. 运行真实编排器（挂上内存仓储 + Fake 子代理 + Fake 校验器）
    const orchestrator = yield* OrchestratorService;
    const taskId = yield* orchestrator.dispatchSingleTask({
      goal: "实现登录表单校验",
      verificationCommands: ["pnpm tsc --noEmit"]
    });

    // 3. 双断言：持久化状态 + UI 投影队列
    const finalTask = yield* orchestrator.getTaskState(taskId);
    const focusedCards = yield* orchestrator.getFocusedCardQueue();
    const totalAttempts = yield* Ref.get(verifyCount);

    expect(totalAttempts).toBe(3); // 初次 1 次 + 自动回炉 2 次
    expect(finalTask.state).toBe("awaiting_user");
    expect(focusedCards).toHaveLength(1);
    expect(focusedCards[0].taskId).toBe(taskId);
    expect(focusedCards[0].options.map((o) => o.id)).toEqual([
      "retry_once",
      "adjust_plan",
      "mark_failed"
    ]);
  }).pipe(Effect.provide(WorkloomOrchestratorTestLayer))
);
```

---

## 内容块 15

**代码块** (语言: unknown):

```unknown
Plaintextpnpm tsc --noEmit & lint (@shadcn/lint)
        │
        ▼
Layer 1: vitest (Effect TestLayer 6 条核心编排用例, < 1s)
        │
        ▼
Layer 2: vitest (临时 SQLite + 单一 plan 锁 + 重启恢复, ~3s)
        │
        ▼
Layer 3: Storybook + ariaSnapshot (抽屉与 1/N 聚焦卡状态断言)
```

---

## 内容块 16

**代码块** (语言: unknown):

```unknown
pnpm tsc --noEmit & lint (@shadcn/lint)
        │
        ▼
Layer 1: vitest (Effect TestLayer 6 条核心编排用例, < 1s)
        │
        ▼
Layer 2: vitest (临时 SQLite + 单一 plan 锁 + 重启恢复, ~3s)
        │
        ▼
Layer 3: Storybook + ariaSnapshot (抽屉与 1/N 聚焦卡状态断言)
```

---

## 内容块 17

**代码块** (语言: unknown):

```unknown
Plaintext父模型冻结有序 steps[1..N] -> 交给编排器
  └─► 自动启动 Step 1 (子代理自由修改工作区内任意文件)
        └─► 自动跑 verifying (失败自动回炉最多 2 次)
              └─► 通过 -> 编排器自动执行 git diff --stat 提取真实变更
                    └─► 自动回写到单一 plan 真源 (记录 Step 1 实际改了什么)
                          └─► 自动拉起 Step 2 (带着最新 plan 接棒)
```

---

## 内容块 18

**代码块** (语言: unknown):

```unknown
父模型冻结有序 steps[1..N] -> 交给编排器
  └─► 自动启动 Step 1 (子代理自由修改工作区内任意文件)
        └─► 自动跑 verifying (失败自动回炉最多 2 次)
              └─► 通过 -> 编排器自动执行 git diff --stat 提取真实变更
                    └─► 自动回写到单一 plan 真源 (记录 Step 1 实际改了什么)
                          └─► 自动拉起 Step 2 (带着最新 plan 接棒)
```

---

## 内容块 19

**代码块** (语言: unknown):

```unknown
TypeScript// 伪代码骨架：按 isolation 决定是否分配临时 Worktree
export const withTaskWorkspace = <A, E, R>(
  params: { taskId: string; mainWorktree: string; isolation: "shared" | "worktree" },
  runTask: (cwd: string) => Effect.Effect<A, E, R>
) =>
  params.isolation === "shared"
    ? runTask(params.mainWorktree).pipe(
        Effect.map((result) => ({ result, worktree: null }))
      )
    : Effect.gen(function* () {
        const baseSha = yield* gitRevParseHead(params.mainWorktree);
        const wtPath = `${params.mainWorktree}/.workloom/worktrees/${params.taskId}`;
        const branch = `wl-sub-${params.taskId}`;

        // 1. 创建（强制从当前 HEAD 切出）
        yield* gitWorktreeAdd(params.mainWorktree, wtPath, branch, baseSha);

        // 2. 执行子任务（确保无论成功或异常都进入收口检查）
        const exit = yield* Effect.exit(runTask(wtPath));

        // 3. 退出裁决（串行锁保护 + 硬断言 .git 是文件而非目录）
        const dirty = yield* isWorktreeDirtyOrCommitted(wtPath, baseSha);
        if (!dirty) {
          yield* safeRemoveWorktree(params.mainWorktree, wtPath, branch);
          const result = yield* exit;
          return { result, worktree: null };
        }

        const result = yield* exit;
        return { result, worktree: { path: wtPath, branch } };
      });
```

---

## 内容块 20

**代码块** (语言: unknown):

```unknown
// 伪代码骨架：按 isolation 决定是否分配临时 Worktree
export const withTaskWorkspace = <A, E, R>(
  params: { taskId: string; mainWorktree: string; isolation: "shared" | "worktree" },
  runTask: (cwd: string) => Effect.Effect<A, E, R>
) =>
  params.isolation === "shared"
    ? runTask(params.mainWorktree).pipe(
        Effect.map((result) => ({ result, worktree: null }))
      )
    : Effect.gen(function* () {
        const baseSha = yield* gitRevParseHead(params.mainWorktree);
        const wtPath = `${params.mainWorktree}/.workloom/worktrees/${params.taskId}`;
        const branch = `wl-sub-${params.taskId}`;

        // 1. 创建（强制从当前 HEAD 切出）
        yield* gitWorktreeAdd(params.mainWorktree, wtPath, branch, baseSha);

        // 2. 执行子任务（确保无论成功或异常都进入收口检查）
        const exit = yield* Effect.exit(runTask(wtPath));

        // 3. 退出裁决（串行锁保护 + 硬断言 .git 是文件而非目录）
        const dirty = yield* isWorktreeDirtyOrCommitted(wtPath, baseSha);
        if (!dirty) {
          yield* safeRemoveWorktree(params.mainWorktree, wtPath, branch);
          const result = yield* exit;
          return { result, worktree: null };
        }

        const result = yield* exit;
        return { result, worktree: { path: wtPath, branch } };
      });
```

---

