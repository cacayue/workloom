# 设计：项目全生命周期管理、T3 侧边栏状态机与 Worktree 管理

## 目标与不变量

1. **零物理硬删除不变量**：项目与线程均只做软归档（`projects.status = 'archived'`、`threads.archived_at`），绝不删除磁盘代码目录、绝不删除 Git worktree 目录、绝不破坏 SQLite 历史决定与 Attempt 轻引用。
2. **运行态保护不变量**：存在运行中或排队中 `activeRun` 的线程禁止 `settle` 与 `archive`；包含运行中线程的 Worktree 槽位或项目禁止移除登记或软归档（统一返回 `409 Conflict`）。
3. **空项目常驻不变量**：侧边栏按项目分组模式下，所有 `status === 'active'` 的已登记项目恒常展示，即使当前活跃线程数为 0；项目折叠态与置顶态本地持久化，刷新不丢失。
4. **受管 Worktree 安全不变量**：新建 Worktree 仅在受控根目录（默认 `~/.workloom/worktrees/<repoName>/`）下生成，Host 强制校验绝对路径、拒绝文件系统根目录，并在路径或分支碰撞时自动递增 `-2`、`-3`。
5. **侧栏性能与单实例不变量**：全侧栏仅挂载 1 个共享悬停详情卡实例；悬停意图预取严格仅响应鼠标 `pointerenter`（150ms 防抖）与 `pointerdown`（0ms），写入现有 12 槽 LRU `thread-store`。

---

## 架构与模块边界

```mermaid
flowchart LR
  subgraph Contracts["packages/contracts"]
    PC["projects-contract.ts\ncreate / update / archive / restore\ncreateWorktreeSlot / removeWorktreeSlot"]
    TC["thread-contract.ts + thread.ts\narchivedAt / archive / restore"]
  end

  subgraph Host["apps/server"]
    WS["runtime/workspace.ts\n目录与 Git 校验 · wl-feature-time 生成"]
    RH["runtime/runtime-host.ts\n归档回收空闲会话 · 广播 SSE"]
    DB["persistence/runtime/\nprojects · worktree_slots · threads(archived_at)"]
  end

  subgraph Desktop["apps/desktop"]
    UIStore["stores/ui-store.ts\ncollapsedProjects · pinnedProjects\npinnedThreads · lastVisitedAt(回拨)"]
    TStore["features/thread/thread-store.ts\n12 槽 LRU + 悬停意图预取"]
    Sidebar["components/workbench/\n空项目常驻 · 右键菜单 · 单例悬停卡\n项目设置/新建弹窗 · 底栏 Undo 条"]
    Comp["features/thread/composer.tsx\n内联新建/登记 Worktree 面板"]
  end

  Contracts --> Host
  Contracts --> Desktop
  Host <-->|"oRPC + 双 SSE"| Desktop
  UIStore --> Sidebar
  TStore --> Sidebar
```

- **依赖方向**：遵循 `apps/desktop` 单向依赖规则，新增弹窗、右键菜单、悬停详情卡与 Undo 条置于 `components/workbench/`，通过回调 props 由 `workbench-shell.tsx` 组合状态与 API，不引入反向依赖。

---

## 开发前检查

完整四项检查见同包 [PLAN.md · 开发前检查](PLAN.md#开发前检查)。

---

## 接口契约与状态机

### 1. 项目全生命周期状态机

```mermaid
stateDiagram-v2
  [*] --> Active: POST /api/projects (接入已有目录)\n或 POST /api/projects/create (新建目录 + 可选 git init)
  Active --> Active: PATCH /api/projects/{id} (改名)\n本地置顶 / 折叠持久化\n新建/登记/移除 Worktree 槽位
  Active --> Archived: POST /api/projects/{id}/archive\n[护栏: 无运行中线程, 不删磁盘]
  Archived --> Active: POST /api/projects/{id}/restore\n(或在项目设置/重新接入同路径时恢复)
```

| 阶段 | 接口 / 触发点 | 核心校验与行为 |
| --- | --- | --- |
| **接入已有目录** | `POST /api/projects`（已有） | 校验目录存在且可读；探测 Git `repositoryIdentity`；若同路径曾软归档，返回明确错误码引导前端一键恢复或由用户确认恢复 |
| **新建本地项目** | `POST /api/projects/create`（新增） | 入参：`{ name, parentDir, initGit }`。校验 `parentDir` 为绝对路径且非文件系统根目录、目标 `<parentDir>/<name>` 不存在 → `mkdir` → `initGit` 时执行 `git init` → 写入 `projects(status='active')` |
| **活跃与配置** | `PATCH /api/projects/{projectId}`（新增） | 入参：`{ name }`（非空 trim，1–80 字符）。项目右键 →「项目设置」集中承载改名、路径复制、置顶开关、Worktree 槽位管理与软归档 |
| **软归档** | `POST /api/projects/{projectId}/archive`（新增） | 校验该项目下无 `queued/running` 的 `activeRun`（否则 `409 Conflict`）；置 `status = 'archived'`，**不删本地文件**，历史线程与决定保留 |
| **恢复** | `POST /api/projects/{projectId}/restore`（新增） | 将 `archived` 项目恢复为 `active`，重新常驻侧栏 |

### 2. Worktree 槽位边界（UI 只读切换，灵活编排归 CLI / 工作流）

- **不强制在 UI 中手工建删 Worktree**：业务场景多样（跨线程共享功能分支、外部 CLI/脚本建树、按分支合并收口），UI 不做强限制的手动创建/删除表单。
- **本节点（#237）范围**：
  - 后端保留既有 `GET /api/projects/{projectId}/worktree-slots` 与 `POST /api/projects/{projectId}/worktree-slots` 基础契约，不新增 UI 强绑定的创建/删除接口；
  - Composer 仅保留极简的「主目录 / 已有 Worktree 槽位」切换视图，并提示工作树由工作流或 CLI 创建与清理；
  - 项目设置弹窗仅提供只读的「已关联 Worktree」概览（分支、路径、只读/失效状态、复制路径），不做手动增删；
  - 后续在独立 CLI 切片中暴露标准命令，供终端、脚本与 Agent Skill 灵活编排 Worktree 的创建与安全收口。

### 3. 线程软归档（无硬删除）与底部 Undo 撤回

```mermaid
stateDiagram-v2
  Active --> Settled: POST /settle [无 activeRun, 回收空闲会话]
  Settled --> Active: POST /unsettle (或发消息自动唤醒 / Undo 撤回)
  Active --> Archived: POST /archive [无 activeRun, 回收空闲会话]
  Settled --> Archived: POST /archive [无 activeRun]
  Archived --> Active: POST /restore (底部 Undo 撤回, 清除 archived_at)
```

- **数据库**：`threads` 新增 `archived_at TEXT NULL`，列表接口 `GET /api/threads` 默认加 `archived_at IS NULL` 过滤；保留全部 `runs`、`attempts`、`thread_inputs`、`thread_events` 与未来知识决定引用。
- **底部 Undo 撤回条**：对齐 T3 `SidebarThreadUndoNotice`，嵌入侧栏底栏空闲区（不浮盖线程行、不撑开列表高度）；触发 `settle` 或 `archive` 时显示「已收尾 / 已归档 · 撤回」，点击分别调用 `unsettle` 或 `restore`，约 6 秒后淡出卸载。

### 4. T3 侧边栏状态机、未读水位线、悬停详情卡与意图预取

1. **线程行状态优先级**（`sidebar-status.ts`，对齐 T3 `Sidebar.logic.ts:984-1026`）：
   - `attention`（存在待处理审批/输入请求）> `running` / `queued`（执行中）> `failed`（最新 Run 失败且 `completedAt > lastVisitedAt`，打开后自动回落）> `unread`（最新 Run 成功完成且 `completedAt > lastVisitedAt`，排除 `cancelled`）> `idle`（空闲相对时间）。
   - **视觉退让（Recede）**：非当前选中且处于运行中或已读空闲的行略降对比度，突出当前选中（浮起态）、待处理、未读失败与未读完成。
2. **未读水位线回拨（标为未读）**：
   - `ui-store.ts` 复用 `threadLastVisitedAt`，新增 `markThreadUnread(threadId, completedAt)`：将水位线回拨至 `completedAt - 1ms`（毫秒时间戳减 1 转 ISO），立即重新满足 `completedAt > lastVisitedAt`；
   - 菜单禁用条件：仅当线程存在已完成 Run 且当前未在运行时开放「标为未读」。
3. **折叠项目组聚合圆点**（对齐 T3 `resolveSidebarFolderDot`）：
   - 优先级：`attention（琥珀）` > `failed（红）` > `unread（鼠尾草绿）` > `working（蓝）` > `null`。
4. **单例共享悬停详情卡（`ThreadHoverCard`）**：
   - 全侧栏仅挂 1 个共享浮层实例；展示完整标题、项目徽标+名、分支（中间截断）、Worktree 路径、最近 Provider/Model、错误或 Worktree 异常提示。
5. **悬停意图预取（`useThreadIntentPrefetch`）**：
   - 仅 `pointerType === "mouse"` 的 `onPointerEnter` 启动 **150ms** 定时器，到期拉取线程快照写入 `thread-store`（12 槽 LRU）；
   - `onPointerDown` 立即触发（0ms），点击首帧直接命中缓存；
   - `onPointerLeave` 取消未发出定时器，已预取结果保留 **1000ms** 交接窗口。

---

## 长期真值提炼目标

待本特性全部切片验收并合入 `milestone/m1.4` 后，将以下长期真值回写正式文档：

1. [docs/architecture/02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md#项目选择与执行绑定)：补充项目软归档/新建目录、Worktree 受管目录与 `wl-feature-time` 默认命名策略及线程软归档不变量；
2. [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)：同步空项目常驻、浮起选中态、单例悬停详情卡、右键菜单与底栏嵌入式 Undo 撤回条规范；
3. [docs/roadmap.json](../../../roadmap.json) 与 [PROGRESS.md](../../../../PROGRESS.md)：主仓绑定 `#237–#241` 并同步里程碑进度。
