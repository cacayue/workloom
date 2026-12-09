# AI黑话解析

导出时间：2026-12-03

## 用户 1

##### 你说 按照这个理论，刚才问答是否应该是父代理去处理

按照这个理论，刚才问答是否应该是父代理去处理

---

## AI 1

###### Gemini 说

按我们刚聊的“能折叠就折叠，只有赚回独立上下文成本才派子代理”的理论来看，**绝大多数这类问答，确实应该先由父代理（或主代理）直接处理，而不是一上来就专门再派一个“资料收集子代理”**。

原因很简单：

### 1. 为什么“资料收集子代理”很多时候是多余的一跳？

- **父代理本来就有全局视野**：主/父代理刚聊完设计与计划（`plan.md`、架构约束、模块拆分），对上下文最清楚。子代理抛出的问题，很多时候父代理直接翻一下契约或已知结论就能拍板，**多拉一个子代理反而多一次上下文交接和延迟**。
- **问答本身通常不是重型并行任务**：整理 2～3 个选项、看一两个相关文件，往往几秒钟就能做完。为一个轻量问答专门起一个子代理，很容易出现“启动/上下文装配开销 &gt; 省下来的主上下文”。
### 2. 正确的分工顺序：父代理优先，子代理兜底

把“刚才那套提问与资料收集机制”放回这个理论里，顺序应该是反过来的——**父代理在前，资料收集子代理在后（且只在必要时触发）**：

1. **第一步：父代理直接裁决（默认路径）**
- 子代理抛出问题后，优先交给**父代理**结合 `plan.md`、设计共识与全局约束处理：方案里已明确的，直接替子代理答复，**不打扰用户**。父代理自己就能看清选项的，直接由父代理整理出选项和推荐方案，推给主对话框聚焦卡片让用户选。
2. **第二步：只在“检索量太大/会污染主上下文”时，才派只读资料收集子代理**
- 如果这个问题需要跨多个文件、搜一堆代码调用链或查外部资料才能把选项列清楚，而父代理自己去翻会把父上下文塞进一堆无关检索细节，这时再临时派一个**只读、短生命周期的检索子代理**去查证据、把摘要交回给父代理或聚焦卡片，才算“赚回了独立上下文的成本”。
### 3. 一句话结论

**“拿主意、定选项、对接用户答复”是父代理的活**；只有当“找依据”这件事重到会弄脏父代理上下文时，才值得把“查资料”这一小步外包出去。这样既不把主循环搞得过度复杂，又保住了父代理的决策连贯性。

---

## 用户 2

##### 你说 整理workloom的编排方案

整理workloom的编排方案

---

## AI 2

###### Gemini 说

这套 **Workloom 多 Agent 编排方案**整合了前面讨论收敛出的核心原则：**主/父代理单循环控全局、按需派发子代理隔离上下文与验证、以浅层波次（Wave）自动串并行调度 3～5 模块功能、结构化契约交接，以及“右侧抽屉盯进度 + 主对话框聚焦答复”的交互闭环**。

## 一、核心设计原则（4 条铁律）

1. **能折叠就折叠，只为“隔离上下文 / 独立并行 / 独立校验”派生子代理**
- 需求讨论、架构设计与计划拆解留在**主代理单循环**里一口气聊透，结合 **Project Blueprint、仓库 Skills 与 DDD 领域知识树**实现零盲搜启动。
- 只有当任务需要干净上下文窗口（防污染）、可真并行（路径完全隔离）或独立校验时，才派生子代理。
2. **控制面与执行面分离（TypeScript + Effect + SQLite）**
- 编排状态机、波次调度、父子谱系（Lineage）、交接契约与交互请求全部落盘持久化（SQLite + `.handoff/` 目录），底层 Harness/模型可替换，断连重启不丢状态。
3. **契约交接代替历史透传，工具/模型按需加载**
- 父启动子不拷贝父线程聊天记录，只下发精简契约与文件引用指针；子回执父只传 &lt;=200 字摘要与验证结果。
- 工具与模型采用分级懒加载（核心常驻 + 按角色挂载 + 极小候选模型白名单），严控初始上下文预算。
4. **默认开放权限 + 确定性验证门禁**
- 工作区/Worktree 内默认开放常规读写、构建与单测，子代理自动继承主代理权限（只允许向下收窄如 `read_only`，禁止越级提权），仅在破坏性红线（越界写盘、强推分支、外部敏感副作用等）拦截。
- 子任务必须跑通确定性验证命令并留痕，不采信口头“已完成”。
## 二、端到端用户之旅与编排链路

```Plaintext
Plaintext[阶段1: 主代理聊透设计 &amp; 冻结计划]
        │  落盘 plan.md + manifest.json (含 dependsOn 与 targetPaths)
        ▼
[阶段2: 编排层按 Wave 自动调度子代理] ──► [右侧抽屉实时展示各子代理进度/日志/Diff]
        │
        ├──(正常推进)──────────────────────────┐
        │                                      ▼
        └──(子代理遇歧义提问)          [阶段4: 确定性验证门禁 (verifying)]
                │                              ├── 失败 -&gt; 带报错回炉修正 (限次熔断)
                ▼                              └── 通过 -&gt; 落盘结果 -&gt; 精简回执唤醒主代理
        [阶段3: 提问仲裁与聚焦交互]
          ├─ 1. 父代理优先自解 (查 plan/契约直接回复，不打扰人)
          ├─ 2. 需人拍板 -&gt; 父代理整理选项 (检索过重时派只读轻量检索子代理)
          └─ 3. 主对话框底部聚焦卡片 (1/N 切换 + 归属跳转) -&gt; 逐题提交立即唤醒子代理

```
### 阶段 1：设计与计划冻结（主代理单循环）

- 你在主对话框（及 `[UI]` / `[Plan]` 工作台）与主代理确认方案、边界与验收标准。
- 确认后，主代理输出结构化执行计划，为每个模块子任务声明 **dependsOn（前置依赖）** 和 **targetPaths（修改目录/文件边界）**，并固化到 `.handoff/manifest.json` 与 `plan.md`。
### 阶段 2：波次（Wave）自动串并行调度

针对典型的 **3～5 个模块的单功能任务**，编排层基于 `dependsOn` 与 `targetPaths` 自动生成浅层 DAG 波次：

- **有依赖必串行**：后置模块等前置模块 `completed` 且契约落盘后再启动，拿到最新类型/接口定义与干净上下文。
- **无依赖但路径重叠，自动降级为串行**：只要两个子任务的 `targetPaths` 有交集，自动排入前后波次，规避并发改冲突。
- **无依赖且路径隔离，自动并行**：放入同一 Wave 并发执行（可配合独立 Git Worktree 隔离），提升吞吐。
- **极简改动直通**：若总改动仅 1～2 个文件且逻辑简单，主代理直接完成，不走子代理派发。
### 阶段 3：提问处理与人机交互闭环（父代理优先 + 聚焦决策）

1. **父代理优先裁决**：子代理卡住抛出原始问题时，编排层**先转交父代理**结合全局设计上下文处理：
- 若 `plan.md` 或既有约束已明确，父代理直接答复子代理恢复运行，**零人工打扰**。
- 若必须由你拍板，由父代理直接整理出 2～4 个可行选项、推荐项与一句依据；仅当“找依据”需要跨多文件深搜、会污染父代理上下文时，才临时拉起一个**限时 15 秒的只读检索子代理**查证（超时直接降级透出原问题）。
2. **主对话框聚焦区（Focused Decision Dock）**：
- 需要你答复的卡片固定悬浮在主对话框输入区上方（不随聊天记录滚走）。
- 顶栏显示**子代理归属徽章**（点击可直接定位并展开右侧抽屉对应子代理）和 **多问题切换器（1 / N）**。
- 支持**单选 / 多选快捷按钮 + 底部补充输入框**。
3. **逐题提交、立即唤醒**：你答完当前题点确认，编排层校验乐观锁后立刻将该答案注入对应子代理上下文并恢复执行，聚焦区自动切到下一题，互不拖延。
### 阶段 4：监控、验证门禁与汇合交付

- **右侧抽屉（Execution Drawer）**：按 Wave 展示所有子代理卡片（名称/角色、当前步骤、进度条、状态灯：`运行中` / `整理问题中` / `等你答复` / `校验中` / `已完成`），点击卡片可展开查看实时日志与 Diff，主对话流保持干净。
- **确定性验证门禁（verifying）**：子代理写完代码后自动运行指定校验命令（如 `tsc`、单测、`@shadcn/lint`、Playwright/Storybook 断言），未通过则带报错自动回炉（受最大重试/轮次熔断限制）。
- **精简回执唤醒主代理**：当本批子任务全部进入终态（或关键任务不可恢复失败），编排层向主代理投递精简回执；主代理在主对话框汇总交付说明与 Diff 入口，交由你最终验收。
## 三、核心状态机与最小契约

### 1. 子任务生命周期状态机

```Plaintext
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
               │      │                  ├── 通过 ──► completed (落盘 -&gt; 唤醒父)
               │      │                  └── 失败 ──► running (带报错修正, 限次)
               │      │
               │      └──(超限 / 不可恢复 / 拒绝)──► failed (落盘 -&gt; 唤醒父)

```
*(任意非终态收到取消信号进入 cancelled；completed / failed / cancelled 为不可逆终态)*

### 2. 四份核心数据契约（TypeScript / Effect Schema）

- **TaskDispatchContract（父 -&gt; 子）**：`taskId`、`parentThreadId`、`wave`、`dependsOn`、`targetPaths`、`worktreePath`、`role`、`goal`、`inScope`、`outOfScope`、`contextRefs`、`inheritedPermissionPolicy`、`verificationCommands`。
- **QuestionEscalation（子 -&gt; 父）**：`taskId`、`rawQuestion`、`blockingFile`、`conflictSummary`。
- **FocusedQuestionCard（父 -&gt; 主对话框聚焦区）**：`requestId`、`version`（乐观锁）、`attribution`（子代理别名/角色/跳转锚点）、`question`、`evidenceSummary`、`evidenceRefs`、`selectionMode`（`single` | `multiple`）、`options[]`、`allowCustomInput`。
- **ChildWakeupReceipt（子 -&gt; 父）**：`taskId`、`terminalState`、`summary`（&lt;=200 字）、`changedFiles`、`verificationPassed`、`artifactRef`。
## 四、MVP 落地优先级建议

1. **P0（跑通闭环）**：实现 `Effect` 子任务状态机 + Wave 串并行调度器（`dependsOn` + `targetPaths` 冲突降级）+ `TaskDispatchContract` 与 `ChildWakeupReceipt` 落盘交接。
2. **P1（补齐交互体验）**：接入右侧执行抽屉（实时进度与状态灯）+ 主对话框聚焦提问卡片（归属跳转、`1/N` 切换、单/多选、逐题提交唤醒）。
3. **P2（增强稳定性与质量门禁）**：完善父代理提问自解过滤 + 超时只读检索降级 + `verifying` 阶段自动化校验（类型/Lint/测试/UI 断言）与熔断机制。

---

## 用户 3

##### 你说 核心函数是如何构建的

核心函数是如何构建的

---

## AI 3

###### Gemini 说

把刚才整理的 **Workloom 编排方案** 落到 `TypeScript + Effect` 代码层时，核心函数不需要搞成一团复杂的类继承，而是拆成一组**职责单一、输入输出带 Schema 校验、状态流转可观测**的 `Effect` 函数与服务：

1. **波次规划与冲突降级函数（buildExecutionWaves）**：输入任务列表（含 `dependsOn` 与 `targetPaths`），先做拓扑分层，再把同一层内 `targetPaths` 有交集的任务拆到后续波次，输出确定的二维波次数组（`ReadonlyArray&lt;ReadonlyArray&lt;TaskSpec&gt;&gt;`）。
2. **契约装配与子任务派发函数（dispatchSubtask）**：读取 `Project Blueprint` / 领域知识树指针与继承的权限策略，生成不可变的 `TaskDispatchContract` 与 `.handoff/` 目录快照，拉起子任务执行器并把状态置为 `running`。
3. **提问裁决与聚焦卡片构建函数（handleSubtaskQuestion）**：收到子任务的 `RawQuestionEvent` 后，先走父代理契约自解；若需用户拍板，由父代理整理选项（必要时在超时上限内派只读轻量检索子代理补依据），产出带归属锚点与乐观锁 `version` 的 `FocusedQuestionCard` 推入主对话框聚焦区，同时将子任务切至 `awaiting_user`。
4. **答复校验与立即唤醒函数（resolveUserAnswer）**：校验 `requestId` 与 `version` 防止重复提交，将单选/多选或补充说明落盘并写回子任务上下文，立即把该子任务切回 `running` 继续执行，并推动主对话框 `1 / N` 聚焦卡片切到下一题。
5. **确定性验证与终态回执函数（verifyAndCompleteSubtask）**：子任务编码完成后进入 `verifying`，执行 `verificationCommands`；失败则在重试上限内带报错回炉修正，通过则先落盘产物与校验结果、再置 `completed`，最后向父代理投递精简的 `ChildWakeupReceipt`（&lt;=200 字）。
### 核心函数骨架（TypeScript + Effect）

下面用精简的 `Effect` 函数签名与核心逻辑把这几步串起来，方便直接映射到你的服务层模块：

```TypeScript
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
  dependsOn: ReadonlyArray;
  targetPaths: ReadonlyArray;
  goal: string;
  inScope: ReadonlyArray;
  outOfScope: ReadonlyArray;
  contextRefs: ReadonlyArray;
  verificationCommands: ReadonlyArray;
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
  options: ReadonlyArray&lt;{ id: string; label: string; recommended?: boolean }&gt;;
  allowCustomInput: boolean;
}

export interface ChildWakeupReceipt {
  taskId: string;
  terminalState: "completed" | "failed";
  summary: string; // &lt;= 200 字
  changedFiles: ReadonlyArray;
  verificationPassed: boolean;
  artifactRef: string;
}

```
#### A. 波次构建：依赖分层 + 路径重叠自动串行

```TypeScript
TypeScriptconst hasPathOverlap = (a: ReadonlyArray, b: ReadonlyArray) =&gt;
  a.some((pa) =&gt; b.some((pb) =&gt; pa === pb || pa.startsWith(pb) || pb.startsWith(pa)));

export const buildExecutionWaves = (
  tasks: ReadonlyArray
): Effect.Effect&gt;, Error&gt; =&gt;
  Effect.gen(function* () {
    const completedIds = new Set();
    const remaining = [...tasks];
    const waves: Array&gt; = [];

    while (remaining.length &gt; 0) {
      // 找出前置依赖已全部满足的任务
      const ready = remaining.filter((t) =&gt; t.dependsOn.every((dep) =&gt; completedIds.has(dep)));
      if (ready.length === 0) {
        return yield* Effect.fail(new Error("检测到循环依赖或缺失前置任务"));
      }

      // 同层内若 targetPaths 重叠，只取不冲突的子集进当前波次，其余留到下一波次串行
      const currentWave: Array = [];
      for (const task of ready) {
        const conflict = currentWave.some((placed) =&gt;
          hasPathOverlap(placed.targetPaths, task.targetPaths)
        );
        if (!conflict) {
          currentWave.push(task);
        }
      }

      waves.push(currentWave);
      for (const item of currentWave) {
        completedIds.add(item.taskId);
        const idx = remaining.findIndex((r) =&gt; r.taskId === item.taskId);
        if (idx &gt;= 0) remaining.splice(idx, 1);
      }
    }

    return waves;
  });

```
#### B. 提问处理：父代理优先 -&gt; 必要时限时检索 -&gt; 聚焦卡片

```TypeScript
TypeScriptexport interface QuestionDeps {
  setTaskState: (taskId: string, state: SubtaskState) =&gt; Effect.Effect;
  tryParentAutoResolve: (taskId: string, rawQuestion: string) =&gt; Effect.Effect;
  gatherEvidenceWithTimeout: (
    taskId: string,
    rawQuestion: string
  ) =&gt; Effect.Effect&lt;{ summary: string; options: FocusedQuestionCard["options"] }&gt;;
  publishFocusedCard: (card: FocusedQuestionCard) =&gt; Effect.Effect;
  injectAnswerAndResume: (taskId: string, answer: string) =&gt; Effect.Effect;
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
) =&gt;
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
        Effect.catchAll(() =&gt;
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
#### C. 收口与唤醒：先校验、先落盘、再改终态、最后发精简回执

```TypeScript
TypeScriptexport interface CompletionDeps {
  setTaskState: (taskId: string, state: SubtaskState) =&gt; Effect.Effect;
  runVerificationCommands: (commands: ReadonlyArray) =&gt; Effect.Effect&lt;{
    ok: boolean;
    outputSummary: string;
  }&gt;;
  persistArtifact: (taskId: string, payload: unknown) =&gt; Effect.Effect;
  wakeParentThread: (parentThreadId: string, receipt: ChildWakeupReceipt) =&gt; Effect.Effect;
}

export const finalizeSubtask = (
  deps: CompletionDeps,
  params: {
    taskId: string;
    parentThreadId: string;
    verificationCommands: ReadonlyArray;
    changedFiles: ReadonlyArray;
    summary: string;
  }
) =&gt;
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
### 落地时最关键的三个工程细节

1. **状态更新与事件发布原子化**：`setTaskState`、持久化状态与推送给右侧抽屉/主对话框的事件最好放在同一事务或顺序队列里，避免抽屉显示 `awaiting_user` 但聚焦卡片还没进队列的短暂错位。
2. **用户答复必须带 version 校验**：用户在主对话框 `1 / N` 卡片上点确认时，比对当前待决请求的 `version`（例如若已过期或被取消则拒绝提交），答完立即调用 `injectAnswerAndResume` 唤醒该子任务，同时让聚焦区切到下一张卡片。
3. **主代理唤醒采用汇合（Join）而非逐个打断**：如果一个波次里有 3 个并行子任务，建议等本波次全部到达 `completed`/`failed`（或出现关键 `failed`）后再一次性投递 `ChildWakeupReceipt` 给父代理，避免父代理被零碎回执反复拉起。
如果你打算先在 Workloom 里实现这组函数，下一步更想细化 **右侧抽屉 + 聚焦卡片的前端 Store/事件订阅**，还是 **父代理自解与 verifying 失败回炉重试** 的具体规则？

---

## 用户 4

##### 你说 父子agent交互，构建，调用，提醒，返回呢

父子agent交互，构建，调用，提醒，返回呢

---

## AI 4

###### Gemini 说

在 TypeScript + `Effect` 与多工作台/多 Agent 编排的语境下，“父子 Agent 交互”的完整闭环可以拆成五个动作：**构建（Build）**、**调用（Invoke）**、**交互/提问（Interact）**、**提醒（Notify/Wake）**、**返回（Return）**。

下面把这五步按底层机制 + 交互投影（右侧抽屉 &amp; 主对话框聚焦卡片）串起来，直接对接 Workloom 的工程架构。

### 1. 构建（Build）：按需装配契约与隔离上下文

父启动子时，**绝不把父线程的聊天历史直接复制给子线程**，而是根据波次计划（`dependsOn` + `targetPaths`）、DDD 领域知识树指针与继承权限，拼装出隔离的启动包：

- **任务契约装配**：生成不可变的 `TaskDispatchContract`（包含 `taskId`、`parentThreadId`、`wave`、`goal`、`inScope`、`outOfScope`、`contextRefs`、`verificationCommands`）。
- **权限继承与收窄**：直接继承主/父代理的默认开放权限（工作区内读写、构建、单测放行），仅允许向下收窄（如只读检索），禁止越级提权，硬红线（越界写盘、外部副作用等）由执行层拦截。
- **按需挂载工具与模型**：只挂载当前子任务角色所需的工具与极小候选模型集，避免初始上下文膨胀；工作区/Worktree 隔离在调用前就绪。
### 2. 调用（Invoke）：波次调度与受控启动

父代理在聊完设计与计划并冻结 `plan.md` 后，通过编排层调度器（如 `Effect` 服务）拉起子任务，而不是让父模型自己空转等待：

- **自动串并行派发**：无前置依赖且 `targetPaths` 无交集的放入同一 Wave 并发启动；有依赖或路径重叠的自动顺延到后续 Wave，避免并发改冲突。
- **状态落盘与抽屉同步**：子任务状态从 `created` 切入 `running`，写入持久化存储（如 SQLite）与 `.handoff/children/&lt;taskId&gt;/`，同时推送给**右侧抽屉**，展示子代理卡片、当前步骤与状态灯。
- **心跳与看门狗**：启动后维护心跳与超时/轮次上限，防止子进程无响应把队列卡死。
### 3. 交互（Interact）：父代理优先裁决 + 聚焦卡片逐题答复

当子代理在执行中遇到歧义或需要人拍板时，走“先父代理自解 -&gt; 必要时补依据 -&gt; 主对话框聚焦卡片”链路：

- **父代理优先处理**：子代理抛出原始问题后，编排层先交由父代理结合 `plan.md` 与全局约束裁决；已拍板的直接回复子代理继续跑，**不打扰用户**。
- **选项与依据整理**：确实需要用户决定的，由父代理整理 2～4 个选项、推荐项与一句依据；若“找依据”需要跨多文件深搜且会弄脏父上下文，则临时派限时（如 15 秒）只读检索子代理查证并回传摘要。
- **主对话框聚焦展示**：将问题包装成 `FocusedQuestionCard`（带 `requestId`、乐观锁 `version`、子代理归属徽章、单/多选选项与补充输入框）固定在**主对话框底部聚焦区**。多题时提供 `1 / N` 切换器，点击子代理徽章可直接联动定位右侧抽屉中的对应子代理。
### 4. 提醒（Notify / Wake）：逐题立即唤醒子代理 + 汇合唤醒父代理

“提醒/唤醒”分两层，节奏完全不同，避免互相打断：

- **用户答复 -&gt; 立即唤醒对应子代理**：用户在主对话框聚焦卡片上提交某题答案后，编排层校验 `requestId` 与 `version`（防重复提交），将答案落盘并**立刻把该子代理从 awaiting_user 切回 running 继续干活**，同时聚焦区自动切到下一题，不等全部题答完才放行。
- **子代理终态 -&gt; 汇合唤醒父代理**：父代理**不轮询**子代理。编排层在子任务进入 `completed` 或 `failed` 后，按波次或关键失败策略向父代理投递唤醒事件；若父代理正处于流式输出或推理中，则将唤醒事件排入待消费队列，等当前步收口后再触发新一轮 Turn。
### 5. 返回（Return）：先校验、先落盘、再传精简回执

子代理收口时，必须经过确定性验证与落盘后再向父代理返回结果，防止“口头完成”和上下文爆炸：

- **确定性验证门禁（verifying）**：子代理完成编码后先跑 `verificationCommands`（类型检查、Lint/规则校验、单测、测试/UI 断言等）；失败则在重试上限内带报错回炉修正，超限则转 `failed`。
- **先落盘、再改终态**：将完整变更文件列表、详细日志与校验结果写入 `.handoff/children/&lt;taskId&gt;/result.json` 与 `verification.json`，再把子任务状态置为不可逆终态（`completed` / `failed`）。
- **精简回执注入父线程**：编排层只向父代理注入一份短回执（`ChildWakeupReceipt`，如 &lt;=200 字摘要、`changedFiles`、`verificationPassed`、`artifactRef`）；父代理按需读取产物引用并在主对话框给出最终汇总与 Diff 入口，交由你最终验收。
### 一句话串起全链路

**构建**精简契约与继承权限 $\rightarrow$→ 按 Wave **调用**并亮起右侧抽屉进度 $\rightarrow$→ 遇问由父代理优先整理并推**主对话框聚焦卡片（1/N）** $\rightarrow$→ 逐题提交**立即唤醒**子代理、波次收口再**唤醒**父代理 $\rightarrow$→ 校验落盘后以**精简回执返回**给父代理汇总。

---

## 用户 5

##### 你说 还有其他的吗参考T3源码V2的分析，需要mece原则，避免遗漏

还有其他的吗参考T3源码V2的分析，需要mece原则，避免遗漏

---

## AI 5

###### Gemini 说

对照前面 **T3 Code（Orchestrator V2 / Effect 编排层）** 的分析视角，再结合 **Workloom** 的整体架构与当前交互诉求，用 **MECE（相互独立、完全穷尽）** 原则把“之前可能漏掉或还没展开的关键维度”补齐。

整套多 Agent 编排系统可以划分为 **6 个互斥且穷尽的维度**：**1. 拓扑与谱系**、**2. 上下文与记忆预算**、**3. 执行与隔离边界**、**4. 状态机与韧性恢复**、**5. 人机交互与可观测性**、**6. 确定性门禁与可测试性**。前面聊得较多的已做精要收敛，重点补齐 T3 V2 视角下容易遗漏的机制：

### 一、拓扑与谱系（Topology &amp; Lineage）

解决“谁启动谁、怎么挂起/取消/回溯、多任务关系怎么表达”：

- **父子层级 vs 平级/波次协作**：主代理负责方案与任务图冻结；子任务按 `dependsOn` + `targetPaths` 形成浅层 Wave 调度；必要时允许子任务内部再拆极浅层子步骤，但**禁止无上限递归树**导致谱系失控。
- **取消级联与孤儿回收**：父线程被中止或任务被取消时，必须明确子任务是**级联取消（Cascade Cancel）还是孤儿托管**，避免父线停了、子进程还在后台乱改文件或烧额度。
- **谱系与归属索引**：每个子任务保留 `parentThreadId`、`waveId`、`attempt` 与工作区锚点，前端抽屉与聚焦卡片都能反查来源，不丢血缘。
### 二、上下文与记忆预算（Context &amp; Memory Budget）

解决“传什么、裁什么、查什么、怎么防膨胀”：

- **启动输入契约化（Zero-Blab Handoff）**：父启子传目标、范围、约束与指针引用，不拷全量对话历史；长上下文跨切/交接时走有界预算裁剪 + 按需引用回溯。
- **静态预置 vs 动态按需加载**：Project Blueprint、仓库 Skills 与领域知识树作为基线约束，避免每次从零摸索；工具 Schema 与候选模型列表按角色/阶段懒加载，不把全量列表灌进初始窗口。
- **回执摘要与长产物外化**：子回执父只带精简摘要与关键结论，详细日志、完整 Diff 与测试报告落盘到 `.handoff/` 或 SQLite，按需读取。
### 三、执行与隔离边界（Execution &amp; Isolation Boundary）

解决“在哪跑、改哪块、权多大、多路怎么不打架”：

- **工作区与文件锁隔离**：同一 Wave 并发任务若 `targetPaths` 重叠，自动降级为串行；跨分支/高冲突并行任务可结合 Worktree 或目录隔离，减少合并冲突。
- **权限继承与向下收窄**：工作区内默认开放常规读写、构建与单测，子代理继承主代理权限；只允许向下收窄（如资料检索/审查设为只读），**禁止越级提权**，越界写盘、删改、外部副作用等硬红线由执行器拦截。
- **工具调用关联与拦截**：并发工具调用必须严格靠 `call_id` 匹配结果，不靠顺序或命令名猜测；执行前可做参数/范围拦截，执行后可附带结构化索引或校验提示。
### 四、状态机与韧性恢复（State Machine &amp; Resilience）

解决“怎么流转、卡住怎么办、断电重启怎么续”：

- **核心状态与不可逆终态**：`created` -&gt; `running` -&gt; `preparing_question` / `awaiting_user` / `verifying` / `retry_pending` -&gt; `completed` / `failed` / `cancelled`；终态冻结防重入唤醒。
- **故障分类与熔断**：网络/瞬时异常走退避重试并设上限；需求歧义/缺参走人工澄清并设澄清轮次上限；进程无响应靠心跳/空闲超时与最大 Turn 上限熔断，防止死循环与队列饿死。
- **持久化与重启续跑**：状态、待消费唤醒队列与未决交互请求持久化到 SQLite / 交接文件，支持服务重启恢复、从历史节点 Fork 分叉尝试，以及幂等去重（版本号/事件 ID 防重复提交）。
### 五、人机交互与可观测性（Human Interaction &amp; Observability）

解决“人怎么看、怎么答、怎么不被打扰”：

- **“看进度”与“做决定”分离**：右侧抽屉展示子代理列表、阶段进度、实时日志与 Diff；主对话框底部聚焦区承载待答复卡片（`1 / N` 切换、归属跳转、单/多选 + 补充输入）。
- **提问分级处理**：先由父代理对照既有计划/约束尝试自解；确需人拍板时整理选项与依据（跨多文件深搜且可能污染父上下文时，再限时派只读检索子代理补依据）；提交后**逐题立即唤醒**对应子代理，波次/关键失败后再汇合唤醒父代理。
- **同题合并与收件箱排序**：多子任务同卡点合并提问、同组低风险项批量处理，收件箱按卡关键路径程度、临近超时与风险等级排序。
### 六、确定性门禁与可测试性（Deterministic Gates &amp; Testability）

解决“怎么证明改对了、怎么在代码层自动化验证编排本身”：

- **任务级确定性验证（verifying）**：子任务收口前自动跑类型检查、Lint/规则校验、单测及 UI/场景断言，失败带报错回炉修正，未过门禁不标 `completed`。
- **编排层自身的确定性测试**：基于 `Effect` 的可替换依赖层（`TestLayer` / 内存仓储 / 虚拟时钟 / 回放适配器），对波次调度、冲突降级、状态流转、超时熔断与聚焦卡片 `1 / N` 切换做自动化测试，而不是全靠人工点界面试错。
### 查漏自检清单

对照这 6 个维度检查你的 Workloom 编排设计，如果哪一块还没写进规格，可以直接挑出来补齐：**谱系与取消级联**、**并发工具 call_id 匹配与越界拦截**、**重启恢复与幂等去重**，还是**编排层自身的 TestLayer 自动化测试方案**？

---

## 用户 6

##### 你说 评估编排设计方案，根据自检清单

评估编排设计方案，根据自检清单

---

## AI 6

###### Gemini 说

按前面整理的 **Workloom 编排方案** 与 **MECE 6 维自检清单** 来看，这套设计整体**方向很正、克制且有差异化**——既没有盲目把所有事情拆成多 Agent 传话筒，又针对 T3 Code 在“子代理提问无归属/裸透传”和“初始上下文浪费”上的短板做了对症下药。

但站在**工程可落地、防并发踩坑、与 Workloom 既有架构（Effect + SQLite + [UI]/[Plan]/[Dev] 多工作台 + 确定性校验门禁）对齐**的角度去审视，目前方案里还有**几个明显薄弱点与潜在漏洞**。下面按自检清单逐项评估与补漏：

### 一、逐维评估与当前短板

1. **拓扑与谱系（中等偏强，缺“取消/超时后的孤儿与级联规则”）**
- **做得好的**：`dependsOn` + `targetPaths` 形成浅层 Wave 自动串并行，3～5 模块功能既防冲突又能借并行提速，也保留了父子谱系锚点。
- **短板**：父代理被用户取消、切走或触发重规划时，已经跑起来或处于 `preparing_question` / `awaiting_user` 的子代理怎么处理（级联取消、冻结还是转入孤儿状态）还没有写死，容易出现“父线停了，子线还在写代码或弹聚焦卡”。
2. **上下文与记忆预算（亮点突出，缺“跨 Wave 契约增量与 Effect / Blueprint 落地映射”）**
- **做得好的**：父启子传契约与指针引用、子回执 &lt;=200 字摘要 + 落盘产物、工具与模型按需加载，直接避开了 T3 初始上下文虚胖的问题。
- **短板**：Wave 1 改完契约或接口后，Wave 2 的子代理怎么拿到“Wave 1 真实变更后的最新签名/约束”（而不只是静态 `plan.md`），以及如何把 Project Blueprint、仓库 Skills 和 DDD 知识树节点统一成 `contextRefs` 的标准格式，还需要定死。
3. **执行与隔离边界（方向清晰，缺“权限继承的红线判定与多工作台状态联动”）**
- **做得好的**：工作区内默认开放 + 子代理继承且只缩不扩，符合高频开发节奏，不被琐碎权限弹窗打断。
- **短板**：什么算“越界写盘 / 破坏性操作 / 外部副作用”，需要一份**可机器执行的红线规则**（例如路径白名单、危险命令黑名单），不能全靠模型自觉；另外，子任务发生在 `[Dev]` 还是 `[UI]` 工作台，如何和你的 Worktree / 分支隔离状态联动也要对齐。
4. **状态机与韧性恢复（框架不错，缺“并发事件原子性、幂等键与 verifying 失败上限”）**
- **做得好的**：把 `preparing_question`、`awaiting_user`、`verifying`、`retry_pending` 拆开，终态冻结，提问走“父代理优先 -&gt; 必要时限时检索 -&gt; 主对话框聚焦卡片（`1/N`）”，交互体感顺滑。
- **短板**：`verifying` 失败后带报错回炉修正，**最多回炉几次**、超限后直接 `failed` 还是先挂起等人工决策，必须设硬上限防死循环。多子代理同时推进时，状态写 SQLite/文件、更新右侧抽屉、推送主对话框聚焦卡片、处理用户 `1/N` 逐题提交与立即唤醒，必须带版本号/事件 ID 幂等去重，否则极易出现状态错乱或重复唤醒。
5. **人机交互与可观测性（体验设计最亮眼，缺“多题时的顺序、跳过与父代理汇合时机”）**
- **做得好的**：右侧抽屉看进度、主对话框底部聚焦区做决定、归属徽章一键定位抽屉、逐题提交立即唤醒对应子代理，这套组合拳非常贴合“聊完计划 -&gt; 交给子代理 -&gt; 中间答疑并看进度”的真实心流。
- **短板**：当同时出现 `N` 个问题时，`1/N` 切换顺序、用户跳过某题先答下一题的状态保存，以及“某子代理刚答完唤醒继续跑，但同 Wave 其他子代理还在跑”时，父代理到底什么时候才被正式汇合唤醒，需要明确规则。
6. **确定性门禁与可测试性（契合度高，缺“编排器自身的 TestLayer 验证清单”）**
- **做得好的**：把类型检查、Lint/规则校验、单测、场景/UI 断言放进 `verifying` 门禁，不信口头汇报。
- **短板**：方案里提到了 `Effect` 和确定性校验，但还没有把“用内存/虚拟时钟测试波次冲突降级、15 秒检索超时降级、聚焦卡片 `1/N` 切换与幂等重入”写进最小验证集。
### 二、最关键的 4 项补漏建议（建议直接并入方案）

- **补 1：定死 verifying 回炉上限与取消级联**。建议单子任务 `verifying` 失败自动回炉上限设为 `2` 次，超限置 `failed` 并附带最近一次失败日志引用；父线取消时默认级联取消未达终态的子任务并清理待决聚焦卡片。
- **补 2：明确 Wave 间契约传递**。每个子任务结束落盘 `result.json` 时，显式输出 `exposedContracts / changedSymbols / notesForDownstream`，下一 Wave 的 `dispatchSubtask` 自动把上游产出摘要拼进下游 `contextRefs`，保证串行接棒不丢真值。
- **补 3：补齐红线拦截规则**。把“工作区默认开放”落成具体规则：工作区内文件读写与常规构建/单测放行；超出工作区路径、破坏性 Git/数据库/删档命令、或显式声明的高风险外部调用，直接拦截并转入审批卡。
- **补 4：波次汇合（Join）规则明确化**。子代理答完立即唤醒的是**该子代理本身**继续干活；**父代理**则默认等当前 Wave 全部进入终态（或出现不可恢复 `failed` / 关键拒绝）后再收口唤醒，避免父代理被零碎进度频繁打断。
### 三、总体评价

这套编排方案已经具备**很强的工程辨识度与落地可行性**：核心不是炫技式的“全自动多 Agent 群聊”，而是**用单循环控规划、用 Wave 契约管执行、用抽屉与聚焦卡片管注意力、用确定性门禁管质量**。把上面这 4 处边界与熔断条件补齐后，就可以直接进入 `Effect` 服务与前后端契约实现阶段。

---

## 用户 7

##### 你说 使用grill-with-me，依次讨论

使用grill-with-me，依次讨论

---

## AI 7

###### Gemini 说

好，我们用 **Grill Me（逐个深挖拷问、一次只死磕一个未决设计点、不堆问题墙）** 的方式，沿着 **Workloom 编排架构** 最关键的几个未决边界逐一推进。

每个问题我会给出**我目前倾向的推荐选项（含理由）**，你直接拍板选哪个、或者给你的修正意见，我们立刻收敛定稿再进下一题。

### 第 1 题（先定源头与波次调度）：Wave 1 结束后，怎么把真实接口变化传给 Wave 2？

现在 Wave 1（比如改共享契约/Schema）跑完通过 `verifying`，Wave 2（后端/前端并行实现）要启动。如果只给 Wave 2 最初冻结的静态 `plan.md`，Wave 1 实际落地时微调过的类型名、字段或导出路径，Wave 2 就可能对不上。

我倾向的方案是 **A**：

- **A（结构化契约回填 + 代码切片指针）**：Wave 1 子任务结束落盘 `result.json` 时，强制输出 `exposedContracts`（新增/修改的导出类型、接口签名与文件路径）；编排层在派生 Wave 2 时，自动把上游 `result.json` 里的 `exposedContracts` 注入下游的 `contextRefs`，让 Wave 2 直接读真实落地的文件，而不是只信计划书。
- **B（只传摘要文本）**：只把 Wave 1 的 `&lt;=200 字` 总结拼进 Wave 2 提示词，不强制提取导出契约，靠 Wave 2 自己去搜代码。
- **C（父代理中转改写）**：每个 Wave 结束都先唤醒父代理重写一次下游任务描述，再发 Wave 2。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 8

##### 你说 不是应该维护到plan中吗，避免多个入口？

不是应该维护到plan中吗，避免多个入口？

---

## AI 8

###### Gemini 说

抓到核心痛点了——**“单一真相源（Single Source of Truth），别搞出多个地方各自维护一份状态”**。如果既有 `plan.md` / `manifest.json`，又搞出 `result.json` 里的 `exposedContracts` 再额外拼一套上下文，确实容易出现“计划写了一套、产出写了一套、下游到底看哪套”的多头维护与漂移。

顺着你的反问，我们把 **第 1 题（Wave 间真实契约与状态回填）** 收敛一下：

- **做法（回写同一份 plan 契约 + 原子追加“已落地契约/变更记录”段或字段）**：不另造平行契约文件，Wave 1 结束后，由编排层把实际落地的导出类型/路径/约束**回写更新到同一份 plan（或 manifest）的已落地契约区**，Wave 2 依然只读这一份计划真源。
- **代价与注意点**：改写同一份计划文件时必须走编排层串行写入/事务锁，不能让多个并行子代理同时直接乱改同一个 `plan` 文件；同时要区分“原始计划预期”和“实际已落地接口”，避免覆盖掉原始目标。
这个“单一 `plan` 真源回写”的收敛方式你认可吗？如果认可，我们就进 **第 2 题**：当子任务跑 `verifying` 没通过时，**自动带报错回炉修正的硬上限设几次，超限后直接 failed 还是先挂起等人工决策**？

---

## 用户 9

##### 你说 第二个

第二个

---

## AI 9

###### Gemini 说

### 第 2 题：verifying 失败后，自动回炉修正的上限与超限处理

当子任务跑 `verifying`（`tsc`、Lint/`@shadcn/lint`、单测、Playwright/Storybook 校验等）没通过时，如果无限制回炉，很容易在同一个报错上反复试错、把 Token 烧干还没改对。

我倾向的方案是 **A**：

- **A（最多自动回炉 2 次，超限先挂起等人工介入，不直接丢弃现场）**：第 1、2 次失败把具体报错和失败命令回传给该子代理自动修；若第 2 次仍未过门禁，切入 `awaiting_user`（主对话框聚焦卡片），给出“再试 1 次 / 接管或改方案 / 标记失败收工”三个选项，保留当前代码与报错现场，不盲目继续烧 Token。
- **B（最多自动回炉 2 次，超限直接置为 failed 并唤醒父代理）**：超限立刻打上 `failed` 终态，由父代理决定是拆小任务重跑还是跳过。
- **C（只允许自动回炉 1 次，不过就立刻交出控制权）**：更省 Token，但偶发环境或类型小错少一次修正机会。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 10

##### 你说 A

A

---

## AI 10

###### Gemini 说

拍板定稿：**第 2 题选 A**——最多自动回炉 `2` 次，第 2 次仍未过门禁就进入 `awaiting_user` 推主对话框聚焦卡片（保留现场，提供“再试 1 次 / 接管或改方案 / 标记失败收工”），不丢弃当前工作现场、也不让报错循环烧干额度。

### 第 3 题：父线程取消或重规划时，正在跑或正在等答复的子代理怎么处理？

比如主/父代理正在推进某个 Wave，你突然在主对话框点了停止/取消，或者让父代理改方案重来。这时候可能有子代理还在 `running`，也可能卡在 `preparing_question` 或 `awaiting_user`（主对话框聚焦卡片里还有未答问题）。

我倾向的方案是 **A**：

- **A（级联取消未达终态的子任务 + 清理其待决聚焦卡片，保留已完成的产物）**：父线取消时，编排层自动向该父线程下所有非终态子任务发送取消信号（`running` / `verifying` / `retry_pending` 终止执行并置 `cancelled`；`preparing_question` / `awaiting_user` 置 `cancelled` 并自动撤回对应的聚焦卡片），但**保留已经 completed 的子任务及其落盘产物**，供父代理重规划时复用。
- **B（只取消 running 的子任务，保留 awaiting_user 聚焦卡片让你继续答完）**：哪怕父线取消了，也把已经弹出来的聚焦卡片留着让你答完再决定。
- **C（全部强杀并清空本次波次所有中间产物）**：不管是否已完成，统统作废并清理干净。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 11

##### 你说 A

A

---

## AI 11

###### Gemini 说

拍板定稿：**第 3 题选 A**——父线程取消或重规划时，级联取消所有非终态子任务、自动撤回其待决的聚焦提问卡片，但保留已 `completed` 的子任务与落盘产物，方便后续复用或重规划。

### 第 4 题：同 Wave 内有多个子任务提问（形成 1 / N 聚焦卡片）时，卡片排序与“父代理汇合唤醒”怎么定？

比如 Wave 2 里 3 个子任务并行，结果 `sub-2` 和 `sub-3` 相继卡住弹出了聚焦卡片（变成 `1 / 2`）。你先答完 `sub-2` 的第 1 题，它立刻唤醒继续跑，但 `sub-3` 还在等答复、`sub-1` 还在写代码。这时候：

1. 聚焦卡片 `1 / N` 按什么顺序排？（先到先得、按卡住的阻塞影响度，还是按 Wave/子任务顺序？）
2. 父代理什么时候才被正式汇合唤醒？（等当前 Wave 全部到达终态，还是只要出现 `verifying` 超限挂起 / 关键拒绝就立刻唤醒？）
我倾向的方案是 **A**：

- **A（排序：卡主线/阻塞度优先 -&gt; 先到先得；父代理唤醒：等本 Wave 全员终态或关键失败/拒绝再汇合唤醒）**：`sub-2` 回答完立刻自己恢复 `running`，不卡它；聚焦卡片按阻塞度与到达时间排序，支持切题或跳过；父代理保持安静，等本 Wave 全部进入终态（`completed` / `failed` / `cancelled`），或出现明确拒绝/关键失败需要改方案时，再一次性把整波结果汇总唤醒父代理，避免父代理被零碎进度频繁打断。
- **B（先到先得纯 FIFO + 每完成一个子任务就唤醒父代理一次）**：子任务一结束就立刻唤醒父代理报喜/报忧，响应最快，但并发多时父代理会被反复拉起、上下文容易碎片化。
- **C（先到先得纯 FIFO + 必须把 1 / N 全部答完才允许唤醒任何子任务）**：所有问题集中攒齐，逐一答完后再统一放行所有子任务。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 12

##### 你说 A

A

---

## AI 12

###### Gemini 说

拍板定稿：**第 4 题选 A**——聚焦卡片 `1 / N` 按阻塞关键路径程度优先、同级按到达先后排序，支持切题/跳过且逐题提交后立即唤醒对应子代理；父代理则等本 Wave 全员终态，或在出现关键拒绝/不可恢复失败需调整方案时再一次性汇合唤醒。

### 第 5 题：权限“默认开放 + 子代理继承”下，哪类操作必须触发硬红线拦截，拦截后走哪里？

工作区内文件读写、常规构建、单测默认放行且子代理继承（只缩不扩）。但总有一些操作不能默认放行，否则后果难收拾。

我倾向的方案是 **A**：

- **A（仅拦截“工作区外路径写入/删除、破坏性 Git/数据库/删档命令、高危外部副作用”三类硬红线，直接推主对话框聚焦卡片审批）**：不搞繁琐的常规命令逐条确认；一旦命中这三类硬红线，立刻挂起该子任务并推主对话框聚焦卡片（标明风险等级与目标路径/命令），给你 `仅本次允许 / 拒绝并说明原因` 选项，拒绝后立即唤醒子代理按新约束改道。
- **B（在硬红线之外，把“外部网络请求/依赖安装/跨目录修改”也列为拦截项）**：把关更严，适合对外部副作用更敏感的场景，但可能增加中途打断次数。
- **C（只靠 Prompt 约束禁令，不在执行器/工具层做硬拦截）**：最省事、零弹窗，但模型偶尔越界时全靠事后 Diff 发现或回滚。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 13

##### 你说 A

A

---

## AI 13

###### Gemini 说

拍板定稿：**第 5 题选 A**——仅拦截“工作区外路径写入/删除、破坏性 Git/数据库/删档命令、高危外部副作用”三类硬红线，直接推主对话框聚焦卡片审批（`仅本次允许 / 拒绝并说明原因`），拒绝后立即唤醒子代理按新约束改道。

### 第 6 题：编排器自身的自动化测试与验证闭环，第一优先级测哪几条？

既然用 `Effect` 写控制面、并有确定性校验与 `TestLayer` 思路，编排层自身不可能全靠人工点抽屉、点聚焦卡片去试错。但要把全链路写满测试前期成本太高。

我倾向的方案是 **A**：

- **A（先锁死 4 条核心自动化用例：Wave 冲突自动串行、verifying 2 次回炉后挂起聚焦卡、父取消级联并保已完成产物、聚焦卡 1/N 逐题提交与防重复版本号校验）**：用内存/回放仓储与可控时钟跑通这 4 条最小闭环，覆盖最容易出并发 Bug 和状态错乱的边界，其余细枝末节随功能迭代补齐。
- **B（先只测波次调度器和状态机纯流转，UI 聚焦区与交互唤醒暂靠手动联调）**：最快出骨架，但多子任务并发提问与版本校验的竞态容易留到后期才暴露。
- **C（一上来就把全量状态、超时降级、只读检索子代理、权限红线和 UI 场景全部纳入自动化套件）**：覆盖最全，但前期搭 Fixture 和 Mock 的耗时最长。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 14

##### 你说 分析codeg，T3，pi extention 的典型案例

分析codeg，T3，pi extention 的典型案例

---

## AI 14

###### Gemini 说

把 **Codeg**、**T3 Code** 和 **Pi Extension** 放在一起对比，本质上是在看多 Agent 编排演进中的**三种典型工程流派**：

- **Codeg**：偏“产品化多 Agent 协同工作流 / 团队分工流水线”的代表——把规划、拆解、编码、审阅固化成开箱即用的标准化链路。
- **T3 Code**：偏“本地跨 Harness / 多 Provider 线程与工作区控制面”的代表——重点解决多个现成 Agent 进程怎么隔离目录、怎么切模型/Provider、怎么跨端接管。
- **Pi Extension**：偏“极简确定性底座 + 可编程扩展状态机”的代表——把核心做薄，用 TypeScript Extension 按需定制任务图、角色委派、磁盘状态机与防失控熔断。
下面逐个拆解它们的**典型案例、核心设计逻辑、优缺点**，以及它们对 **Workloom** 刚拍板的设计有什么参考价值。

### 一、Codeg 典型案例：标准化角色流水线与产品化协同

#### 1. 典型运行场景

用户提出一个完整需求（如新增业务模块或重构页面）后，系统不是直接让单个模型盲写，而是按预设协同链路推进：

- **需求梳理 / 任务拆解**：先生成结构化任务列表与步骤说明，明确改动范围。
- **编码执行与修改预览**：按步骤执行文件修改，提供集中式代码变更（Diff）与文件树预览。
- **审阅 / 校验收口**：在交付前跑检查或做审阅对照，确认满足目标后再合并。
#### 2. 核心设计思路与取舍

- **优点（强项）**：开箱即用，心智模型直观，非重度折腾型开发者也能快速跑通“规划 -&gt; 执行 -&gt; 审阅”的完整闭环；交互界面与任务流绑定紧密。
- **局限（短板）**：工作流和角色抽象相对固定，一旦遇到复杂跨模块依赖（需要动态调整串并行）、自定义确定性门禁（如特定的 `@shadcn/lint` 或 Storybook 断言），或者需要深度介入底层上下文裁剪时，灵活度往往受限于平台预设管道。
### 二、T3 Code 典型案例：多 Harness 控制面 + Worktree 并行调度

#### 1. 典型运行场景

开发者在本地仓库同时推进两三个独立需求，或者在一个主线程里把探索/局部修改委派给子线程：

- **Worktree 隔离并行**：为不同 Thread 分配独立 Git Worktree，在主线程之外派发 `delegate_task` 子线程各自修改代码，避免多路同时写盘把工作区改花。
- **跨 Provider 热切换与跨端恢复**：同一个 Thread 写到一半（比如规划用 Claude、写细节切 Codex 或 Pi），按 Token 预算裁剪历史并附带回溯引用继续执行；服务端（`apps/server`）持久化进程与队列，切到手机或另一台电脑仍能接管。
#### 2. 核心设计思路与取舍

- **优点（强项）**：把“环境、进程、Worktree、多端状态真源”收拢到统一控制面，兼容多种底层 CLI/Agent Harness，多任务并行和断线恢复体验扎实。
- **局限（短板）**：**子任务交互裸透传**：子线程遇到提问或权限请求时，前端展示缺少强归属锚点与选项整理，并发一多容易分不清“哪个子代理在问什么”。**初始上下文偏重**：编排原语与全量模型清单容易直接占掉初始窗口，不够懒加载。**偏重调度而非业务门禁**：管住了“谁在哪跑”，但对具体工程的领域知识注入和自动化验证回炉卡点管得较轻。
### 三、Pi Extension 典型案例：极简核心 + 可编程编排状态机

Pi 本体刻意保持极小工具核心，把编排能力全部交给用户或社区编写的 TypeScript Extension，社区里沉淀出三类代表性案例：

#### 1. 案例 A：任务图 + 澄清闭环型（如 pi-orchestration）

- **做法**：由编排模型把大目标拆成只改 1～2 个文件的小任务；子 Agent 执行时若缺信息，写入 `clarification.json` 并挂起等待用户回答后再恢复；内置**循环检测**（连续重复工具调用周期直接发 `SIGTERM` 终止）、空闲超时与最大 Turn 上限防死循环。
#### 2. 案例 B：外部文件状态机 + 独立校验型（如 pi-orch-extension）

- **做法**：将 `plan.json`、`features.json`、`validation-contract.md`、`guidelines.md`、`state.json` 全部外化到磁盘；由 `worker` 写代码、`validator` 在**完全干净的上下文**里对照验收契约独立打分校验，避免“自己改代码、自己吹通过”。
#### 3. 案例 C：去中心化点对点协作（如 comms / comms net）

- **做法**：不设死板“总管—打工人”树形层级，让多个 Pi 实例通过 Unix socket / 本地消息通道互发状态与指令，适合探索性、扁平协作场景。
#### 4. 核心设计思路与取舍

- **优点（强项）**：控制力极强——状态外化到文件、独立上下文校验、死循环 `SIGTERM` 熔断、澄清文件暂停/恢复都能精准写进代码；上下文极其干净，不会被无关工具 Schema 撑爆。
- **局限（短板）**：偏终端极客风，默认缺乏统一的多工作台可视化界面（如全局右侧进度抽屉、主对话框 `1/N` 聚焦决策卡片），且不同 Extension 之间规范碎片化，需要自己拼装体验。
### 四、横向对比总表

| 维度 | Codeg | T3 Code | Pi Extension |
| ---- | ---- | ---- | ---- |
| **核心抽象** | 预设角色与协同流水线 | 跨 Harness 线程、Worktree 与控制面 | 极简底座 + 代码级扩展状态机 |
| **状态与交接载体** | 平台内置任务流与 Diff 视图 | 服务端持久化会话/队列 + 有界跨切交接 | 磁盘结构化契约文件（plan.json / state.json 等） |
| **并发与隔离** | 按既定步骤推进，偏单线/固定分工 | 多 Thread + Git Worktree 物理隔离 | 依 Extension 而定（小粒度切片 / 对等通信） |
| **人工介入与交互** | 阶段性确认与 Diff 审阅 | 直接透传子线程询问/审批，缺归属聚合 | 写 clarification.json 暂停或终端接管 |
| **防失控与验收** | 依赖固定流程节点把关 | 权限边界、Fork 止损与人工接管 | 独立 fresh validator + 循环检测熔断 + 轮次上限 |

### 五、对 Workloom 已拍板方案的印证

对照这三家的典型案例，你前面通过 Grill Me 敲定的 **Workloom 方案** 恰好吸取了三者长处并避开了各自的坑：

1. **取 Pi Extension 之“真源外化 + 独立确定性门禁”**：只维护单一 `plan` 真源回写（避免多入口漂移），`verifying` 门禁自动跑校验且最多回炉 2 次、超限保留现场挂起聚焦卡片，解决了 Codeg 灵活性不足和 T3 缺乏业务级验证卡点的问题。
2. **取 T3 Code 之“控制面状态持久化 + 隔离调度”**：用 `TypeScript + Effect + SQLite` 管住 Wave 自动串并行（`dependsOn` + `targetPaths` 冲突降级）、父取消级联并保留已完成产物、以及工作区默认开放与权限继承（只拦三类硬红线）。
3. **补齐三家共同的交互短板**：把 **右侧抽屉盯进度** 和 **主对话框底部 1/N 聚焦卡片（带归属跳转、父代理优先整理选项、逐题提交立即唤醒）** 彻底分开，既保留了 Codeg 级别的开箱可用性，又消除了 T3 子线程裸提问的混乱感。

---

## 用户 15

##### 你说 分析codeg，T3，pi extention 源码中的编排的测试的典型案例

分析codeg，T3，pi extention 源码中的编排的测试的典型案例

---

## AI 15

###### Gemini 说

从源码与工程实践视角看 **T3 Code** 和 **Pi Extension**（以及外部同类工单/状态机编排器，如 Symphony 一类思路）的编排测试，核心做法都是“剥离真实模型调用、用 Fake Adapter / 内存或临时状态目录驱动真实编排状态机，把回归用例钉死在边界竞态与熔断规则上”。   
GitHub


下面按 **T3 Code**、**Pi Extension** 以及 **Codeg 类产品化编排** 拆解典型测试案例，并对照你刚定下来的 **Workloom** 规则。

### 一、T3 Code 编排测试的典型案例

T3 Code 服务端采用 `Effect` 体系与 `@effect/vitest` 组织编排层测试（如 `OrchestratorV2`、`ProviderTurnStartService`、`WireProjection.test.ts` 等），其典型测试手法是“真实编排器 + Fake Provider Adapter + 状态库/投影断言”：   
sigit.si


1. **上下文交接预算与“未启动即中断（defer_start + interrupt）”回归测试**
- **场景**：在 Codex 线程上下文占用已超过阈值（例如窗口使用率过 75%）时，派发一条 `defer_start` 模式的 Run，在 Provider 真正启动前执行 `interrupt`，随后再发送 `"Continue"` 恢复。
- **测什么**：验证编排器在“从未真正触达底层 Provider 的中断 Run”上如何计算交接重放预算、SQLite 状态如何落盘、以及后续消息是否会因为误算历史重放而卡死报上下文不足（`ContextHandoffBudgetError`）。
- **价值**：这种边界极难靠手工点界面稳定复现，必须用确定性集成测试锁死状态回放与预算计算。
2. **跨 Provider 切换、队列与投影（WireProjection）测试**
- **场景**：模拟同一线程切换底层 Provider/模型、消息入队/插队/重启后队列挂起与恢复、Fork 分支合并，以及服务端状态向前端推送契约的映射。   GitHub
- **测什么**：验证状态变更后投影结构是否完整、幂等键与状态流转是否一致，避免底层适配器事件乱序把 UI 状态搞崩。
### 二、Pi Extension 编排测试的典型案例

Pi 生态（如 `pi-orchestration` 与大型扩展仓库的 Vitest 体系）围绕“磁盘状态文件、循环熔断、澄清闭环与测试隔离”构建了非常硬核的用例：

1. **子 Agent 循环检测（LoopDetector）与熔断测试**
- **场景**：向子 Agent 事件流喂入连续重复的 `message_end` / `tool_call` 签名（排除 `tool_result` 避免顺序读文件误报）。
- **测什么**：当 1～3 步短循环重复达到阈值（如 >=5 次）时，是否触发 `SIGTERM` 终止子进程并将任务标记失败；以及正常连续读文件的 `tool_result` 是否不会被误杀。   GitHub
2. **澄清暂停/恢复与澄清次数上限熔断测试**
- **场景**：子 Agent 写入 `clarification.json` 进入等待澄清状态，注入用户回答后调用恢复逻辑继续执行；同时测试连续提问超过上限（如第 6 次）时的自动失败与审计记录（`clarificationHistory`）。
- **测什么**：状态暂停/恢复是否不丢上下文、回答是否正确注入、超限是否果断终止而不是无限追问。
3. **大型扩展套件的隔离与冷热缓存性能/回归测试**
- **场景**：在多包扩展仓库中，分离“构建/类型检查门禁”与“Vitest 子进程运行”，保留字节码/转换缓存并隔离 Worker 堆状态，记录包级与文件级耗时及峰值内存。   Pi.dev
- **测什么**：既防功能回归，又防模块顶层副作用或重型 Import 拖垮测试吞吐。
### 三、Codeg（及同类产品化编排流）的测试侧重点

面向产品化协同流（规划 -&gt; 拆解 -&gt; 执行 -&gt; 审阅/校验）的编排测试，重点通常落在**阶段契约与状态跃迁的端到端确定性**上：

1. **阶段门禁与状态跃迁测试**：验证“计划未确认前不进入执行”、“执行中遇阻转入待确认/审阅”、“校验未通过不进入可交付状态”等状态机守卫是否严密，防止跳过前置步骤直接落盘。
2. **变更集与验收契约对照测试**：用固定 Fixture 仓库模拟文件改动与检查结果，断言最终产出的变更范围、摘要与检查状态是否与任务目标一致。
### 四、直接映射到 Workloom 的测试落地建议

对照这几类典型案例，结合你刚定下来的 **Workloom** 规则，建议直接写 4 组高性价比的 `Effect` + Vitest 自动化测试：

1. **Wave 调度与路径冲突降级用例**：输入含 `dependsOn` 与重叠 `targetPaths` 的 3～5 模块任务图，断言同层冲突任务自动顺延到下一波次，无依赖且路径隔离任务同波次并发。
2. **verifying 2 次回炉与第 3 次挂起聚焦卡用例**：Mock 校验命令前两次返回失败、第三次仍失败，断言自动回炉 `2` 次后进入 `awaiting_user` 推送聚焦卡片并保留工作现场，而非无限循环或直接丢弃变更。
3. **父取消级联与已完成产物保留用例**：在 Wave 执行中途触发父线程取消，断言非终态子任务被取消、待决聚焦卡片被撤回，而已 `completed` 的子任务与产物依然保留。
4. **聚焦卡片 1/N 逐题唤醒与版本号防重提交用例**：多子任务同时阻塞生成 `1/N` 卡片，断言按阻塞度/到达序排列、提交第 1 题立刻唤醒对应子代理并切题，旧 `version` 或重复提交被幂等拦截。

---

## 用户 16

##### 你说 还有什么吗？ 对于第 6 题：编排器自身的自动化测试与验证闭环，第一优先级测哪几条？
既然用 Effect 写控制面、并有确定性校验与 TestLayer 思路，编排层自身不可能全靠人工点抽屉、点聚焦…

还有什么吗？ 对于第 6 题：编排器自身的自动化测试与验证闭环，第一优先级测哪几条？

既然用 Effect 写控制面、并有确定性校验与 TestLayer 思路，编排层自身不可能全靠人工点抽屉、点聚焦卡片去试错。但要把全链路写满测试前期成本太高。

我倾向的方案是 A：

- A（先锁死 4 条核心自动化用例：Wave 冲突自动串行、verifying 2 次回炉后挂起聚焦卡、父取消级联并保已完成产物、聚焦卡 1/N 逐题提交与防重复版本号校验）：用内存/回放仓储与可控时钟跑通这 4 条最小闭环，覆盖最容易出并发 Bug 和状态错乱的边界，其余细枝末节随功能迭代补齐。
- B（先只测波次调度器和状态机纯流转，UI 聚焦区与交互唤醒暂靠手动联调）：最快出骨架，但多子任务并发提问与版本校验的竞态容易留到后期才暴露。
- C（一上来就把全量状态、超时降级、只读检索子代理、权限红线和 UI 场景全部纳入自动化套件）：覆盖最全，但前期搭 Fixture 和 Mock 的耗时最长。




如何构建原则和用例 ？

---

## AI 16

###### Gemini 说

在 **A 方案（4 条核心闭环）** 的基础上，结合前面第 1～5 题拍板的规则，还有 **2 个极低成本、极高收益的边界** 建议顺手补进第一优先级：

1. **单一 plan 真源回写的串行锁**：第 1 题定下了“Wave 结束后回写同一份 `plan`”。如果 Wave 2 里两个并行子任务同时结束，必须测**回写不会互相覆盖**，且 Wave 3 读到的是包含两者契约的最新 `plan`。
2. **15 秒检索超时降级**：用 `Effect` 的虚拟时钟（`TestClock`）测超时几乎零成本（0 毫秒跑完 15 秒），却能防住“检索子代理卡死导致聚焦卡片永远弹不出来”的致命体验 Bug。
## 一、编排器测试的 4 条构建原则（Effect 体系）

1. **只替边缘，不 Mock 状态机内部**：用 `Effect` 的 `Layer` 替换底层外部依赖（`FakeAgentAdapter`、`InMemorySqliteRepo`、`FakeCommandRunner`、`TestClock`），但**调度器、状态机、Wave 算法、事件投影全部跑真实代码**。
2. **用 Deferred 控并发，严禁 setTimeout**：测“父取消级联”或“多子任务同时提问”时，用 `Effect.Deferred` 精确卡住某个子任务的 Fiber，等测试脚本触发取消或提交答案后再放行，做到 **100% 确定性、零 Flaky**。
3. **用 TestClock 测所有时间边界**：超时降级（15s）、心跳超时、重试退避全部交由 `TestClock.adjust("15 seconds")` 推进，整套编排单测控制在 **1 秒内跑完**。
4. **“持久化状态 + UI 投影”双断言**：每条用例既断言 SQLite/内存里的 `SubtaskState`，也断言投影给前端的 `DrawerState` 与 `FocusedCardQueue`。这样不用起 Playwright 就能把“抽屉状态与聚焦卡片不同步”的 Bug 拦在底层。
## 二、核心用例矩阵（Given / When / Then）

| 用例编号 | 对应规则 | Given（前置构造） | When（触发动作） | Then（核心断言） |
| ---- | ---- | ---- | ---- | ---- |
| **TC-01** | Wave 冲突自动串行 | 4 个任务：T1 无依赖；T2/T3 依赖 T1 且 targetPaths 重叠；T4 依赖 T1 且路径隔离 | 调用 buildExecutionWaves 并运行调度器 | 划分为 [T1] -&gt; [T2, T4] -&gt; [T3]（T2/T4 并行，T3 自动顺延）；T1 结束后 plan 契约回写成功且被 T2/T4 读到 |
| **TC-02** | verifying 2 次回炉 + 挂起聚焦卡 | Fake 校验器前 3 次均返回 tsc 报错；Fake 子代理每次都产出修改 | 派发单个子任务跑完编码进入 verifying | 自动回炉 **2 次**（共跑 3 次校验）；第 3 次失败后状态停在 awaiting_user、保留当前 Diff，主对话框聚焦区推入含“再试1次/改方案/标失败”的卡片 |
| **TC-03** | 父取消级联 + 保已完成产物 | Wave 2 中 T2 已 completed 落盘，T3 处于 running（Deferred 卡住），T4 处于 awaiting_user | 触发 cancelParentThread(parentId) | T3、T4 状态均变 cancelled；T4 的聚焦卡片被自动撤回；**T2 保持 completed 且落盘产物未被清理** |
| **TC-04** | 聚焦卡 1/N 排序 + 逐题唤醒 + 版本防重 | T2（卡主线）与 T3 同时抛出提问，均进入 awaiting_user | 先提交 T2 的答案（version: 1）；再故意重复提交一次 T2（version: 1） | 队列排序 T2 在 T3 前；首次提交后 **T2 立刻恢复 running**、聚焦区切到 T3；重复提交被乐观锁拒绝（VersionConflictError），不重复唤醒 |
| **TC-05** *(补)* | 15s 检索超时降级 | Fake 检索子代理永远挂起（Effect.never） | 子任务抛出问题进入 preparing_question，调用 TestClock.adjust("15 seconds") | 状态自动切入 awaiting_user，聚焦卡片正常弹出并附带降级提示与原始问题，不阻塞主链路 |
| **TC-06** *(补)* | 权限红线硬拦截 | 子代理尝试写入工作区外路径（如 /etc/hosts）或执行 git push --force | 执行器拦截工具调用 | 工具调用未实际执行；子任务挂起并推红线审批聚焦卡；用户选“拒绝”后子代理立刻被唤醒并收到拒绝原因 |

## 三、@effect/vitest 落地骨架示例（以 TC-02 为例）

用极薄的 `TestLayer` 就能把真实编排器跑起来，不需要搭复杂的 Mock 框架：

```TypeScript
TypeScriptimport { it, expect } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

it.effect("TC-02: verifying 失败 2 次自动回炉，第 3 次挂起并推送聚焦卡片", () =&gt;
  Effect.gen(function* () {
    const verifyCount = yield* Ref.make(0);

    // 1. 构造可控的校验器 Fake：前 3 次全部失败
    const FakeVerifierLayer = Layer.succeed(VerifierService, {
      run: () =&gt;
        Ref.updateAndGet(verifyCount, (n) =&gt; n + 1).pipe(
          Effect.map((attempt) =&gt; ({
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
    expect(focusedCards[0].options.map((o) =&gt; o.id)).toEqual([
      "retry_once",
      "adjust_plan",
      "mark_failed"
    ]);
  }).pipe(Effect.provide(WorkloomOrchestratorTestLayer))
);

```
这套 6 条用例跑通后，**编排层的状态机、Wave 调度、聚焦卡片队列、超时降级和红线拦截**就全部有了回归护城河；前端右侧抽屉与聚焦卡片 UI 只需要消费相同的投影契约，在 Storybook 里挂 3～4 个固定状态场景（运行中、整理选项中、`1/3` 待答复、校验失败挂起）即可完成全链路闭环。

---

## 用户 17

##### 你说 测试的核心原则是什么？ codeg，T3，pi extention 源码中的测试是如何构建的？ 

如何满足 workloom的codeg，T3，pi extention 源码中

测试的核心原则是什么？ codeg，T3，pi extention 源码中的测试是如何构建的？ 



如何满足 workloom的codeg，T3，pi extention 源码中

---

## AI 17

###### Gemini 说
你已让系统停止这条回答

---

## 用户 18

##### 你说 测试的核心原则是什么？ codeg，T3，pi extention 源码中的测试是如何构建的？



如何满足 workloom的编排器自身的自动化测试与验证闭环

测试的核心原则是什么？ codeg，T3，pi extention 源码中的测试是如何构建的？







如何满足 workloom的编排器自身的自动化测试与验证闭环

---

## AI 18

###### Gemini 说

### 一、编排器测试的 4 条核心原则

多 Agent 编排器的测试难点不在“模型写得对不对”，而在**并发竞态、状态漂移、异常熔断和人机交互时序**。所有靠谱的编排测试都遵循 4 条铁律：

1. **边缘替身，内核跑真（Fake Edges, Real Core）**：绝不在编排测试里调真实 LLM API。只用替身替换外部边缘（模型适配器、命令执行器、时钟），但**状态机、Wave 调度器、权限拦截器、持久化仓储与前端投影逻辑必须全部跑真实代码**。
2. **零 sleep 确定性并发（Zero-Sleep Concurrency）**：严禁使用 `setTimeout` 等待异步完成。所有超时、重试退避用虚拟时钟（`TestClock`）**瞬间推进；所有并发竞态（如“执行中途取消”、“双子任务同时提问”）用**同步原语（`Deferred` / Barrier）精确卡点，做到 100% 可复现、零偶发失败（Flaky）。
3. **存储与投影双断言（State + Projection Dual Assertion）**：每次状态跃迁，同时断言**底层持久化状态**（SQLite / 磁盘契约）和**前端消费的视图投影**（抽屉进度、聚焦卡片队列），在无头单测阶段就消灭“后端状态变了、前端卡片没撤回”的错位 Bug。
4. **故障与边界优先（Failure-First Regression）**：主流程跑通只是底线，编排器 90% 的线上事故出在边界——半路取消、重复点击提交、校验死循环、工具调用超时、并行写同一份计划文件。测试用例必须优先锁死这些失败路径。
### 二、Codeg、T3 Code、Pi Extension 源码中的测试构建方式

三者在测试架构上的差异，直接反映了它们各自的编排重心：

| 项目 | 核心测试栈 | 替身与夹具（Fixture）构建方式 | 重点锁死的测试场景 |
| ---- | ---- | ---- | ---- |
| **T3 Code** | Effect + @effect/vitest | 用 Layer 注入 FakeProviderAdapter + 内存/临时 SQLite，直接驱动真实的 OrchestratorV2 与 WireProjection | 跨 Provider 切换、上下文交接预算回归（如 defer_start 未启动即 interrupt 后的重放计算）、消息队列挂起/恢复、服务端到前端的投影一致性 |
| **Pi Extension** | Vitest + 临时目录 Fixture | 向扩展注入脚本化的事件流（tool_call / message_end / tool_result），读写临时磁盘上的 state.json / clarification.json | 循环检测器（LoopDetector）连续重复调用触发 SIGTERM 熔断、正常顺序读文件不误杀、澄清文件暂停/恢复与最大追问次数上限、Worker 进程隔离与冷热缓存性能 |
| **Codeg 类产品流** | 阶段状态机单测 + 仓库 Fixture | 构造固定目录结构的微型 Git 仓库 Fixture，模拟“规划 -&gt; 拆解 -&gt; 修改 -&gt; 审阅”各阶段输入输出 | 阶段门禁守卫（未确认计划禁止进入执行、未过校验禁止交付）、Diff 变更范围与目标契约的一致性、前端工作流视图的状态同步 |

**共性结论**：三者都不靠人工点界面测编排，而是把“模型输出”抽象成可脚本化回放的事件流，把“磁盘/数据库”抽象成可瞬间重置的临时夹具。

### 三、如何构建 Workloom 编排器的自动化测试与验证闭环

结合 Workloom 现有的技术栈（`TypeScript` + `Effect` + `SQLite` + `Storybook` + `Playwright` + `@shadcn/lint`），最稳的落地方式是搭一座**三层确定性验证闭环**，让编排器自身和它驱动的 UI 都能被自动化门禁锁死：

#### 第 1 层：编排内核确定性单测（@effect/vitest + TestLayer，目标 &lt; 1 秒）

用 `Effect` 的 `Layer` 拼出 `WorkloomOrchestratorTestLayer`，直接运行真实的 Wave 调度器、状态机、权限拦截器与投影服务：

- **依赖替换清单**：`FakeAgentAdapter`：支持按 `taskId` 编排脚本（例如：先产出 Diff -&gt; 卡在 `Deferred` 等取消信号 / 抛出 `RawQuestionEvent` / 尝试越界写 `/etc/hosts`）。`FakeCommandRunner`：按调用次数返回预设的校验结果（例如前 3 次返回 `tsc` 失败，测 2 次自动回炉 + 第 3 次挂起聚焦卡）。`InMemoryRepo` + `TestClock`：零 I/O 跑状态流转，用 `TestClock.adjust("15 seconds")` 0 毫秒测完检索超时降级。
- **必测的 6 条核心红线用例**：**Wave 冲突自动串行**：`targetPaths` 重叠自动顺延波次，无冲突同波并发。**verifying 2 次回炉 + 第 3 次挂起**：自动修 2 次，第 3 次失败保留现场并推聚焦卡片。**父取消级联 + 保已完成产物**：非终态子任务置 `cancelled`、撤回待决聚焦卡，已 `completed` 产物不动。**聚焦卡 1/N 排序 + 逐题唤醒 + version 防重**：按阻塞度排序，提交即唤醒对应子代理，旧版本号重复提交返回 `VersionConflictError`。**15 秒检索超时降级**：检索子代理挂起时，`TestClock` 推进 15 秒后自动降级透出原始问题卡片。**三类硬红线拦截**：工作区外写盘、破坏性 Git/DB 命令、高危外部副作用直接拦截转审批卡，拒绝后唤醒子代理改道。
#### 第 2 层：持久化与重启恢复集成测试（真实临时 SQLite + 临时 .handoff/ 目录，目标 2～5 秒）

专门测第 1 层内存替身覆盖不到的真实 I/O 边界：

- **单一 plan 真源回写锁**：Wave 2 两个并行子任务同时结束时，验证对同一份 `plan` 文件的串行锁回写不发生覆盖丢失，且 Wave 3 读到完整合并后的最新契约。
- **崩溃与重启续跑**：在子任务处于 `awaiting_user` 且聚焦卡片队列有 2 条未决请求时，销毁当前编排器实例并用同一份临时 SQLite 重建，断言状态、队列顺序与 `version` 乐观锁完全恢复。
#### 第 3 层：UI 投影与交互闭环验证（Storybook 固定状态 + ariaSnapshot）

不启动真实后端或模型，直接把第 1 层产出的标准投影数据（`DrawerState`、`FocusedQuestionCard[]`）喂给 Storybook 场景：

- **固定关键状态场景**：右侧抽屉（运行中 / 整理选项中 / 待答复 / 校验失败）+ 主对话框底部聚焦区（`1/3` 切换、点击子代理归属徽章联动抽屉、红线审批卡）。
- **确定性断言**：用 Playwright 的 `ariaSnapshot()` 验证按钮/选项/徽章的可访问性结构，叠加 `@shadcn/lint` 守住样式与组件规范。
#### 最终自动化闭环（本地提交 &amp; Agent 自检门禁）

```Plaintext
Plaintextpnpm tsc --noEmit &amp; lint (@shadcn/lint)
        │
        ▼
Layer 1: vitest (Effect TestLayer 6 条核心编排用例, &lt; 1s)
        │
        ▼
Layer 2: vitest (临时 SQLite + 单一 plan 锁 + 重启恢复, ~3s)
        │
        ▼
Layer 3: Storybook + ariaSnapshot (抽屉与 1/N 聚焦卡状态断言)

```
这套闭环跑通后，无论是你自己改编排代码，还是让 Workloom 的子代理去迭代 Workloom 自身，只要过不了这 4 步门禁就自动回炉，彻底告别“靠肉眼点界面祈祷并发不出 Bug”。

---

## 用户 19

##### 你说 基于原则设计核心测试用例， 先整理方向，再提供用例

基于原则设计核心测试用例， 先整理方向，再提供用例

---

## AI 19

###### Gemini 说

## 一、测试设计方向（5 大核心维度）

基于“边缘替身内核跑真、零 `sleep` 确定性并发、存储与投影双断言、故障边界优先”四条原则，Workloom 编排器的核心测试划分为 5 个互斥方向：

1. **调度与单一真源（Wave &amp; Plan Lock）**：验证 `dependsOn` 拓扑分层、`targetPaths` 重叠自动降级为串行，以及多路并发结束时回写同一份 `plan` 真源不发生覆盖丢失。
2. **状态机与熔断回炉（State Machine &amp; Breakers）**：验证 `verifying` 失败 2 次自动回炉、第 3 次挂起保留现场；验证 15 秒检索超时降级；验证终态（`completed` / `failed` / `cancelled`）不可逆、防重入唤醒。
3. **人机交互与并发竞态（HITL &amp; Idempotency）**：验证“父代理优先自解 -&gt; 聚焦卡片 `1/N` 排序 -&gt; 逐题提交立即唤醒子代理 -&gt; 波次汇合唤醒父代理”全链路，以及乐观锁 `version` 防重复提交。
4. **谱系取消与权限红线（Lineage &amp; Redlines）**：验证父线程取消时的级联终止、待决卡片撤回与已 `completed` 产物保留；验证三类硬红线（越界写盘、破坏性命令、高危外部副作用）的执行前硬拦截。
5. **持久化与崩溃恢复（Recovery &amp; Projection）**：脱离纯内存，用真实临时 SQLite 与 `.handoff/` 目录验证服务重启后状态机、聚焦卡片队列与 `version` 锁的完整恢复。
## 二、核心测试用例设计

### 方向 1：调度与单一 plan 真源

| 用例 ID | 场景与目标 | 构造与触发（Given / When） | 双断言与核心原语（Then） |
| ---- | ---- | ---- | ---- |
| **TC-01** | Wave 路径冲突自动串行 | 4 个任务：T1 无依赖；T2、T3 依赖 T1 且 targetPaths 重叠（如均含 packages/store）；T4 依赖 T1 且路径隔离。运行调度器。 | 调度器输出 [T1] -&gt; [T2, T4] -&gt; [T3]；抽屉投影显示 Wave 2 仅 T2、T4 并行 running，T3 保持 created 直到 T2 终态。 |
| **TC-02** | 并行结束回写 plan 防覆盖 | Wave 2 中 T2、T4 均用 Deferred 卡住，随后同时释放两者完成并触发回写同一份 plan 契约。 | 串行写入锁生效，最终 plan 完整包含 T2 与 T4 的导出契约无丢失；Wave 3 启动时 contextRefs 读到合并后的最新版本。 |
| **TC-03** | 循环依赖提前拦截 | 输入任务图包含 A dependsOn B 且 B dependsOn A。调用 buildExecutionWaves。 | 调度前直接返回 CyclicDependencyError，不创建任何子任务记录，不触发抽屉渲染。 |

### 方向 2：状态机、熔断与超时降级

| 用例 ID | 场景与目标 | 构造与触发（Given / When） | 双断言与核心原语（Then） |
| ---- | ---- | ---- | ---- |
| **TC-04** | verifying 2 次回炉 + 第 3 次挂起 | FakeCommandRunner 前 3 次均返回 tsc 报错；FakeAgentAdapter 每次均产出修改。派发单任务。 | 共执行 3 次校验（初跑 1 + 回炉 2）；第 3 次失败后状态落盘为 awaiting_user 且保留工作区 Diff；聚焦区推入含“再试1次 / 改方案 / 标失败”选项的卡片。 |
| **TC-05** | 15 秒检索超时自动降级 | 子任务抛出问题进入 preparing_question，只读检索子代理设为 Effect.never 模拟挂起；调用 TestClock.adjust("15 seconds")。 | 0 毫秒内触发超时降级：状态切入 awaiting_user，聚焦卡片正常弹出并附带降级提示与原始问题，不阻塞其他子任务。 |
| **TC-06** | 终态冻结与防重入唤醒 | 子任务 T1 已进入 completed；外部延迟到达一条针对 T1 的旧 RawQuestionEvent 或用户答复事件。 | 编排器拒绝状态回退（返回 TerminalStateError），SQLite 状态保持 completed，聚焦卡片队列不被污染。 |

### 方向 3：人机交互与并发竞态

| 用例 ID | 场景与目标 | 构造与触发（Given / When） | 双断言与核心原语（Then） |
| ---- | ---- | ---- | ---- |
| **TC-07** | 父代理优先自解（零打扰） | plan.md 中已明确约定接口字段命名；子任务抛出对应命名歧义问题。 | 父代理直接命中约束并调用 injectAnswerAndResume；子任务恢复 running，**不进入 awaiting_user，聚焦卡片队列始终为空**。 |
| **TC-08** | 聚焦卡 1/N 排序 + 逐题立即唤醒 + version 防重 | T2（卡主线，阻塞下游 2 个任务）与 T3（末端任务）同时进入 awaiting_user。先提交 T2 答案（version: 1），再故意用 version: 1 重复提交一次 T2。 | 队列排序 T2 排在 T3 之前；首次提交后 **T2 立即切回 running**、聚焦区自动切到 T3；重复提交被乐观锁拦截（VersionConflictError），T2 不被二次唤醒。 |
| **TC-09** | 波次汇合唤醒父代理 | Wave 2 有 T2、T4 两个并行子任务。T2 先完成，T4 仍被 Deferred 卡在 running；随后释放 T4 完成。 | T2 完成时父代理**保持静默**（唤醒计数为 0）；仅当 T4 也进入终态后，父代理被一次性唤醒，收到包含两者 &lt;=200 字摘要的汇合回执。 |

### 方向 4：谱系取消与权限红线

| 用例 ID | 场景与目标 | 构造与触发（Given / When） | 双断言与核心原语（Then） |
| ---- | ---- | ---- | ---- |
| **TC-10** | 父取消级联 + 保留已完成产物 | Wave 2 中 T2 已 completed 落盘，T3 卡在 running（Deferred），T4 处于 awaiting_user（有聚焦卡）。触发 cancelParentThread。 | T3、T4 均置为 cancelled；T4 的聚焦卡片从主对话框自动撤回；**T2 仍为 completed 且 .handoff/ 产物文件完好保留**。 |
| **TC-11** | 三类硬红线执行前拦截 | 子代理分别尝试：写入工作区外路径（/etc/hosts）、执行 git push --force、调用声明为高危的外部写接口。 | 工具层在执行前全部硬拦截（实际副作用计数为 0）；子任务挂起并推红线审批聚焦卡；用户选“拒绝并说明原因”后，子代理立刻唤醒并收到拒绝上下文。 |

### 方向 5：持久化与重启恢复（集成层）

| 用例 ID | 场景与目标 | 构造与触发（Given / When） | 双断言与核心原语（Then） |
| ---- | ---- | ---- | ---- |
| **TC-12** | 崩溃重启后状态与队列恢复 | 使用真实临时 SQLite，构造 T2 completed、T3 awaiting_user（version: 2）；销毁编排器实例并用同一 DB 文件重建。 | 重建后抽屉投影与聚焦卡片队列完整还原；对 T3 提交 version: 1 仍被拒绝，提交 version: 2 正常唤醒 T3 跑完剩余流程。 |

## 三、支撑这批用例的最小 TestLayer 底座

要把这 12 条用例控制在 **3 秒内跑完**，只需要维护 4 个极薄的测试替身（全部通过 `Effect.Layer` 注入）：

- **ScriptedAgentAdapter**：按 `taskId` 编排确定性行为脚本（产出 Diff、抛问题、踩红线、挂起在 `Deferred` 上等信号）。
- **CountingCommandRunner**：按调用次数返回预设退出码与报错日志，专门驱动 `verifying` 回炉次数测试。
- **TestClock + Deferred**：接管所有超时（15 秒检索降级）与并发同步点，彻底消灭 `setTimeout`。
- **InMemoryRepo / TempSqliteRepo**：方向 1～4 用内存仓储秒级跑完，方向 5（TC-02、TC-12）切到临时目录 SQLite 验证真实落盘与并发锁。

---

## 用户 20

##### 你说 下一个问题是什么， 问题6已经整理

下一个问题是什么， 问题6已经整理

---

## AI 20

###### Gemini 说

前 6 题（单一 `plan` 真源回写、`verifying` 2 次回炉挂起、父取消级联保产物、聚焦卡排序与波次汇合、三类硬红线、编排器自动化测试闭环）都已经定稿。

接下来进入 **第 7 题**：把调度落到物理文件与 Git 层——**同一功能（3～5 个模块）内触发 Wave 并行时，子任务的物理隔离怎么做？**

### 第 7 题：同功能 Wave 并行子任务，共用 Worktree 还是各自开独立 Worktree？

假设你在 `[Dev]` 工作台已经为当前功能开了一个独立的功能 Worktree（如 `wt-feat-login`）。现在 Wave 2 里 `sub-server`（改 `apps/server`）和 `sub-web`（改 `apps/web`）路径完全隔离，编排器决定让它们并行。

我倾向的方案是 **A**：

- **A（功能级 Worktree + 路径隔离：同功能所有子任务共用当前功能 Worktree，靠 targetPaths 互斥保证不冲突）**：只在“不同功能/不同主线程”之间开独立 Git Worktree；同一个功能的 Wave 并行子任务直接共用当前功能 Worktree。好处是零分支合并冲突、共用 `node_modules` 与增量构建缓存、`verifying` 跑类型检查最快；唯一约束是执行器必须严格校验写盘路径落在各自 `targetPaths` 内。
- **B（任务级 Worktree：每个并行子任务都新开一个临时 Worktree，Wave 结束时由编排器自动 git merge 回功能分支）**：物理隔离最彻底，互不干扰 `git status` 和暂存区，但会多出临时 Worktree 创建/清理、依赖链接以及 Wave 收口时的合并冲突处理成本。
- **C（默认共用 Worktree，仅当子任务需要跑会污染全局状态的命令——如改 package.json 装依赖或跑数据库迁移——才自动升级为独立 Worktree）**：兼顾速度与安全，但调度器需要额外维护一套“高污染操作识别与合并”逻辑。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 21

##### 你说 T3code， claude，codex如何设计的 ？

T3code， claude，codex如何设计的 ？

---

## AI 21

###### Gemini 说

在“并发子任务怎么用 Worktree 隔离”这件事上，**T3 Code、Claude Code、Codex** 三家几乎都避开了“每起一个子任务就无脑建 Worktree + 自动 `git merge`”的重型方案，而是各自做了务实的折中：

| 工具 | 隔离粒度 | 同一功能内并发怎么处理 | 核心取舍 |
| ---- | ---- | ---- | ---- |
| **T3 Code** | **顶层 Thread 级 Worktree** | 不同需求/顶层线程开独立 Worktree；同一线程内的执行与局部委派默认复用当前 Worktree。 | 优先保证跨需求不打架，同时避免同一功能内出现嵌套 Worktree 合并地狱。 |
| **Claude Code** | **默认共享目录 + 按需 isolation: "worktree"** | 常规 Subagent 默认**共享当前工作区**（共享构建缓存、零合并开销）；只有显式声明 isolation: "worktree" 时才临时拉独立 Worktree（无改动自动清理，有改动交回分支路径）。 | 把“速度/缓存复用”设为默认，把“物理隔离”做成按需开关，不让简单任务背重包袱。 |
| **Codex** | **顶层 Task 级 Worktree / 沙盒** | 在 Codex App / Cloud 中，并发通过多开**顶层任务**实现，每个任务独占一个 Worktree 或容器沙盒；**单个任务内部**则是单一沙盒工作区，不搞嵌套子 Worktree 互相合并。 | 隔离极其干净，但并发粒度停留在“任务级”，不追求单任务内部再做多层物理分支合并。 |

### 三家的共同工程共识

1. **跨功能 / 跨主线程**：必须上独立 Git Worktree（物理隔离，互不干扰 `git status` 和分支）。
2. **同一功能内部（3～5 个模块）**：默认**共享同一个功能 Worktree**。原因很现实——一旦子任务各自建 Worktree，Wave 结束时的自动 `git merge` 冲突、重复安装/链接 `node_modules`、以及 `tsc` 增量缓存失效，带来的工程复杂度往往大于并发省下来的那几十秒。
### 回到 Workloom 的第 7 题

Workloom 相比 Claude Code 还有一个天然优势：你在调度层已经有了 **targetPaths 冲突检测（路径重叠自动降级为串行）**，并且执行器可以做写盘路径护栏校验，直接堵住了“共享 Worktree 时两个并行子代理改花同一个文件”的漏洞。

因此结合三家经验：

- **MVP 阶段直接选 A（功能级 Worktree + targetPaths 互斥护栏）** 是最干净、最快且最符合主流实践的；
- 架构上只需在 `TaskDispatchContract` 里预留一个 `isolation?: "shared" | "worktree"` 字段，以后真遇到改依赖、跑迁移这类全局污染任务，再平滑演进到 **C**（按需升级独立 Worktree）。
**第 7 题你拍板定 A（预留 isolation 扩展位），还是选 B / C？**

---

## 用户 22

##### 你说 targetPaths 这个不是好设计， 这种是白名单把？ 但是在实际开发中，功能可能会脱出范围的， 因为碰到了没有想到的问题，实际中也不可能无穷无尽，想清楚在启动

targetPaths 这个不是好设计， 这种是白名单把？ 但是在实际开发中，功能可能会脱出范围的， 因为碰到了没有想到的问题，实际中也不可能无穷无尽，想清楚在启动

---

## AI 22

###### Gemini 说

说得很准，这确实是 `targetPaths` 当“硬白名单”的死穴——写代码不是按图施工，改着改着发现要顺手修个公共 `utils`、补个 `types.ts` 或改下 `tsconfig` 是家常便饭。如果把初始预测的 `targetPaths` 当成硬拦截白名单，子代理动不动就会因为越界卡死，反而把人折腾惨。

所以 **targetPaths 不应该做“硬白名单”，最多只做调度时的“软提示（Hint）”**。

顺着这个现实问题，我们把 **第 7 题** 重新收敛成两个更贴合实战的解法，你来拍板：

### 第 7 题（修正）：共用功能 Worktree 时，如何既允许子任务“动态扩出范围”，又防止并行改冲突？

我倾向的方案是 **A**：

- **A（软提示调度 + 运行时动态文件锁）**：`targetPaths` 只在排 Wave 时做**软参考**（明显撞车的先错开，不要求写全）。运行时**不限制**子代理修改范围之外的文件——只要这个文件目前**没被其他正在跑的并行子任务动过**，直接放行并由编排层自动给该文件打上“动态占用锁（Write Lease）”。只有当子任务 B 真的撞上了**子任务 A 正在改的同一个文件**时，执行器才拦截（挂起等 A 跑完，或升级给父代理/聚焦卡片）。**好处**：既不要求启动前把所有文件想清楚，又兜住了并发覆写的底线。
- **B（干脆同功能默认纯串行，不搞共享目录并发）**：既然 3～5 个模块本来就容易互相牵扯，同一个功能 Worktree 内**彻底放弃并行**，全部单线串行推进（上一个子任务过 `verifying`、落盘后下一个接棒）。彻底消灭并发冲突、文件锁和 Worktree 合并问题，代价是少了一点多模块并行的提速。
- **C（只要触发并行，就强制开独立临时 Worktree）**：共享目录不搞并行；凡是调度器决定并行的任务，一律给独立 Worktree，各自随便改，Wave 结束时做一次 `git merge`（有冲突再交给人或父代理解决）。
**这三种里，你更倾向 A、B 还是 C？**

---

## 用户 23

##### 你说 B， 如何让父模型要求？ 形成自动的管理， 避免人工干涉，

B， 如何让父模型要求？ 形成自动的管理， 避免人工干涉，

---

## AI 23

###### Gemini 说

拍板定稿：**第 7 题选 B**——同功能 Worktree 内默认**纯串行**，彻底拿掉 `targetPaths` 白名单和并发文件锁，只在“跨功能/跨主线程”之间用独立 Worktree 物理隔离。

要让这套纯串行机制**自动运转、不靠人工盯着、也不靠父模型每次“自觉遵守”**，核心原则是：**把管理权下沉给 Effect 控制面，父模型只负责“下发有序清单”和“处理异常”**。具体分三层落地：

### 1. 控制面硬约束：Worktree 级串行队列（不靠 Prompt 祈祷）

不要指望在 System Prompt 里写“请你一个一个串行执行”就能 100% 管住模型。必须在编排层写死物理约束：

- **单 Worktree 互斥锁（maxConcurrency = 1）**：每个功能 Worktree 在编排层只绑定一个串行执行队列。即便父模型在一次工具调用里连续发出 3 个 `dispatch_subtask`，编排器也只会启动第 1 个，其余自动进 `queued` 状态排队。
- **极简工具契约**：直接给父模型提供一个 `execute_serial_plan(steps[])` 工具，强制要求它按执行顺序输出 `steps` 数组（每步只需填 `goal`、`acceptanceCriteria`、`verificationCommands`），**不再让父模型填写 targetPaths 或关心并发度**。
### 2. 编排器自动接棒（Auto-Advance）：减少父模型与人工介入

如果每跑完一个模块都要唤醒父模型、让父模型再发指令跑下一个，既慢又烧 Token，还容易在中间节点节外生枝去问用户。正确做法是**编排器自动推进队列**：

```Plaintext
Plaintext父模型冻结有序 steps[1..N] -&gt; 交给编排器
  └─► 自动启动 Step 1 (子代理自由修改工作区内任意文件)
        └─► 自动跑 verifying (失败自动回炉最多 2 次)
              └─► 通过 -&gt; 编排器自动执行 git diff --stat 提取真实变更
                    └─► 自动回写到单一 plan 真源 (记录 Step 1 实际改了什么)
                          └─► 自动拉起 Step 2 (带着最新 plan 接棒)

```
- **纯串行的隐性红利**：因为同一时间只有 1 个子代理在改这个 Worktree，`Step 1` 结束时的 `git diff` **100% 干净且归属明确**。哪怕 `Step 1` 临时改了范围外的 `utils.ts` 或 `types.ts`，编排器也能自动把真实变更文件与导出摘要回写进 `plan`，`Step 2` 接棒时直接看到最新事实，**全程零人工干预**。
- **父模型静默机制**：只要队列顺利推进，**父模型全程休眠**。只有在两种情况下才唤醒父模型：队列里所有 `steps` 全部 `completed`（唤醒父模型做最终交付汇总）。某个 `step` 抛出问题需要裁决，或 `verifying` 失败超限（2 次回炉仍不过）需要改方案。
### 3. 给父模型的指令约束（System Prompt 3 条铁律）

控制面兜底后，父模型的 Prompt 只需要写清楚职责边界：

1. **按依赖顺序拆步**：先拆底层契约/数据层，再拆业务/接口层，最后拆 UI 与联调，每步必须附带可执行的确定性 `verificationCommands`。
2. **严禁微操**：调用 `execute_serial_plan` 交出队列后立刻结束当前 Turn，等待编排器回调，不要轮询状态。
3. **只做二线仲裁**：被子任务提问唤醒时，优先对照 `plan` 自解；只有涉及需求变更、架构分歧或三类硬红线时，才生成聚焦卡片打扰用户。
### 总结：编排设计已全部收敛

到这里，Workloom 的核心编排架构（**单一 plan 真源回写 + 同功能纯串行自动接棒 + 2 次 verifying 回炉挂起 + 父取消级联保产物 + 聚焦卡 1/N 逐题唤醒 + 三类硬红线 + Effect 测试闭环**）已经没有悬而未决的架构漏洞了。

接下来是直接按这套定稿方案，开始写 **Workloom 编排器的核心 Effect 接口与 6 条核心测试用例代码**，还是有其他边界你想继续拷问？

---

## 用户 24

##### 你说 常规 Subagent 默认共享当前工作区（共享构建缓存、零合并开销）；只有显式声明 isolation: "worktree" 时才临时拉独立 Worktree（无改动自动清理，有改动交回分支路径）…

常规 Subagent 默认共享当前工作区（共享构建缓存、零合并开销）；只有显式声明 isolation: "worktree" 时才临时拉独立 Worktree（无改动自动清理，有改动交回分支路径）。claude这个如何做到？

---

## AI 24

###### Gemini 说

Claude Code 的 `isolation: "worktree"` 本质上不是什么黑魔法，而是一套“按参数路由 -&gt; 创建并记录基准提交 -&gt; 运行时路径围栏 -&gt; 退出时 Git 状态裁决”的生命周期包装器。   
Claude World


### 一、Claude Code 的 4 步实现机制

#### 1. 声明与路由（默认零开销）

- **默认行为**：派发 Subagent 时未声明 `isolation`，直接把父会话的 `cwd` 传给子代理，共享当前目录、`node_modules` 与增量构建缓存，零 Git 操作。   code.claude.com
- **显式隔离**：在自定义 Subagent 的 Frontmatter 写 `isolation: worktree`，或在调用 `Agent` 工具时传 `isolation: "worktree"`，才会走下面的 Worktree 生命周期。   Claude World+ 1
#### 2. 创建与基准记录（Create &amp; Anchor）

- 在仓库内的 `.claude/worktrees/&lt;agent-id&gt;` 下执行 `git worktree add`，同时建一个临时分支（如 `worktree-&lt;agent-id&gt;`）。   Claude Code
- **记录起点 Commit**：在 `.git/worktrees/&lt;id&gt;/` 下记录基准提交哈希（`CLAUDE_BASE`），用于退出时判断“有没有产生新提交”。   GitHub
- **共享大目录（可选）**：支持通过 `symlinkDirectories` 把主工作区的依赖目录软链过去，减少重复装包成本。   Claude World
- **钩子扩展**：暴露了 `WorktreeCreate` / `WorktreeRemove` 钩子，允许非 Git 仓库或自定义环境接管创建与销毁。   Claude Code
#### 3. 运行时围栏（Runtime Path Fence）

- 子代理的 `cwd` 切到新 Worktree 路径。
- **防写漏回主目录**：工具层会对 `Edit`、`Write`、`NotebookEdit` 做路径拦截——**凡是指向主工作区（main checkout）的写入一律拒绝**，强制改动落在当前 Worktree 内。   Reddit
#### 4. 退出裁决（Teardown State Decision）   Claude World

子代理执行完毕后，宿主程序用 Git 检查该 Worktree 的状态：   
Claude World


- **判定指标**：`git status --porcelain`（是否有修改或未跟踪文件）；   Claude World子模块是否有脏改动（无法检查时保守保留）；   Claude Code`HEAD` 相对起点 `CLAUDE_BASE` 是否有新提交（`git rev-list --count &lt;base&gt;..HEAD`）。   Claude World
- **无改动（Clean）**：直接执行 `git worktree remove` 并删掉临时分支，彻底无痕清理。   Claude Code+ 1
- **有改动（Dirty / New Commits）**：保留目录与分支不删，在返回给父代理的结果里附上 **Worktree 路径 + 分支名**，交由父代理或用户后续决定合并、Cherry-pick 还是丢弃。   Claude World+ 1
### 二、Claude Code 踩过的 3 个真实坑（Workloom 直接避开）

在社区实测中，这套机制暴露过几个很典型的工程坑，Workloom 如果以后预留 `isolation: "worktree"`，必须提前写死防线：   
Reddit


1. **基准分支选错**：Claude Code 默认从 `origin/main`（`baseRef: "fresh"`）拉 Worktree，导致用户在本地开发分支上派子代理时，子代理看到的是落后几百个提交的旧代码。**Workloom 应默认从当前 HEAD 拉取**。   GitHub
2. **并行清理误删主仓 .git/**：早期并行销毁多个 Worktree 时出过路径混淆/竞态，误把主目录删了。**清理前必须做硬断言**：目标路径必须是链接 Worktree（里面是 `.git` **文件**而非 `.git` **目录**），且清理操作必须**串行加锁**。   Reddit
3. **.gitignore 文件不计入改动**：像 `.env` 这类被忽略的文件不算“有改动”，自动清理时会一并丢掉。   Claude Code
### 三、在 Workloom（Effect）里怎么写最干净？

用 `Effect.acquireRelease`（或 `Scope`）包装一层，几十行就能把这套逻辑做成确定性、可测试的资源管理：

```TypeScript
TypeScript// 伪代码骨架：按 isolation 决定是否分配临时 Worktree
export const withTaskWorkspace = (
  params: { taskId: string; mainWorktree: string; isolation: "shared" | "worktree" },
  runTask: (cwd: string) =&gt; Effect.Effect
) =&gt;
  params.isolation === "shared"
    ? runTask(params.mainWorktree).pipe(
        Effect.map((result) =&gt; ({ result, worktree: null }))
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
放在你刚才拍板的 **Workloom 第 7 题（同功能默认纯串行、共用功能 Worktree）** 里，这个 `isolation` 开关平时保持 `"shared"` 零开销；只有将来遇到“改依赖/跑迁移/实验性探索”这类高污染任务时，显式切 `"worktree"` 就能平滑接上。

---

## 用户 25

##### 你说 继续分析接下来还要什么讨论

继续分析接下来还要什么讨论

---

## AI 25

###### Gemini 说

前 7 题已经把编排器的**调度骨架、状态机边界、权限红线、Worktree 隔离和自动化测试闭环**全部锁死了。

按生产级落地的先后顺序，接下来还剩 **4 个核心盲区** 需要拍板，补齐后就能直接进代码实现：

| 题号 | 讨论主题 | 解决的核心盲区 | 不定死会踩的坑 |
| ---- | ---- | ---- | ---- |
| **第 8 题** | **执行期熔断与看门狗（Watchdogs）** | 前面只定了 verifying 失败上限（2 次）和检索超时（15s），还没定子代理**运行中**的防失控规则（最大 Turn 数、无输出空闲超时、重复工具调用死循环检测）。 | 子代理卡在死循环读文件或底层 API 假死，既不报错也不进 verifying，白烧 Token 且把整条串行队列堵死。 |
| **第 9 题** | **中途干预与人工接管（Pause / Edit / Resume）** | 纯串行队列跑到 Step 2 时，如果你在抽屉里发现方向偏了，或者 verifying 挂起后你自己在 IDE 里手动改了代码，编排器怎么感知并无缝续跑？ | 人工改完代码点“继续”，子代理还拿着旧上下文把你的修改覆盖掉；或者想改后面 Step 3 的计划却只能把整条队列全取消重来。 |
| **第 10 题** | **前后端实时流与断线重连（Event Sync）** | 后端 Effect 控制面怎么把高频日志流、抽屉状态、聚焦卡片 1/N 同步给前端（SSE vs WebSocket、断线重连事件追平、高密度日志防卡顿）。 | 页面刷新或网络闪断后，聚焦卡片丢失、抽屉状态卡在旧步骤，或者长日志把前端渲染线程拖死。 |
| **第 11 题** | **模型路由与上下文装配（Routing &amp; Context）** | 父代理、串行实现子代理、限时只读检索子代理分别怎么配模型/Provider？单步启动时 plan + Project Blueprint + 仓库 Skills 的上下文预算怎么切？ | 简单检索用了最贵最慢的大模型，或者每步都把全量文档塞进窗口导致推理变慢、成本失控。 |

建议按 **8 → 9 → 10 → 11** 的顺序继续 Grill Me。我们直接开始 **第 8 题（执行期熔断与看门狗）**，还是你想先挑其中某一个？

---

## 用户 26

##### 你说 是的

是的

---

## AI 26

###### Gemini 说

### 第 8 题：执行期熔断与看门狗（Watchdogs）

现在同功能采用纯串行队列，如果某个子代理在 `running` 阶段异常——比如底层 API 假死无输出、陷入“反复改同一处报错”的死循环，或者单步跑了几十轮还不进 `verifying`——就会把整条队列堵死并持续烧额度。

我倾向的方案是 **A**：

- **A（三道硬看门狗 + 熔断后保留现场挂起聚焦卡片）**：**空闲超时（Idle Timeout）**：连续 60 秒无新流式输出且无正在执行的命令，自动重连 1 次；仍无响应则熔断。**工具死循环检测（Loop Detector）**：对最近的工具调用做签名哈希（`toolName + argsHash`，排除纯只读命令防误杀），相同循环模式连续重复 >= 4 次直接中断当前推理。**单步最大轮次（Max Turns）**：单个模块子任务硬上限 25 Turns，到限强制收口。**熔断后动作**：不直接丢弃现场，统一切入 `awaiting_user` 并推主对话框聚焦卡片（标明“空闲超时 / 死循环 / 达轮次上限”），提供 `补充提示继续 / 标记失败交父代理 / 手动接管` 三个选项。
- **B（同样三道看门狗，但熔断后直接置 failed 并唤醒父代理重拆任务）**：尽量不打扰人，熔断即判失败，由父代理尝试把这一步拆得更细再重跑。
- **C（只设单步总超时与最大 Turn 数，不做工具调用死循环检测）**：实现最简单，但模型原地打转时只能等烧完所有 Turn 才会停。
**你拍板选 A、B 还是 C？或者对阈值（60s / 4 次 / 25 Turns）有调整？**

---

## 用户 27

##### 你说 A

A

---

## AI 27

###### Gemini 说

拍板定稿：**第 8 题选 A**——三道硬看门狗（60s 空闲超时重连 1 次、非只读工具调用死循环 >= 4 次中断、单步上限 25 Turns），触发后一律保留现场切入 `awaiting_user` 推聚焦卡片（`补充提示继续 / 标记失败交父代理 / 手动接管`）。

### 第 9 题：中途干预与人工接管（Pause / Edit / Resume）

在纯串行队列里，有两种高频人工介入场景：

1. 子任务因为 `verifying` 失败或看门狗挂起后，你顺手在 IDE 里直接把代码修好了，点“继续”。
2. 队列正在跑 Step 2，你在抽屉里发现 Step 3 的计划描述不够准确，想趁还没跑提前改一下。
如果处理不好，子代理恢复后会拿着旧记忆把你刚改的代码覆盖掉，或者你被迫把整条队列全取消重来。

我倾向的方案是 **A**：

- **A（Diff 注入无缝续跑 + queued 步骤热编辑）**：**防覆盖续跑**：任务暂停或进入 `awaiting_user` 时，编排器记录当前 Worktree 的轻量 Git 快照（或 `git diff` 哈希）；你手动改完代码点“继续/重验”时，编排器自动把你手改的 `git diff` 摘要作为一条高优先级系统消息注入子代理上下文（明确告知“用户已手动修改以下文件，严禁回滚”），并允许你直接选择“跳过推理，直接跑 `verifying`”。**队列热编辑**：只允许在抽屉里直接修改/增删尚未启动（`queued`）的后续步骤，改完同步回写单一 `plan` 真源；正在跑的当前步骤若要改方向，则走“暂停 -&gt; 补充提示继续”。
- **B（只支持挂起后“手动改完 -&gt; 直接重跑 verifying”，不支持热编辑后续步骤）**：人工接管只用来过当前步的门禁，过完自动进下一步；如果想改后续步骤，必须取消当前队列让父代理重规划。
- **C（人工改代码即废弃当前子代理上下文）**：只要检测到你在暂停期间动了文件，直接销毁当前子代理会话，带着最新 `git diff` 和 `plan` 启一个全新的子代理接手，彻底杜绝旧记忆污染，但会损失当前步的推理连贯性。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 28

##### 你说 codeg和T3如何实现的？

codeg和T3如何实现的？

---

## AI 28

###### Gemini 说

在“中途干预、防覆盖人工修改、热编辑后续队列”这件事上，**T3 Code** 和 **Codeg** 都避开了“强行篡改正在运行的模型记忆”，而是采用“队列可编辑 + 磁盘真源校验 + 恢复时注入 Diff”的组合拳。

### 一、T3 Code 的实现方式（控制面队列 + 底层文件防呆）

T3 Code 作为跨 Harness 的服务端控制面，处理人工干预分三层：

1. **待执行队列热编辑（Queued Items）**：
- 服务端持久化维护每个 Thread 的消息/任务队列。**尚未派发给底层 Provider 的排队项**，前端可以直接修改内容、调整顺序或删除；正在跑的 Run 则通过 `interrupt` 信号中断，不直接改写运行中状态。
2. **防覆盖人工手改代码（两道防线）**：
- **第一道（底层工具级防呆）**：T3 调度的底层 Harness（如 Claude Code / Codex）在文件工具层内置了 **Stale-Read 校验**——写文件前比对文件修改时间（`mtime`）或内容哈希。只要你在 IDE 里手改过，子代理拿旧记忆调用 `Edit` 会直接报错 `File modified since last read`，被强制要求重新 `Read` 最新文件。
- **第二道（恢复时显式告知）**：用户在中断或挂起后，直接发一条带上下文的恢复指令（或由控制面附带当前 `git status / diff`），让模型在新一轮 Turn 里基于最新工作区继续。
3. **方向大偏时的止损**：提供 **Fork / Checkpoint**，直接从上一个干净节点分叉重跑，而不是在被污染的长上下文里硬修。
### 二、Codeg 的实现方式（阶段门禁 + 工作区即真源）

Codeg 偏向“规划 -&gt; 拆解 -&gt; 执行 -&gt; 审阅”的产品化流水线，它的处理更偏向**步骤边界**：

1. **未执行步骤直接改计划**：在任务拆解列表里，尚未进入执行状态的后续步骤可以直接在 UI 里编辑描述、增删步骤，改完直接更新计划真源。
2. **人工手改后以磁盘为真源**：当某一步暂停或在 Diff 视图里被用户手动修改后，用户点“继续”或“重新校验”时，系统以**当前工作区磁盘状态**重新计算相对基准提交的 Diff，直接跑校验门禁，或把最新 Diff 作为下一步的输入上下文，不信任旧的对话记忆。
### 三、回到 Workloom 第 9 题的对照

把两家的成熟做法收敛到 Workloom 的**纯串行队列**里，正好对应 **A 方案**：

- **学 T3 Code 的队列与底层防呆**：允许在抽屉里热编辑尚未启动的 `queued` 步骤（同步回写单一 `plan`），同时在文件写入工具层保留 `mtime/hash` 防覆盖校验。
- **学 Codeg 的工作区即真源**：挂起期间你手改完代码，恢复时自动把人工 `git diff` 注入子代理上下文，并支持你一键“跳过推理，直接跑 `verifying`”（校验过了直接自动接棒下一步）。
**第 9 题你拍板定 A，还是选 B / C？**

---

## 用户 29

##### 你说 学习codeg

学习codeg

---

## AI 29

###### Gemini 说
你已让系统停止这条回答

---

## 用户 30

##### 你说 方案A

方案A

---

## AI 30

###### Gemini 说

拍板定稿：**第 9 题选 A（重点吸收 Codeg 的“磁盘工作区即真源”）**——

- 未执行的 `queued` 步骤可在抽屉直接热编辑并同步回写单一 `plan`；
- 挂起期间你在 IDE 手改代码后，点恢复时编排器以**当前磁盘 git diff 为真源**（自动注入子代理上下文防覆盖），并支持一键“跳过推理，直接重跑 `verifying`”，校验通过直接自动接棒下一步。
### 第 10 题：前后端实时流与断线重连（Event Sync）

Workloom 后端是 `Effect` 控制面，前端有**右侧抽屉（高频流式日志 + 步骤进度）和主对话框底部聚焦卡片（1/N 待决问题）**。一旦遇到页面刷新、网络闪断，或者子代理每秒吐出大量 `tsc` / 构建日志，前端很容易出现“状态错位、卡片丢失、页面卡顿”。

我倾向的方案是 **A**：

- **A（状态快照 + 增量事件流 SSE + 前端按需订阅日志）**：**双通道分离**：**控制面状态通道（低频、强一致）**：页面加载或断线重连时，先拉一次全量 `Snapshot`（当前队列状态、聚焦卡片 `1/N` 队列及 `version`、各步最新状态），再挂接 **SSE** 按递增 `eventId` 追平增量状态事件；用户提交答案、取消、热编辑一律走标准 HTTP POST（带 `version` 乐观锁），不搞双向 WebSocket 状态缠绕。**日志流按需订阅（高频、可丢弃）**：右侧抽屉默认只推**当前展开步骤**的日志流（且做 100ms 节流批渲染 + 虚拟列表），折叠的步骤不推高频 Token/终端流，彻底避免长日志拖死浏览器。
- **B（全双工 WebSocket 单通道）**：所有指令提交、状态推送、高频终端日志全走一条 WebSocket，协议统一、延迟最低，但断线重连时的幂等重试、心跳保活与背压控制（防日志淹没控制帧）都需要自己手写。
- **C（纯短轮询 + 仅当前激活步骤用 SSE）**：状态同步靠 2 秒轮询，实现最简单，但聚焦卡片弹出和逐题切换会有肉眼可见的延迟感。
**你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 31

##### 你说 A

A

---

## AI 31

###### Gemini 说

拍板定稿：**第 10 题选 A**——控制面采用“全量 `Snapshot` + 递增 `eventId` 的 SSE 增量流 + 带 `version` 乐观锁的 HTTP POST”，高频终端/Token 日志则按需只订阅当前展开的步骤（100ms 节流批渲染 + 虚拟列表），彻底避免刷新丢状态和长日志卡死浏览器。

### 第 11 题（收官）：模型路由与上下文装配（Routing &amp; Context）

Workloom 编排器里现在有 3 类职责完全不同的角色：**父代理**（拆步、二线仲裁、收口）、**串行实现子代理**（写代码、修 `verifying` 报错）、**15 秒限时只读检索子代理**（给聚焦卡片补齐代码事实与选项）。同时，每一步启动时还要处理 `plan.md`、项目规范和仓库 `Skills` 的注入。

我倾向的方案是 **A**：

- **A（按角色分层路由 + 渐进式上下文披露）**：**模型路由**：父代理配**强推理模型**（管架构与仲裁）；串行实现子代理配**主力编码模型**（兼顾代码质量与速度）；15 秒只读检索子代理配**极速轻量模型**（确保 15 秒内稳出结果、不频繁触发超时降级），且路由表外置为配置，支持按项目覆盖。**上下文装配（渐进式披露）**：单步启动时**只注入最小必要上下文**（当前 Step 目标 + `plan.md` 里的最新接口契约 + 可用 `Skills`/规范的**目录索引**），绝不把全量文档和历史对话塞进初始窗口；子代理需要某条规范或代码细节时，按需读取对应的 `SKILL.md` 或文件。
- **B（全角色统一主力模型 + 渐进式上下文披露）**：父代理、子代理、检索代理全用同一个主力模型，省去多模型路由与配置维护成本，但 15 秒检索更容易超时且 Token 成本偏高。
- **C（按角色分层路由 + 启动时全量预载规范）**：模型分层路由，但每步启动直接把完整 `plan.md`、规范文档和相关 `Skills` 一次性塞进 System Prompt，减少子代理自己读文件的轮次，代价是初始窗口偏重、长任务注意力容易衰减。
**最后一题，你拍板选 A、B 还是 C？或者有补充约束？**

---

## 用户 32

##### 你说 15 秒限时只读检索子代理（给聚焦卡片补齐代码事实与选项 

这个不要了， 使用A

15 秒限时只读检索子代理（给聚焦卡片补齐代码事实与选项 



这个不要了， 使用A

---

## AI 32

###### Gemini 说

拍板定稿：**第 11 题选 A，且砍掉 15 秒只读检索子代理**。

这个减法非常干净，顺带把整套架构进一步做薄了：

- **状态机少一个中间态**：砍掉 `preparing_question` 与 15 秒超时降级逻辑（对应测试用例 TC-05 同步移除）。子代理抛问题时，父代理优先对照 `plan.md` 自解；解不了就直接基于已有上下文整理聚焦卡片，秒推 `awaiting_user`，零额外延迟。
- **模型路由收敛为两层**：**父代理**：强推理模型（拆步、二线仲裁、最终收口）。**串行实现子代理**：主力编码模型（写代码、修 `verifying` 报错）。路由表外置为配置，支持项目级覆盖。
- **上下文装配坚持渐进式披露**：单步启动只注入最小上下文（当前 Step 目标 + `plan.md` 最新契约 + 可用 `Skills`/规范目录索引），按需读取具体 `SKILL.md` 与源码文件。
### Workloom 编排器最终定稿总览（11 项架构决策）

| 维度 | 最终锁定方案 |
| ---- | ---- |
| **1. 状态真源** | 单一 plan.md 真源，编排器在每步结束后提取真实 git diff 串行回写，严禁多入口漂移。 |
| **2. 校验与回炉** | verifying 确定性门禁最多自动回炉 **2 次**；第 3 次失败保留工作现场，切入 awaiting_user 推聚焦卡片。 |
| **3. 谱系取消** | 父线程取消/重规划时，级联取消所有非终态子任务并撤回待决聚焦卡片，**保留已 completed 产物**。 |
| **4. 交互与唤醒** | 聚焦卡片 1/N 按阻塞度优先排序，逐题提交（带 version 乐观锁）立即唤醒对应子代理；无异常时父代理全程静默，队列全员终态或遇关键失败才汇合唤醒。 |
| **5. 权限红线** | 工作区内默认放行、子代理继承（只缩不扩）；仅对**工作区外写盘、破坏性 Git/DB 命令、高危外部副作用**三类硬红线执行前拦截，转聚焦卡审批。 |
| **6. 自动化测试** | 三层闭环：@effect/vitest + TestLayer（核心状态机/竞态/熔断，&lt;1s）→ 真实临时 SQLite 重启恢复与 plan 锁集成测试 → Storybook + ariaSnapshot + @shadcn/lint。 |
| **7. 工作区隔离** | 跨功能/主线程用独立 Git Worktree；**同功能内纯串行队列**（maxConcurrency = 1），彻底拿掉 targetPaths 白名单与文件锁，预留 `isolation?: "shared" |
| **8. 执行期看门狗** | 三道硬熔断：60s 空闲超时（重连 1 次）、非只读工具死循环 >= 4 次中断、单步上限 25 Turns；触发后保留现场推聚焦卡。 |
| **9. 人工接管** | 磁盘工作区即真源：支持热编辑未执行的 queued 步骤；挂起手改代码后，恢复时注入人工 git diff 防覆盖，并支持“跳过推理，直接重跑 verifying”。 |
| **10. 前后端同步** | 控制面走“全量 Snapshot + 递增 eventId 的 SSE 增量流 + 带 version 乐观锁 HTTP POST”；高频日志仅按需订阅当前展开步骤（100ms 节流 + 虚拟列表）。 |
| **11. 路由与上下文** | 父代理（强推理）+ 子代理（主力编码）两层外置路由；单步启动采用渐进式上下文披露。 |

11 项核心边界已全部收口，没有悬而未决的架构冲突。接下来你想先直接出 **Effect 核心领域模型、状态机与 SQLite Schema 代码**，还是先生成 **TestLayer 底座与这批核心回归测试用例骨架**？

---

