# 设计：工作区与分支管理一期（极简终态）

## 目标与不变量

### 第一性原理
一个 Agent 线程落地修改代码，本质只有 **2 个不可再分的物理事实**：
1. **在哪个目录里改文件（`cwd`）** — 决定不同对话之间是否互相干扰；
2. **这个目录当前停在 Git 历史的哪条分支（`branch`）** — 决定代码起点与交付去向。

基于 Git 底层约束（**1 个 linked worktree 最多检出 1 条本地分支**），按奥卡姆剃刀确立以下系统不变量：

1. **底栏 3 控件不变量**：统一对话底栏仅保留「项目」「分支/工作区」「权限」3 个控件，不并排拆分“工作区框 + 分支框”，避免重复展示同一分支/目录。
2. **发消息后安静不变量**：线程一旦发出首条消息且当前工作区有效，底栏工作区与分支即转为只读展示（一眼可见当前分支，无下拉菜单、无跨工作树跳转魔术、无满屏漂移横幅）。
3. **无感隔离容器不变量**：草稿态切到「隔离工作树」只需选定起点分支（默认主目录当前分支），无需事前填分支名或配置路径；真正发送首条消息时才在 `~/.workloom/worktrees/<repo>/<slug>` 惰性创建，避免产生空目录垃圾。
4. **清理收敛在设置页不变量**：对话主界面不出现任何删除/清理工作树的入口；仅「项目设置 → 已关联 Worktree」提供安全清理。
5. **零历史丢失与零破坏性迁移不变量**：清理工作树只删磁盘目录与活跃槽位注册，绝不删除历史 `threads` 或 `runs` 记录；历史对话的原分支/路径快照由 `runs.first_context_json` 天然保底，续聊时可重选工作区。
6. **并发与脏树安全不变量**：同一工作区（含主目录）存在 `queued`/`running` Run 时，禁止 `git checkout` 或清理目录；主目录存在未提交改动时禁止切已有分支，仅允许原地 `checkout -b` 将改动带入新分支；主目录永不可删除。

## 架构与模块边界

```text
packages/contracts
  ├── workspace/worktree-slot.ts      (扩展 dirty 实时状态；沿用 WorktreeSlotView)
  ├── workspace/projects-contract.ts  (新增 gitOverview / listBranches / checkoutBranch / removeWorktree)
  └── runtime/thread-contract.ts      (launch 扩展可选 isolateWorktree: { baseBranch })

apps/server
  ├── runtime/workspace.ts            (项目登记、路径校验、合并 DB 槽位与外部 git worktree list 自动发现)
  ├── runtime/workspace-git.ts [新]    (独立封装 Git 读/写：主目录状态、分支列表、checkout、惰性创建、安全清理)
  ├── runtime/runtime-host.ts         (首发 launch 时编排惰性创建 worktree；切分支/清理前校验活跃 Run 守卫)
  └── persistence/runtime/workspace-store.ts (增 deleteSlot；保持 0 SQLite schema 迁移)

apps/desktop
  ├── features/thread/use-workspace-branches.ts [新] (查询 gitOverview/branches、封装切分支/隔离草稿状态，防 Threads.tsx 超限)
  ├── features/thread/composer-branch-control.tsx    (已签字：合二为一极简分支/工作区单控件)
  ├── features/thread/composer-context-strip.tsx     (已签字：3 控件上下文条，接线完成后删旧回退分支)
  ├── components/workbench/project-worktrees-section.tsx (已签字：设置页极简清理清单)
  ├── components/workbench/project-settings-dialog.tsx   (已签字：接入工作树清理分区)
  └── components/workbench/sidebar-thread-item.tsx       (已签字：T3 风格扁平两行，图标区分主目录/工作树)
```

## 开发前检查

### 1. 模块归属与过载适配
- **Host Git 写操作唯一归属**：新建 `apps/server/src/runtime/workspace-git.ts`，收口所有分支查询、主目录状态、`checkout`、`worktree add/remove` 与 squash-merge 树差异判定；不塞入 `apps/server/src/runtime/workspace.ts`（当前 199 行）或 `runtime-host.ts`（当前 244 行）。
- **Desktop 过载防护（>400 行红线）**：`apps/desktop/src/features/thread/Threads.tsx` 当前已达 **391 行**（紧贴 C18 400 行上限）。阶段 2 接线时严禁将分支查询、隔离草稿状态与变更回调写进 `Threads.tsx`；必须抽离独立 Hook `apps/desktop/src/features/thread/use-workspace-branches.ts`，`Threads.tsx` 仅做最小 props 透传（控制在 ≤ 398 行）。
- **已签字 UI 组件均远低于 400 行**：`composer-branch-control.tsx`（290 行）、`composer-context-strip.tsx`（235 行）、`project-worktrees-section.tsx`（168 行）、`project-settings-dialog.tsx`（95 行）。

### 2. 实现选择（复用 / 扩展 / 外部适配 / 自建）
- **复用 + 扩展原生 `git` CLI（无第三方 Git 库）**：沿用 `apps/server/src/runtime/workspace.ts` 既有 `execFile("git", ..., { env: gitEnv, timeout, windowsHide: true })` 封装，新增分支与 worktree 命令。无需引入 `isomorphic-git` 或 `nodegit`（后者存在原生编译与 worktree 兼容性差的问题）。
- **外部工具约束**：依赖宿主环境 Git ≥ 2.31（支持 `worktree list --porcelain -z`、`--path-format=absolute`、`--lock --reason`）；所有 Git 失败透传可诊断的 `RuntimeError` 错误码与截断 stderr；若环境缺少 Git，非 Git 路径正常降级为普通目录。

### 3. 互斥阶段与非法转换
草稿与线程的工作区/分支状态机严格受以下转换约束：

| 当前状态 | 允许操作 | 拒绝操作（服务端强校验） |
| --- | --- | --- |
| **Draft · 主目录** | 切换本地空闲分支、`checkout -b` 新建分支、选已有可用 worktree、切到「隔离工作树」模式并选起点分支 | 切到已被其他 worktree 占用的分支（返回 `Git:BranchOccupied`）；主目录有未提交改动时切换已有分支（返回 `Git:DirtyWorkingTree`，但允许 `checkout -b`）；主目录有运行中 Run 时切分支（返回 `Workspace:Busy`） |
| **Draft · 隔离工作树** | 切换起点分支、切回主目录或已有 worktree；发送首条消息时原子执行 `createWorktree` → `launch` | 传递不存在的 `baseBranch`（返回 `Git:BranchNotFound`）；非 Git 项目请求隔离（返回 `Workspace:NotGitRepository`） |
| **Draft · 已有工作树** | 切回主目录、选其他 worktree 或切到「隔离工作树」 | 在只读或失效槽位启动写权限 Run（沿用现有 `Runtime:PolicyNotAllowed` / `Runtime:WorktreeUnavailable`） |
| **已发消息 · 空闲且工作区有效** | 只读展示项目与当前分支；无项目通用对话允许首次绑定项目/工作区 | 发起“新建隔离工作树”或随意跨工作树重绑 |
| **已发消息 · 原工作树已清理/失效** | 解锁工作区选择，允许重绑到主目录或其他可用 worktree 后继续发送 | 在已失效目录直接发消息（服务端 `prepare` 返回 `Runtime:WorktreeUnavailable`） |
| **任意态 · 有 `queued`/`running` Run** | 只读查看 | 切分支、改绑工作区、清理该工作树（全部返回 `Workspace:Busy`） |

### 4. 旧入口退役与反熵分级
- **`code-retirement`（Slice 4 同切片 `delete-first`）**：
  - `apps/desktop/src/features/thread/composer-context-strip.tsx` 中保留的旧 `Menu.Root` 槽位回退分支，目前仅在 Slice 1 过渡期供尚未接线的 `Threads.tsx` 与旧 Story 使用；在 Slice 4 完成 `Threads.tsx` 真实接线后，同切片直接移除该回退分支与临时桥接类型 `workspace-branch-types.ts`（改为直接消费 `@workloom/contracts` 正式导出）。
  - 留存三元组（仅限 Slice 1 → Slice 4 跨切片过渡期）：留存理由为保证 Slice 1 UI 签字阶段零破坏主路由；观察判据为 `rg "branchControl" apps/desktop/src` 确认 `Threads.tsx` 与全部 Story 均已迁入统一契约；撤旧条件与责任人为 Slice 4 实施完成后同 PR 清理。
- **`persistent-state` 安全边界（不触及删表/删业务行）**：
  - 清理工作树仅删除磁盘 checkout 目录（非 DB 真值）及该活跃 `worktree_slots` 行（已失效外部槽位可重建）；`threads`、`runs`、`thread_inputs` 零删除、零 schema 迁移，不触发破坏性 DB 变更。
  - 删除工作树目录本身在磁盘上不可逆：前端强制经过设置页内联确认块（脏树必须显式开启「丢弃未提交改动并强制清理」开关才解锁提交），服务端同时独立二次校验 `activeRun`、主目录不可删与 `dirty && !force` 拒绝。

## 接口契约与状态机

### 1. 新增/扩展 Contracts（`packages/contracts`）
- **`projects.gitOverview`**：`GET /api/projects/{projectId}/git-overview`
  - 输出：`{ isGit: boolean, branch: string | null, head: string | null, dirty: boolean }`
- **`projects.listBranches`**：`GET /api/projects/{projectId}/branches`
  - 输出：`{ currentBranch: string | null, dirty: boolean, items: Array<{ name: string, isCurrent: boolean, occupiedSlotId: string | null }> }`
  - 规则：并发读取 `git for-each-ref --format=%(refname:short) refs/heads` 与 `git worktree list --porcelain -z`，排除主目录本身后为被其他 linked worktree 占用的分支填充 `occupiedSlotId`（优先复用已登记 ID，外部新发现 worktree 按规范化路径派生稳定槽位并同步登记）。
- **`projects.checkoutBranch`**：`POST /api/projects/{projectId}/branches/checkout`
  - 输入：`{ branch: string, create?: boolean }`
  - 守卫顺序：① 项目 `active` 且为 Git 仓库；② `requireMainCheckoutIdle(projectId)`（主目录无 `queued`/`running` Run）；③ 校验目标分支未被其他 worktree 占用；④ 若 `!create`，检查主目录 `git status --porcelain --untracked-files=normal` 必须干净；⑤ 执行 `git checkout <branch> --` 或 `git checkout -b <branch>`；⑥ 返回最新 `gitOverview`。
- **`projects.removeWorktree`**：`POST /api/projects/{projectId}/worktree-slots/{worktreeId}/remove`
  - 输入：`{ force: boolean, deleteMergedBranch: boolean }`
  - 守卫与执行顺序：
    1. 校验目标非项目主目录（主目录永不可删）；
    2. 校验该 `worktreeId` 无 `queued`/`running` Run（永远不可强删运行中工作树）；
    3. 检查目录脏状态（`-c status.showUntrackedFiles=normal status --porcelain`），若脏且 `!force` 返回 `409 Git:DirtyWorkingTree`；
    4. 执行 `git worktree remove [--force] -- <checkoutPath>`（目录已被外部移除时降级执行 `git worktree prune`）；
    5. 从 `worktree_slots` 移除该槽位记录（历史 `threads` 与 `runs.first_context_json` 完整保留）；
    6. 若 `deleteMergedBranch === true` 且目标分支非主目录当前分支：先尝试 `git branch -d <branch>`；若因 squash merge 失败，再通过临时提交/树对比确认无未合并差异后才 `git branch -D <branch>`，仍有未合并提交则保留分支并在响应中返回 `branchDeleted: false, branchPreservedReason: "unmerged"`。
- **`threads.launch` 扩展**（`packages/contracts/src/runtime/thread-contract.ts`）：
  - `binding` 支持在 `projectId !== null && worktreeId === null` 时附带可选 `isolateWorktree?: { baseBranch: string }`；
  - 服务端在事务外先用 `--lock --reason wl-create-<uuid>` 创建 `~/.workloom/worktrees/<repoSlug>/<branchSlug>`（分支名确定性生成 `wl/<yyyymmdd>-<6位hex>`，`git worktree add --no-track -b <branch> <path> <baseBranch>`），成功后登记 `worktree_slots` 并原子写入 `threads` + 首个 `Run`；若后续入库或预检失败，自动 `unlock` 并回滚删除新建目录与临时分支。

### 2. 前端同步与错误恢复
- `use-workspace-branches.ts` 持有 TanStack Query 的 `gitOverviewQuery`、`branchesQuery` 与 `slotsQuery`，切分支/清理成功后精确失效三者与 `threadsQuery`。
- 刷新失败时保留 TanStack Query 旧缓存数据，通过 `ComposerBranchControl` 内联红条 + 「重试」按钮恢复，不清空界面。
- `draft-store.ts` 为草稿增加轻量的 `isolateInWorktree: boolean` 与 `isolateBaseBranch: string | null`（切项目时自动重置为 `false`）。

## 长期真值提炼目标

Slice 2–4 合入并通过实页验收后，将本计划中的稳定规则同步回以下正式文档，并执行 `pnpm run plan:archive 252 <pr>`：
1. [docs/architecture/02-runtime-and-providers.md](../../../../docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)：更新“Worktree 槽位仅外部 CLI 建删”旧表述，补充「底栏合二为一分支/工作区控件」「首发惰性建 worktree」「设置页安全清理与历史线程保底」规则。
2. [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md#62-统一对话框unified-composer--对齐-t3-code)：更新 `ComposerContextStrip` 描述为 3 控件极简形态与发消息后只读态。
3. [docs/product/glossary.md](../../../../docs/product/glossary.md)：按需复核「工作树槽位（WorktreeSlot）」条目描述（无需新造多余术语）。
