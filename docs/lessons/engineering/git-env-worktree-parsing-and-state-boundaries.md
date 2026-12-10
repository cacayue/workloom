# Git 环境基线、Worktree 解析与反过度设计状态边界

> **审计基线**：`milestone/m1.5`（`7fbc5121`） · **涉及 MECE 领域**：D1（契约）、D2–D5（运行/持久化/Provider/Git 工作区）、D7–D9（桌面/设计/治理脚本）
> **状态**：工程经验与自检清单（非新增门禁；具体代码改造另走独立实施）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 多个模块各自拼装相同的 Git 清洁环境变量（清除 `GIT_*`、关闭可选锁、固定 locale），或为了复用环境变量导致非相关业务模块产生反向依赖；
- 多个治理/PM 脚本各自解析 `git worktree list --porcelain -z`，且部分解析器遗漏 detached HEAD 或特殊路径；
- 看到不同层的状态枚举或状态名称相似，就冲动地把持久化枚举、Provider 原生枚举、前端展示样式合并进 `@workloom/contracts`；
- 仅因为某文件高频变更（High Churn）或跨层共变，就提议强行拆层或引入新协调中间层。

## 2. 已证实的“可统一纯逻辑”与源码 / Git 证据

### 2.1 Host 的 Git 环境基线去重（D5，高 ROI）
- **源码与 Git 证据**：
  - [workspace-git.ts](../../../apps/server/src/runtime/workspace-git.ts)（约 L12–L21）与 [workspace-git-diff.ts](../../../apps/server/src/runtime/workspace-git-diff.ts)（约 L8–L14）重复执行“排除继承 `GIT_*`、关闭可选锁、固定 locale”；
  - [turn-checkpoint.ts](../../../apps/server/src/runtime/turn-checkpoint.ts)（约 L16–L27）为了复用环境而反向依赖 Diff 模块（`a8de4d17` 引入 Diff，`1f23e0aa` 引入 checkpoint）。
- **推荐最小抽象**：在 `apps/server/src/runtime/` 提取纯函数 `baseGitEnv(env)`，只封装上述三条共同规则。
- **保留各自策略（不强行统一执行器）**：保留普通 Git 的 5s 超时、Diff 的 10s 超时与 literal pathspec、checkpoint 的总时限/身份/临时 index/hooks 策略。

### 2.2 治理脚本的 Worktree Porcelain 解析去重（D9）
- **源码与 Git 证据**：
  - [scripts/lib/repo.mts](../../../scripts/lib/repo.mts)（约 L42–L53）与 [scripts/pm/git.mts](../../../scripts/pm/git.mts)（约 L25–L35）各自解析 `worktree list --porcelain -z`；PM 侧在 `55de6856` 引入、`3e0bfc4f` 修正，额外依赖 detached checkout 的 HEAD。
- **推荐最小抽象**：在 `scripts/lib/repo.mts` 提取纯解析函数 `parseWorktreeRecords(raw)`，只负责解释 NUL 分隔与字段，不替消费者判断目录存在性或分支可用性，也不合并两处不同的缓冲/stdio 执行器配置。

### 2.3 Worktree 生命周期路径规范化、回滚与大仓库 `maxBuffer`（D5）
- **源码证据**：
  - [workspace-git.ts](../../../apps/server/src/runtime/workspace-git.ts)（约 L19–L22、L52–L66、L114–L143）与 [workspace.ts](../../../apps/server/src/runtime/workspace.ts)（约 L63–L64、L127）。
- **机制事实**：
  1. `createIsolation` 未对 `parent`/`path` 执行 `realpath()` 即落库，若 `worktreesDirectory` 或 `WORKLOOM_HOME` 经过符号链接，`launchThread -> inspectCheckout` 断言 `realpath(root) === root` 必判 `WorktreeUnavailable` 并触发回滚；
  2. `createIsolation().rollback()` 串行执行 `unlock() -> worktree remove -> branch -D`，若 `unlock()` 抛错会短路跳过目录与 `wl/*` 分支清理；
  3. `removeWorktree` 异步清理窗口缺少按 `projectId` 的并发串行锁，且目录损坏（`.git` 缺失）时即使 `force: true` 也无法清理槽位记录；
  4. `searchFiles` 调用 `workspace-git.ts` 的 `git()` 沿用默认 1 MiB `maxBuffer`，大型仓库 `git ls-files` 易触发 `ERR_CHILD_PROCESS_STDIO_MAXBUFFER`。
- **零破坏改法**：`createIsolation` 先 `mkdir` 再 `realpath(parent)` 后拼 `slug`；`rollback()` 各步独立容错（`unlock().catch(() => {})`）；按 `projectId` 串行化 `isolate`/`removeWorktree`/`checkoutBranch` 并在 `force: true` 时允许 prune 损坏槽位；`workspace-git.ts` 提高 `maxBuffer`（如 16 MiB）。

### 2.4 本地 PM 跨分支扫描边界与 GitHub 镜像同步韧性（D9）
- **源码证据**：[scripts/pm/git.mts](../../../scripts/pm/git.mts)（约 L14–L18、L22–L74）、[scripts/pm/gh.mts](../../../scripts/pm/gh.mts)（约 L94–L99）、[scripts/pm/gh-remote.mts](../../../scripts/pm/gh-remote.mts)（约 L48–L66）、[scripts/sync-skills.mts](../../../scripts/sync-skills.mts)（约 L194–L216）。
- **机制事实**：
  1. `pm/git.mts` 扫描全仓所有 `refs/heads/*` 本地分支比对 `docs/work/*.md`，任意未删历史分支或迁移前旧格式文档都会误报 `branchConflict` 或抛错阻断 `pm:check`/`pm:gh sync`；
  2. `pm/gh.mts` 对每个未绑定工作项全量分页拉取 `issues?state=all`（N+1）；`enrichedJsonl` 未按 PR `state` 过滤，已关闭 PR 若晚于开启 PR 交叉引用会覆盖展示；
  3. `sync-skills.mts` 用 `cpSync` 覆写但不清理上游已删除的非 `*-adapter.md` 残留文件。
- **零破坏改法**：`pm/git.mts` 仅扫描活跃 worktree 与活跃交付分支并对旧格式文档告警跳过；`pm/gh` 懒加载复用单次 `marker -> number` 索引并优先选 `OPEN` PR；`sync-skills` 保留 `*-adapter.md` 后清理上游已移除文件。

## 3. 反过度设计边界（看似重复但应保持独立）

以下模式在审计中确认**不应强行抽象或合并**，后续评审遇到类似提议时可直接对照拦停：

1. **三套状态语义保持显式映射，不合并为单一枚举（D2 / D3 / D4）**
   - 契约 Run 状态（[run.ts](../../../packages/contracts/src/runtime/run.ts) L9）、SQLite 持久化约束（[schema.ts](../../../apps/server/src/persistence/runtime/schema.ts) L98–L99、L152）、Provider 原生结果映射（[execution-store.ts](../../../apps/server/src/persistence/runtime/execution-store.ts) L179–L184）属于不同变化轴（例如 native `interrupted` 可映射为 Run `cancelled`）。
2. **UI 视觉词汇不进入 `@workloom/contracts`（D1 / D7 / D8）**
   - [diff-status.ts](../../../apps/desktop/src/features/inspector/diff-status.ts)（L1–L8）分配展示字母与颜色，[workspace-git-diff.ts](../../../apps/server/src/runtime/workspace-git-diff.ts)（L39）产出业务状态分类；两者共享业务枚举值即可，展示元数据留在桌面端，保持 `@workloom/contracts` 浏览器纯净（[ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)）。
3. **高频共变不等于分层错误（D1 / D2 / D7 / D8）**
   - `runtime-host.ts`、`routers.ts`、`contracts/src/index.ts` 的共变属于新增能力时的正常跨层接线（`dd442066` 已收束依赖方向），不应为此多套一层中间层；
   - `conversation-stream.tsx` 与 `story-transport.ts` 的同步修改属于 4A 同构 Story 验收护栏的价值体现，不应以“减少共同修改”为由削弱同构覆盖。

## 4. 验证方式与后续自检清单

### 实施验收
- Host Git 环境去重：对比同一工作区下的分支列表、特殊字符路径的 Diff Patch，以及 checkpoint 前后用户 Git index 不受污染；运行 `pnpm run check:fast && pnpm test`。
- 治理脚本解析去重：使用既有 PM/flow 测试与 `pnpm pm:status`，核对普通分支、detached HEAD、含空格路径与分支冲突场景。

### 后续开发 / 评审自检清单
- [ ] 提取公共模块时，是否只提取了“纯数据构造 / 纯文本解析”，而避免强行合并超时、缓冲、hooks 等差异化执行策略？
- [ ] 是否存在某模块仅为了借用一个小工具而反向依赖不相关业务模块（如 checkpoint 依赖 diff）？
- [ ] 面对相似枚举或高频共变文件时，是否先区分了“重复实现”与“不同变化轴的正常消费/接线”？
