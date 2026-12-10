# 设计：对话变更文件目录树卡片与右侧 Diff 审阅面板（#262）

## 目标与不变量

1. **状态诚实**：严格区分 `checkpoint`（本轮 Git 快照）、`git-working`（当前工作区未提交改动）与 `tool-report`（非 Git 工具回报）；绝不把工具回报伪装成 Git 净变更，绝不在大文件截断/二进制文件上伪造行统计。
2. **对话流零卡顿**：流式生成期间不跑目录树构建或 Diff 解析；仅在 Run 进入终态后计算摘要。
3. **不撑爆标签栏**：从对话卡片点击多个文件查看差异时，复用同一个 `diff:turn:<runId>`（或 `diff:working`）标签页，通过 `revealRequestId` 滚动定位到目标文件。
4. **不污染用户仓库**：所有 Git 读取带 `GIT_OPTIONAL_LOCKS=0`、`LC_ALL=C` 并清理 `GIT_*` 环境变量；阶段 2 Shadow Checkpoint 使用独立临时 `GIT_INDEX_FILE` 与隐藏 `refs/workloom/checkpoints/...`，不改动用户 `.git/index` 或工作区。
5. **原语纯净（C11）**：UI 展示组件（目录树卡片、右侧 Diff 视图）只接收 props 与回调，不直接读写业务 Store 或调用 Host API，确保 Storybook 与真实路由 100% 同构。

## 架构与模块边界

```mermaid
flowchart LR
  subgraph Contracts["packages/contracts"]
    C1["git-diff.ts\nRunDiffSummary / DiffPatchResponse"]
  end

  subgraph Server["apps/server/src/runtime"]
    S1["workspace-git-diff.ts\ngitDiffSummary / gitDiffPatch"]
    S2["turn-checkpoint.ts (Slice 4)\nShadow Index Snapshot"]
  end

  subgraph Desktop["apps/desktop/src"]
    D1["lib/diff-tree.ts\n单目录压缩树与补丁解析"]
    D2["features/thread/turn-diff-tree-card.tsx\n对话流目录树卡片"]
    D3["stores/right-panel-store.ts\nopenDiffTab / revealRequestId"]
    D4["features/inspector/diff-tab-view.tsx\n+ diff-file-body.tsx"]
    D5["features/inspector/inspector-panel.tsx\n统一多标签外壳"]
  end

  C1 --> S1
  C1 --> S2
  C1 --> D1
  D1 --> D2
  D2 -->|"onOpenDiff / onSelectFile"| D3
  D3 --> D5 --> D4
  D4 -->|"onOpenSourceFile"| D3
```

## 开发前检查

详见 [PLAN.md](PLAN.md#开发前检查)。

## 接口契约与状态机

### 1. 共享契约（`packages/contracts`）

- **`RunDiffSummary`**
  - `source: "checkpoint" | "git-working" | "tool-report"`
  - `runId?: string`、`baseRef?: string`、`headRef?: string`
  - `files: readonly DiffFileStat[]`（`path`、`oldPath?`、`status: "added" | "modified" | "deleted" | "renamed" | "untracked"`、`additions?`、`deletions?`、`isBinary?`）
  - `total: { fileCount: number; additions?: number; deletions?: number; truncated: boolean }`
- **`DiffPatchResponse`**
  - `path: string`、`status: DiffFileStatus`
  - `patch?: string`（Unified Diff，超出 5 MiB 按 UTF-8 边界安全截断并置 `truncated: true`）
  - `skipReason?: "binary" | "too_large" | "not_found" | "not_git"`

### 2. 核心算法

#### A. 单目录压缩与统计汇总树（`buildTurnDiffTree`）
1. 路径归一化：将 `\` 统一为 `/`，去除首尾 `/`，按 `path` 去重。
2. 构建 Trie：按 `/` 拆分路径段，文件挂在叶子节点。
3. 单子目录链压缩：若目录节点满足 `children.length === 1 && children[0].kind === "directory"`，合并为 `label = "${parent.label}/${child.label}"` 并提升子节点，直到包含文件或存在多分支（例如 `packages` → `contracts` → `src` 压为 `packages/contracts/src`）。
4. 自底向上统计：汇总目录级 `fileCount`、`additions`、`deletions`。
5. 排序：同层目录优先于文件，同类按字典序排列。

#### B. 大仓库防护阈值与按需调度
- **行数统计熔断**：改动或未跟踪文件超 `1000` 个跳过未跟踪统计；单文件超 `1 MiB` 跳过行数统计；摘要 Wire 列表上限 `200` 条并附带 `total.truncated: true`。
- **视口优先按需拉取（Combined 模式）**：仅先渲染所有文件的粘滞 Header；维护视口优先队列（并发上限 `2`），优先拉取 `focusPath` 及视口内展开的文件 Patch；超 `20` 个文件时默认仅展开 `focusPath` 与前 `3` 个文件。
- **防竞态（`seq`）**：Scope/文件切换递增 `seq`，异步返回若 `res.seq !== currentSeq` 直接丢弃。

#### C. 异步定位重试（`revealRequestId`）
- 每次点击对话卡片中的文件行，`openDiffTab` 递增 `revealRequestId` 并写入 `focusPath`。
- `DiffTabView` 在 `(focusPath, revealRequestId, filesReady)` 变化时检查 `handledRevealIdRef`：文件清单就绪后强制展开目标文件 Section、触发最高优先级 Patch 加载并 `scrollIntoView({ block: "start" })`，随后标记该 `revealRequestId` 已消费。

### 3. 状态机与交互矩阵

#### 对话流卡片（`TurnChangedFilesCard`）
- 头部左侧：`{N} 个已更改的文件` + `+X`（`text-sage`）`-Y`（`text-danger`）；非 Git 降级时显示「仅工具回报」轻提示。
- 头部右侧：展开/收起按钮 +「打开差异」按钮。
- 交互：
  - 点击「打开差异」→ 打开右侧 `diff:turn:<runId>`（或 `diff:working`），展示全量合并 Diff。
  - 点击目录行 → 仅切换该目录折叠态。
  - 点击文件行 → 打开右侧 Diff Tab 并精准展开滚动到该文件。

#### 右侧 `InspectorDiffTab`
- **顶部工具栏**：左侧 Scope 切换（`本轮变更 | 工作区 | 分支对比`）与总统计；右侧迷你文件树开关、`Unified / Split` 切换（窄屏 `< 560px` 自动降级 Unified）、全部展开/折叠、刷新按钮。
- **主体区**：可选左侧迷你目录树 + 右侧分段粘滞文件头 Diff 流；每个文件头提供折叠、状态角标（`M/A/D/R/?`）、相对路径、`+add -del`、「打开源文件」（调用 `openFileTab(threadKey, path)`）与复制路径。
- **失败与降级态**：
  - `loading`：骨架屏；
  - `empty`：安静空态（「当前范围内无文件变更」）；
  - `binary` / `too_large` / `truncated`：清晰状态条 + 「打开源文件」兜底操作；
  - `error`：保留旧列表（如有）并提供键盘可达的重试按钮；
  - `not_git`：明确提示当前目录非 Git 仓库，不伪造空差异。

## 长期真值提炼目标

本特性验收合入后，按需提炼至：
- `ui-design/DESIGN.md`（补充右侧 Surface 中 `Diff` Tab 与对话流目录树变更卡规范）
- `apps/desktop/src/i18n/`（同步中英文词条）
