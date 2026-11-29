---
type: dev-plan
issue: 84
milestone: Governance
track: foundation
code_status: implemented
verify_status: verified
prs: []
created_at: 2026-11-29
updated_at: 2026-11-29
task_type: 交付工具链与流程路径治理
status: active
---

# #84 建立跨宿主交付工具链（`pnpm delivery`）、分支/主仓门禁与 L0–L3 路径对齐

所属 [Issue #84](https://github.com/cacayue/workloom/issues/84)（Open · `Governance` · `track:foundation` · `type:chore` · `state:ready`）。
基线：`chore/issue-84-delivery-tooling`，HEAD `4c2fc0a0db8be0a60473fe1a81020c3bd7c64737`（派生自 `milestone/m1.3`）。
依据：[计划目录与格式](../../README.md) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [工程与写作规范](../../../handbook/standards/engineering-and-writing.md)。

## 1. 目标、已定决策与范围边界

消除 Agent 在分支命名、主工作区原地切分支、PR 创建/监控/合并策略与合入后主分支同步上的自由发挥，同时坚持 **Unix 哲学（单一职责、策略与机制分离、沉默与响亮修复）与奥卡姆剃刀原则**：

- **不替代 T3，且更换宿主（Claude Code / Codex CLI / 纯终端 / 未来 Workloom Host）同样支持**；
- 确定性规则、Git 基线同步/推送/合入后快进更新与 `.githooks` 硬门禁收口在仓库内；
- Worktree 绑定与 PR 创建/监听/合并通过「默认吐扁平 JSON 参数给宿主原生工具 vs `--exec` 纯 CLI 兜底」自然解耦，不造自定义重型信封协议、不建本地 MCP Server、不预拆碎片子目录。

### 已拍板核心决策（Q1–Q7）

| 编号 | 决策项 | 已确认结论 |
| --- | --- | --- |
| **Q1** | 分支命名与单号绑定 | 统一锁定 `<type>/issue-<N>-<slug>`（`<type>` 限 `feat\|fix\|docs\|refactor\|chore\|test`），禁用 `t3/*` 等宿主前缀及无单号切片分支；**一 Issue 一主分支**（同 Issue 已存在分支时工具返回复用，多分支冲突时阻断）。 |
| **Q2** | 主工作区防切分支门禁 | `.githooks/pre-commit` 与 `.githooks/pre-push` **硬拦截** `!isWorktree` 时的非 `milestone/*` 切片提交与推送；仅留显式环境变量 `WORKLOOM_ALLOW_ROOT_SLICE=1` 作极端人工应急。 |
| **Q3** | PR 合并与合入后同步 | 切片 PR（→ `milestone/<id>`）与里程碑收口 PR（→ `dev`）统一锁定 **`merge` commit**（兼容 `git branch --merged` 纯本地安全判定）；`sync` 与 `--cleanup` 保持显式分层，不随 `pr merge` 自动删分支。 |
| **Q4** | 一期工具形态 | 零依赖 Node 24 CLI（单文件 `scripts/delivery.mjs`）+ 扩展 [scripts/flow-context.mjs](../../../../scripts/flow-context.mjs) + 1 行 `worktree:setup` + L0–L3 文档/Skill 宿主能力映射表（一期不做 MCP Server）。 |
| **Q5** | `--slug` 与 `--type` 推导 | `--slug` 必填英文短词（正则 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，长度 `2..48`）；`--type` 默认从 `gh issue view <N>` 标签自动推导（`type:feature→feat`、`type:bug→fix`、`type:docs→docs`、`type:refactor→refactor`、`type:chore→chore`），缺失或离线时显式报错要求传 `--type`，不静默猜测。 |
| **Q6** | `push` 内置快检门禁 | `pnpm delivery push` 默认先运行 `pnpm run check:fast`，绿灯才 `git push -u origin HEAD`（提供 `--skip-check` 显式跳过）。 |
| **Q7** | 测试编写授权（4B） | **显式授权 4B 单元测试**：新增 `scripts/__tests__/flow-and-delivery.test.mjs`，重点覆盖全部**反向拦截案例**，并接入 [vitest.config.mts](../../../../vitest.config.mts) 防空跑。 |

### 当前阶段授权与不包含项

- **本轮授权（计划审查阶段）**：仅在当前独立 Worktree 落盘未提交的本 `PLAN.md` 供人工审阅；不修改任何既有文件（含 `docs/dev-plan/README.md`、`PROGRESS.md`），不执行 `commit` / `push` / 开 PR / 评论。
- **不包含项**：不修改 `apps/*` 或 `packages/*` 产品源码；不新增 `.agents/servers/` 本地 MCP 服务；不预拆 `scripts/delivery/*.mjs` 多文件子目录；不增删 `SKILL.md` 或修改其 frontmatter（保持 `pnpm skills:check` 零漂移）；不在本单擅自清理历史遗留分支 `docs/issue-76-provider-policy-plan`。

## 2. 工具链与门禁设计（代码侧 · 极简版）

### 2.1 扩展 [scripts/flow-context.mjs](../../../../scripts/flow-context.mjs)（单一策略真源 + 硬门禁）

将分支命名与门禁判定作为纯函数集中维护在 [scripts/flow-context.mjs](../../../../scripts/flow-context.mjs) 并导出，由 `.githooks` 与 `scripts/delivery.mjs` 共同导入，保证命名与拦截零漂移：

- **分支分类与校验 `classifyBranch(branch)`**：
  - `main` / `dev` → `{ role: 'protected' }`
  - `^milestone/m\d+(?:\.\d+)?$` → `{ role: 'milestone', milestoneCode }`
  - `^(feat|fix|docs|refactor|chore|test)/issue-([1-9]\d*)-([a-z0-9]+(?:-[a-z0-9]+)*)$`（且 `slug.length` 在 `2..48`）→ `{ role: 'slice', valid: true, type, issue, slug }`
  - `null` → `{ role: 'detached' }`
  - 其余任意分支（含 `t3/*`、`docs/reference-refresh`、大写/中文/下划线/非法单号 `issue-0`）→ `{ role: 'slice', valid: false, reason }`
- **提交门禁 `evaluateCommitGuard(branch, files, directPackages, options)`**：
  - `options = { isWorktree = true, allowRootSlice = false }`（CLI 实际运行时传入真实的 `isWorktree` 与 `process.env.WORKLOOM_ALLOW_ROOT_SLICE === '1'`）；
  - 当 `!isWorktree && role === 'slice' && !allowRootSlice`：拦截并返回原因码 `ROOT_SLICE_FORBIDDEN`，`actionCmd` 指向 `pnpm delivery start --issue <N> --slug <slug>`（**彻底移除误导性的 `git switch -c`**）；
  - 当 `role === 'slice' && !valid`：拦截并返回原因码 `INVALID_SLICE_BRANCH`，提示规范格式 `<type>/issue-<N>-<slug>` 与 `pnpm delivery start`；
  - 保留既有规则：`BLOCKED_PROTECTED`、`milestone/*` 升级 `PR_REQUIRED`、切片禁暂存 `PROGRESS.md` 与 `docs/dev-plan/README.md`。
- **推送门禁 `evaluatePushGuard(stdinText, context)`**：
  - 在拦截直推 `refs/heads/dev`、`refs/heads/main` 的基础上，同步校验当前分支（当推送非删除引用时）：拦截主工作区切片推送（`ROOT_SLICE_FORBIDDEN`）与不合规切片分支名推送（`INVALID_SLICE_BRANCH`）。
- **探针复用 `pnpm flow`**：
  - 直接在现有 `pnpm flow` 输出补充 `worktree: yes|no`、`branch_valid: ok|invalid`（及 `issue: #<N>`），复用现有探针，不新建重复的 `verify-workspace` 命令。

### 2.2 新增 `scripts/delivery.mjs`（4 个不可再分的动词）

单文件零依赖 Node 24 ESM 脚本（`node:child_process`、`node:fs`、`node:path`、`node:util`），全部子命令支持 `--json`（扁平 JSON，与 `pnpm flow --json` 同风格）和写操作 `--dry-run`。导出纯规划/裁决函数供 4B 单测直接验证：

| 动词 | 参数 | 脚本直接完成的确定性工作 | 默认模式（宿主优先）vs `--exec`（CLI 兜底） |
| --- | --- | --- | --- |
| **`start`** | `--issue <N> --slug <slug> [--type <t>] [--base <ref>] [--exec]` | ① 校验主工作区干净；② 解析基线（默认当前活跃 `milestone/<id>`），执行 `git fetch origin <base>` 并对主仓基线做安全 `--ff-only` 同步（有分歧立即阻断）；③ 推导并校验唯一规范分支名；④ 查本地分支与 `git worktree list --porcelain`：同 Issue 已存在返回 `action: "reuse"`，遗留多条同 Issue 分支返回 `CONFLICT_MULTIPLE_BRANCHES` 退出码 `1`。 | **默认**：输出扁平 `{ action, branch, base, head, existingWorktree }`，直接喂给宿主原生 Worktree 工具（如 T3 `t3_worktree_handoff` / Claude `EnterWorktree`）。<br>**`--exec`**：若 `action === "create"`，执行 `git worktree add -b <branch> .worktrees/<slug> <base>` 并运行 `pnpm run worktree:setup`。 |
| **`push`** | `[--skip-check] [--allow-milestone]` | ① 校验非主仓切片且分支名合规（`milestone/*` 需显式 `--allow-milestone`，`main`/`dev` 恒拦截）；② 校验工作区干净；③ 校验相对基线存在未推提交；④ 默认执行 `pnpm run check:fast`（`--skip-check` 可跳过）；⑤ 执行 `git push -u origin HEAD`（绝不隐式 `--force`）。 | 全宿主统一执行，输出 `{ branch, head, base }`。 |
| **`pr`** | `<create\|status\|watch\|merge> [pr] [--base <ref>] [--draft] [--interval 30] [--timeout 1800] [--exec]` | - `create`：从分支提取 `#N`，**自动锁定 `base`**（切片→活跃 `milestone/<id>`，里程碑分支→`dev`），按提交与 `close_policy` 组装 `title`/`body`；<br>- `status`：无阻塞聚合 PR `headSha`、checks、review 决策、未解决评论、冲突状态，计算 `ready` 与 `blockers`；<br>- `watch`：供无原生监听宿主使用的退避轮询，状态变更/就绪/阻塞/超时立即退出；<br>- `merge`：强校验 `expectedHeadSha` 一致、必选 checks 全绿、无未解决阻塞评审、目标 `base` 合法，**锁定 `method: "merge"`**。 | **默认**：`create` / `merge` 输出扁平参数供宿主原生工具（如 T3 `pull_request_create` / `pull_request_merge`）；`status` 配合宿主原生 `watch_pull_request` 做就绪裁决。<br>**`--exec`**：直接调 `gh pr create` / `gh pr merge --merge --match-head-commit <sha>`；无原生监听宿主调 `pr watch`。 |
| **`sync`** | `[--cleanup] [--dry-run]` | ① `git fetch origin --prune`；② 无切换快进本地 `dev`/`main`（`git fetch origin dev:dev main:main`，失败只提示不覆盖）；③ 检查主工作区干净且位于 `milestone/<id>` 时执行 `git -C <mainRoot> merge --ff-only origin/milestone/<id>`（主仓脏或非快进立即阻断退出码 `1`）；④ `--cleanup` 仅对 `git branch --merged <base>` 且**未被任意活跃 Worktree（含外部宿主托管目录）占用**的本地分支执行 `git branch -d`，并清理干净的 `.worktrees/*` 目录与 `git worktree prune`。 | 全宿主统一执行（绝不删运行中的外部宿主 Worktree，绝不使用 `git branch -D`）。 |

**统一退出码契约**：`0` = 成功 / 就绪；`1` = 策略或门禁拦截（`stderr` 含原因码与唯一修复命令）；`2` = 参数错误或 `git` / `gh` / 环境异常；`3` = `pr watch` 超时或需人工介入（冲突 / `CHANGES_REQUESTED`）。

### 2.3 配置与门禁接线

- [package.json](../../../../package.json)：`scripts` 新增 2 项：
  - `"delivery": "node scripts/delivery.mjs"`
  - `"worktree:setup": "pnpm install --frozen-lockfile --prefer-offline && pnpm run prepare"`（仓库单一事实源；T3 项目 `runOnWorktreeCreate` 仅作为 1 行薄触发器调用它，脱离 T3 无损失；合入 `milestone/m1.3` 后再按授权挂接 T3 项目设置）
- [vitest.config.mts](../../../../vitest.config.mts)：在 `test.projects` 追加显式内联项目 `{ test: { name: "scripts", environment: "node", include: ["scripts/__tests__/**/*.test.mjs"], passWithNoTests: false } }`。
- [scripts/check-fast.mjs](../../../../scripts/check-fast.mjs)：当变更文件命中 `scripts/**/*.mjs` 时，触发 `pnpm exec vitest run --project scripts`，确保改脚本即时跑单测。
- [.oxlintrc.json](../../../../.oxlintrc.json)：测试规则 override 补入 `"**/*.test.mjs"`（启用 `vitest/expect-expect`、`vitest/no-focused-tests` 等，禁止空断言测试）。
- [knip.jsonc](../../../../knip.jsonc)：保持 `scripts/*.mjs` 入口不变（不增子目录，无需改 `project`；若 Knip 扫描 `scripts/__tests__/` 则仅按需确认测试文件归属，不加假读取）。

## 3. 4B 单元测试与反向案例矩阵（防空跑）

在 `scripts/__tests__/flow-and-delivery.test.mjs` 编写零网络、零污染主仓的纯函数单测（全部通过 `pnpm test` 的 `scripts` 项目运行，且 `passWithNoTests: false` 强制至少执行 1 个断言；交付时核对输出中 `scripts` 项目实际执行用例数 > 0）。

| 覆盖域 | 正向基线 | 必须验证的反向拦截案例（Negative Cases） |
| --- | --- | --- |
| **分支命名与推断** | `feat/issue-84-delivery-tooling`、`milestone/m1.3` 合法；`type:bug→fix`、`type:feature→feat` | ① 拒绝宿主前缀 `t3/foo-bar`；② 拒绝无单号 `docs/reference-refresh`；③ 拒绝非法单号 `feat/issue-0-a` / `feat/issue-x-a`；④ 拒绝中文/大写/下划线/双连字符/超长（>48）/过短（<2）slug；⑤ 拒绝非法前缀 `feature/issue-1-a`；⑥ Issue 无 `type:*` 标签且未显式传 `--type` 时必须报错，绝不静默回退 `feat`。 |
| **单 Issue 防分裂** | 全新 `#99` 返回 `action: "create"`；同分支已存在返回 `action: "reuse"` | ① 本地已存在 `feat/issue-76-provider-policy` 时，以 `--issue 76 --type docs --slug plan` 请求必须返回 `reuse` 原分支，拒绝新建第二条；② 本地同时存在 `docs/issue-76-plan` 与 `feat/issue-76-slices`（复现 #76 现场）时，必须返回 `CONFLICT_MULTIPLE_BRANCHES` 并列出冲突清单。 |
| **`flow-context` 提交与推送门禁** | 独立 Worktree + 合规切片放行；主仓 `milestone/m1.3` 单包小修放行 | ① **主仓切切片分支**：`!isWorktree` + `feat/issue-84-x` 必须拦截（`ROOT_SLICE_FORBIDDEN`），且 `actionCmd` 不得含 `git switch -c`；仅 `allowRootSlice: true` 才放行；② **Worktree 非法分支名**：`isWorktree` + `t3/foo` 必须拦截（`INVALID_SLICE_BRANCH`）；③ `dev` / `main` 拦截提交与推送；④ `milestone/*` 触碰 `packages/**` / `scripts/**` / 双应用包升级 `PR_REQUIRED`；⑤ 切片暂存 `PROGRESS.md` 或 `docs/dev-plan/README.md` 必须拦截；⑥ `pre-push` 拦截直推 `dev`/`main`、拦截推不合规分支名与主仓切片推送；⑦ 非法 commit message（缺后缀/错前缀）必须拦截。 |
| **PR 就绪与合并策略锁** | 切片 PR 指向活跃 `milestone/m1.3`、checks 全绿、SHA 匹配 → `ready: true, method: "merge"` | ① 切片 PR `base` 误指 `dev` 或 `main` → `WRONG_BASE_BRANCH` 拦截；② 里程碑收口 PR `base` 误指 `main` → 拦截；③ `headSha !== expectedHeadSha` → `HEAD_MOVED` 拦截；④ failing/pending check、`CHANGES_REQUESTED`、未解决 review thread 或 `CONFLICTING` → 逐项返回 `ready: false` 与精确 `blockers`；⑤ 任何输入均不得产出 `squash` / `rebase`。 |
| **`sync` 主仓同步与清理安全边界** | 主仓干净 + 分支已合入 + 无 Worktree 占用 → 生成快进与 `git branch -d` 计划 | ① 主仓 `dirty: true` → 阻断主仓快进，绝不生成破坏性 reset/checkout；② 本地分支未在 `mergedLocalBranches` 中 → `--cleanup` 必须跳过（`NOT_MERGED`），绝不走 `-D`；③ 分支被任意 Worktree（尤其外部宿主路径如 `~/.t3/worktrees/...`）检出 → 必须跳过（`ACTIVE_WORKTREE`）。 |

## 4. L0–L3 文档与 Skill 路径对齐清单

严格保留既有锚点与所有 `SKILL.md` frontmatter（[scripts/sync-skills.mjs](../../../../scripts/sync-skills.mjs) 校验 `themes` 计数与 `CATALOG.md` 零漂移）。

### 宿主能力映射表（落入 L2 唯一真源，主流程不绑定宿主品牌）

| 抽象能力槽位 | T3 Code | Claude Code | 未来 Workloom Host | 纯 CLI 兜底（仓库自带） |
| --- | --- | --- | --- | --- |
| 单线程迁入 Worktree | `t3_worktree_handoff` | `EnterWorktree` | 原生槽位迁移 | `pnpm delivery start ... --exec` |
| 并行子任务 Worktree | `delegate_task(isolation:"worktree")` | `Agent(isolation:"worktree")` | 并行 Run 隔离 | `pnpm delivery start ... --exec` |
| Worktree 依赖初始化 | 项目脚本触发 `pnpm run worktree:setup` | 钩子/命令执行 `pnpm run worktree:setup` | 钩子触发 `pnpm run worktree:setup` | `--exec` 自动执行 `pnpm run worktree:setup` |
| PR 创建 / 监控 / 合并 | `pull_request_create` / `watch_pull_request` / `pull_request_merge` | 无原生 → 降级 CLI | 原生或降级 CLI | `pnpm delivery pr create/watch/merge --exec` |

### 逐文件精确改造对照表（共 8 处）

| 层级 | 目标文件 | 当前漏口 | 拟调整内容 |
| --- | --- | --- | --- |
| **L0** | [AGENTS.md](../../../../AGENTS.md) | 仅提 `pnpm flow`，未写主仓禁切切片分支与 `pnpm delivery` | 保持 ≤ 35 行，补 1 条硬协议：主仓常驻 `milestone/<id>` 禁切切片分支；Track B 的开工、推送、PR 与合入同步走 `pnpm delivery <start\|push\|pr\|sync>`。 |
| **L2** | [issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) | 缺分支命名 SSOT、`#选择-worktree` 漏单线程流 1 落盘迁入路径、缺宿主能力映射与 PR/sync 约定 | 保留 4 个既有锚点；确立 `<type>/issue-<N>-<slug>` 与一 Issue 一分支规则；重写 `#选择-worktree`（覆盖流 1 落盘与流 3 编码）并放入 4 行宿主能力映射表；收口 `push` / `pr`（锁 `merge` commit）/ `sync`。 |
| **L1** | [workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) | 红线 1 仅卡 Issue，未卡独立 Worktree | 保留 frontmatter；红线 1 明确 Track B 一切写入（含 ADR/`PLAN.md`）须先绑 Issue 且位于独立 Worktree（先 `pnpm delivery start`），禁止主仓切分支。 |
| **L1** | [design-and-plan.md](../../../../.agents/skills/workloom-guide/flows/design-and-plan.md) | `1.4` 落盘未挂 Worktree 门禁；`2.4` 硬编码 `delegate_task` | `1.4` 补硬前置：获建单与落盘授权后，建 Issue → `pnpm delivery start` → 按 L2 映射表迁入 Worktree 再写 ADR/`PLAN.md`/`proposal.md`；`2.4` 改为引用 L2 映射表去宿主耦合。 |
| **L1** | [execute-and-review.md](../../../../.agents/skills/workloom-guide/flows/execute-and-review.md) | `3.1` 未串联 `delivery start`；`3.5` 未串联 `push`/`pr`/`sync` | `3.1` 补非 `DIRECT_FIX` 先跑 `pnpm delivery start`；`3.5` 按授权依次衔接 `pnpm delivery push`、`pr`、`sync [--cleanup]`。 |
| **L3** | [worktree-management/SKILL.md](../../../../.agents/skills/delivery-operations/worktree-management/SKILL.md) | 仍以手工 `git worktree add` 为主 | 保留 frontmatter；瘦身为 `pnpm delivery start` + L2 宿主能力映射表 + `pnpm run worktree:setup`。 |
| **L3** | [clean-branches-and-worktrees/SKILL.md](../../../../.agents/skills/delivery-operations/clean-branches-and-worktrees/SKILL.md) | 手工步骤与旧 `wt/*` 示例为主 | 保留 frontmatter；顶部新增推荐快路 `pnpm delivery sync --cleanup`，手工步骤作异常排查兜底，对齐 `<type>/issue-<N>-<slug>` 示例。 |
| **L3** | [branch-and-fast-verify.md](../../../../.agents/skills/workloom/guidance/engineering/branch-and-fast-verify.md) | 缺少分支名校验、主仓拦截与 `pnpm delivery` 指引 | 保持 ≤ 50 行与有效相对链接；补齐分支名规范、主仓禁切切片拦截与 `pnpm delivery` 修复指引。 |

## 5. 有序实施步骤、验证命令与回退条件

获人工审阅与实施授权后，按以下 5 步顺序执行：

| 步骤 | 改动对象 | 验证命令与预期结果 | 回退条件 |
| --- | --- | --- | --- |
| **1 · 策略真源与门禁** | 改造 [scripts/flow-context.mjs](../../../../scripts/flow-context.mjs) | `pnpm flow` 与 `pnpm flow --json` 输出含 `isWorktree`、`branchValid`；临时校验主仓切片/非法分支名判定返回 `commitAllowed: false` 且无 `git switch -c`。 | 若误拦合法 `milestone/*` 直修或合法 `chore/issue-84-delivery-tooling` 切片提交，暂停下游步骤先修正判定逻辑。 |
| **2 · 交付 CLI 与接线** | 新增 `scripts/delivery.mjs`；更新 [package.json](../../../../package.json)、[vitest.config.mts](../../../../vitest.config.mts)、[scripts/check-fast.mjs](../../../../scripts/check-fast.mjs)、[.oxlintrc.json](../../../../.oxlintrc.json) | 实测 `pnpm delivery start --issue 84 --slug delivery-tooling --json`（命中当前分支应返回 `reuse`）、`pnpm delivery pr status --json`（无 PR 时清晰报错）、`pnpm delivery sync --dry-run --json`（只读预览不改仓）。 | 若 `oxlint`、`knip` 或 `check:fast` 报错，或 CLI 在只读模式下产生副作用，立即回退修复。 |
| **3 · 4B 单元测试（正反案例）** | 新增 `scripts/__tests__/flow-and-delivery.test.mjs` | 运行 `pnpm exec vitest run --project scripts` 与 `pnpm test`；核对输出明确包含 `scripts` 项目且全部正反案例执行通过（用例数 > 0，非空跑）；确认刻意破坏一条反向断言能正确报红。 | 若 `pnpm test` 未执行 `scripts` 项目或出现跳测/空跑，先修 [vitest.config.mts](../../../../vitest.config.mts) 配置再继续。 |
| **4 · L0–L3 文档与 Skill** | 更新第 4 节所列 8 处文档与 Skill | 运行 `pnpm skills:check`（0 broken links, 0 stale catalog, 0 legacy terms）、`pnpm guidance validate`；`git diff` 核对所有 `SKILL.md` frontmatter 未改、L2 4 个锚点完整。 | 若出现断链、`CATALOG.md` 漂移或锚点丢失，立即修复对应文件。 |
| **5 · 全量 L2 门禁与手工钩子实测** | 全工作区核验（不改 `PROGRESS.md` 与 `docs/dev-plan/README.md`） | 运行 `pnpm run check:fast`、`pnpm run check && pnpm test` 全部绿灯；用只读输入验证 `node scripts/flow-context.mjs --guard-push` 对 `dev`/`main`/非法分支名均返回退出码 `1`。 | 任一门禁失败保留现场修复，严禁 `--no-verify` 或放宽规则。 |

## 6. 坐标与待人工审阅确认项

- **当前计划坐标**：
  - Worktree：`/home/cacayue/.t3/worktrees/MyAgent/chore-issue-84-delivery-440bd856aada3860`
  - 分支：`chore/issue-84-delivery-tooling`（基线 `milestone/m1.3 @ 4c2fc0a0`）
  - 主工作区：`/home/cacayue/Workspaces/MyAgent`（保持干净在 `milestone/m1.3 @ 4c2fc0a0`）
- **待人工审阅确认项**：
  1. 审阅本 `PLAN.md` 后，是否**授权按第 5 节实施**（含 4B 单测 `scripts/__tests__/flow-and-delivery.test.mjs`）？
  2. 实施与全量 L2 验证通过后，本轮授权做到哪一步：**仅本地提交**、还是**推送并开 PR 到 `milestone/m1.3`**？（默认不合入；T3 项目 `runOnWorktreeCreate` 建议等合入 `milestone/m1.3` 后再挂接，避免未合入前其他 Worktree 找不到 `worktree:setup`。）
