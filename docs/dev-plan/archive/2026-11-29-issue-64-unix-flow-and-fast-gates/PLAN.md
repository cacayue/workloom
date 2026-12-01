---
type: dev-plan
issue: 64
milestone: Governance
track: foundation
code_status: merged
verify_status: verified
prs: [68]
created_at: 2026-11-29
updated_at: 2026-11-29
task_type: 流程门禁与增量快检工具链
status: archived
---

# #64 落地 Unix 流程探针、增量快检与 Git Hooks 门禁工具链

所属 [Issue #64](https://github.com/cacayue/workloom/issues/64)（Open）。基线：`t3/unix-flow-fast-gates`，HEAD `0cd37907335dc238760820824893761826aac7a4`（切自 `milestone/m1.3`）。依据：[计划目录与格式](../../README.md) · [工程与写作规范](../../../handbook/standards/engineering-and-writing.md) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md)；参考对标 `Reference/agent-runtimes/t3code/AGENTS.md`（`check:changed` 与 Worktree 隔离）与 `Reference/agent-runtimes/orca/AGENTS.md`（`check:changed`、`Never --no-verify`、兼容 Worktree / detached HEAD）。

## 目标、授权与边界

- **当前授权**：实施本单、验证并在门禁全部通过后提交 PR 到 `milestone/m1.3`。
- **架构原则**：按 Unix「策略与机制分离、把逻辑叠进数据、沉默原则、最小惊讶、响亮修复」原则，以纯本地零依赖机制替代口头流程记忆。
- **与并行切片 #65 零文件交集**：本单实施阶段严格不修改 `docs/dev-plan/README.md`、`PROGRESS.md`、`AGENTS.md`、`.agents/skills/workloom-guide/**`、`docs/handbook/**`、`.agents/skills/delivery-operations/**`（共享索引与进度投影仅在合入集成节点单点更新）。
- **不包含项**：不修改业务源码（`apps/desktop/src`、`apps/server/src`、`packages/*/src`）；默认不新增、修改或删除任何测试文件（遵守 4A 测试编写边界）。
- **仓库包名核实**：动态读取工作区清单，不硬编码包名。当前实际包名为 [apps/server/package.json](../../../../apps/server/package.json)（`server`）、[apps/desktop/package.json](../../../../apps/desktop/package.json)（`desktop`）、[packages/contracts/package.json](../../../../packages/contracts/package.json)（`@workloom/contracts`）、[packages/provider-core/package.json](../../../../packages/provider-core/package.json)（`@workloom/provider-core`）。

## 1. `scripts/flow-context.mjs`（毫秒级只读 Git 流程探针，`pnpm flow`）

新建 `scripts/flow-context.mjs`，仅使用 Node 24 内置模块（`node:child_process`、`node:fs`、`node:path`）与 `execFileSync('git', ['-c', 'core.quotePath=false', ...args])`，纯本地执行目标 `< 50ms`，绝不联网或调用 `gh`。通过 `import.meta.filename === resolve(process.argv[1] ?? '')` 区分 CLI 与模块导入，导出纯函数 `collectFlowContext`、`evaluateCommitGuard`、`validateCommitMessage` 供 `scripts/check-fast.mjs` 直接复用。

### 1.1 工作区拓扑与变更采集

- **动态发现工作区 DAG**：沿用 [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs) 的扫描方式，读取 `apps/*`、`packages/*` 下各 `package.json`，建立 `dir ↔ name` 映射与 `workspace:*` 反向依赖图（当前：`packages/contracts` 级联 `packages/provider-core`、`apps/server`、`apps/desktop`；`packages/provider-core` 级联 `apps/server`）。
- **双采集模式**：
  - 默认模式（`pnpm flow`、`--json`、`check-fast.mjs`）：执行 `git status --porcelain=v1 -z -uall`，解析工作区与暂存区合并变更，展开新目录内未跟踪文件；按 NUL 分隔正确处理重命名/复制第二路径，并区分磁盘仍存在的 `existingFiles` 与已删除的 `deletedFiles`，避免 `oxlint`/`vitest` 对已删文件报错。
  - 门禁模式（`--guard-commit`）：仅执行 `git diff --cached --name-status -z`，严格按本次暂存集合判定，不因工作区未暂存脏改动误拦合法提交。
- **非 Git / 异常退出**：若当前目录不在 Git 仓库内或 `git` 返回非 0，直接报错并以 `exit 2` 响亮失败，不把异常视作「无改动」。
- **波及面与 `topologyChanged`**：
  - `directPackages`：变更路径直接命中的工作区包目录列表。
  - `cascadePackages`：`directPackages` 沿反向依赖图按拓扑序展开的全部受影响包；若触碰 [tsconfig.base.json](../../../../tsconfig.base.json)、`pnpm-lock.yaml`、`pnpm-workspace.yaml` 或 [.oxlintrc.json](../../../../.oxlintrc.json)，置 `fullTypecheck = true` 覆盖全部工作区包。
  - `topologyChanged`：满足任一条件即为 `true`：① 存在新增（`A`/`??`）、删除（`D`）或重命名（`R`）文件；② 修改了任意 `package.json`、`*/src/index.ts`、[knip.jsonc](../../../../knip.jsonc)、`pnpm-workspace.yaml` 或 `scripts/*.mjs`。

### 1.2 分支与 Worktree 角色轨道判定

通过 `resolve(cwd, git('rev-parse', '--git-dir')) !== resolve(cwd, git('rev-parse', '--git-common-dir'))` 识别独立 Worktree（兼容 `.worktrees/*` 与宿主 `delegate_task(isolation:"worktree")` 创建的托管目录）；通过 `git branch --show-current` 取当前分支（分离 HEAD 时为 `null`）。按以下确定性优先级判定角色与唯一轨道：

| 优先级 | 匹配条件 | `role` | `track` | `commitAllowed` | 说明与硬约束 |
| --- | --- | --- | --- | --- | --- |
| 1 | `branch` 为 `main` 或 `dev` | `protected` | `BLOCKED_PROTECTED` | `false` | 主工作区与独立 Worktree 一律禁止直提；输出 `action_cmd: git switch -c feat/issue-<N>-<slug>`。 |
| 2 | `branch` 匹配 `^milestone/[^/\s]+$` | `milestone` | `DIRECT_FIX` 或 `PR_REQUIRED` | 视改动面而定 | 见下述升级规则；仅含 `PROGRESS.md` 与 `docs/dev-plan/**` 的收口提交标为 `closeoutOnly = true` 并保持 `DIRECT_FIX`。 |
| 3 | `isWorktree === true`、分离 HEAD（`branch === null`）或其余非保护分支（`feat/*`、`fix/*`、`chore/*`、`docs/*`、`t3/*` 等） | `slice` | `PR_WKT_SLICE` | `true`（暂存 `PROGRESS.md` 时为 `false`） | 日常跑 `pnpm run check:fast`，提 PR 前跑 `pnpm run check && pnpm test`；严禁暂存/提交 `PROGRESS.md`。 |

**`milestone/*` 升级为 `PR_REQUIRED` 的触发条件（命中任一项即禁止直提）**：

1. 触碰共享包：`packages/**`。
2. 触碰数据库迁移：`apps/server/drizzle/**`。
3. 触碰依赖清单或锁文件：任意 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`。
4. 触碰根工程脚本或全局配置：`scripts/**`、`.githooks/**`、`.github/**`、`knip.jsonc`、`tsconfig.base.json`、`.oxlintrc.json`、`vitest.config.mts`、`apps/*/tsconfig*.json`。
5. 跨应用包改动：直接触碰超过 1 个工作区包（例如同时改 `apps/server` 与 `apps/desktop`）。

### 1.3 子模式、输出格式与退出码契约

| 命令 | 输出契约 | 退出码 |
| --- | --- | --- |
| `pnpm flow` | 输出 6~7 行 `key: value`：`branch`、`track`、`scope`、`flags`、`verify`、`commit`（禁止直提或受阻时追加 `action`）。 | `0`（非 Git 环境 `2`） |
| `pnpm flow --json` | 单对象 JSON，包含 `schemaVersion: 1`、`branch`、`role`、`isWorktree`、`worktreeName`、`track`、`commitAllowed`、`closeoutOnly`、`reasons`、`actionCmd`、`verifyCmd`、`prePrCmd`、`directPackages`、`cascadePackages`、`fullTypecheck`、`topologyChanged`、`flags`、`files`、`existingFiles`、`lintFiles`、`testTargets`。 | `0`（非 Git 环境 `2`） |
| `pnpm flow --guard-commit` | 允许提交时**静默无输出**；拦截时向 `stderr` 打印原因、最多 10 条违规路径、唯一修复命令（如 `git switch -c ...` 或 `git restore --staged PROGRESS.md`）与 `pnpm guidance retrieve branch-and-fast-verify`。 | `0` 放行；`1` 拦截 |
| `pnpm flow --guard-msg <msg-file>` | 去除 `#` 注释行与 Git scissor 行后校验首行主题。放行 `Merge `、`Revert "`、`fixup! `、`squash! `、`amend! `；其余须匹配 Conventional Commit 前缀 `^(feat\|fix\|chore\|docs\|refactor\|test\|ci\|build\|perf\|style)(\([a-z0-9._,/ -]+\))?!?: .+` 且末尾带 `(#N)`、`(#N, #M)`、`(M1.x)` 或 `(#N \| M1.x)`（兼容本仓多单号历史如 `(#5, #43)`）。放行静默；失败打印合法示例与 `guidance` 指引。 | `0` 放行；`1` 拦截 |

## 2. `scripts/check-fast.mjs`（零参数增量快检器，`pnpm run check:fast`）

新建 `scripts/check-fast.mjs`，零参数运行，直接导入 `scripts/flow-context.mjs` 的 `collectFlowContext({ stagedOnly: false })` 获取当前变更快照，按固定顺序执行以下快检管线（Fail-fast，任一步骤非 0 立即中止）：

1. **`conventions`（必跑）**：执行 `pnpm run check:conventions`，保护工作区 DAG、exports、catalog 与命名约束。
2. **`lint`（按变更文件）**：
   - 若 `.oxlintrc.json` 本身变更，运行全量 `pnpm run lint`；
   - 否则提取 `existingFiles` 中位于 `apps/`、`packages/`、`scripts/` 且匹配 `/\.[cm]?[jt]sx?$/` 的文件，非空时运行 `pnpm exec oxlint ...lintFiles`；无变更源码文件时跳过。
3. **`typecheck`（按波及包拓扑序增量）**：
   - 若 `fullTypecheck === true`，运行 `pnpm run typecheck`；
   - 否则对 `cascadePackages` 按拓扑顺序依次运行 `pnpm --filter <pkg.name> run typecheck`（`pkg.name` 取自真实 `package.json`，如 `server`、`desktop`、`@workloom/contracts`、`@workloom/provider-core`）；无受影响包时跳过。
4. **`knip`（条件触发）**：仅当 `topologyChanged === true` 时运行 `pnpm run check:knip`。
5. **`guidance`（条件触发）**：仅当变更触碰 `.agents/skills/workloom/guidance/**` 或 [scripts/workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs) 时运行 `pnpm guidance validate`。
6. **`test`（按包关联单测）**：
   - 对 `directPackages` 中存在变更源码/测试文件（`<pkgDir>/src/**/*.{ts,tsx,mts,cts}`）的包，运行 `pnpm --filter <pkg.name> exec vitest related <pkgRelFiles> --run --passWithNoTests`（全部 4 个包均已配置 Vitest，见 [vitest.config.mts](../../../../vitest.config.mts)）；
   - 若变更触碰共享包 `packages/*`（如 `@workloom/contracts`），实施时实测根级 `pnpm exec vitest related <changedSrcFiles> --run --passWithNoTests` 是否能跨项目穿透 `apps/server` 测试图；若可穿透则优先启用，否则回退按直接改动包执行并在输出中明示「共享包变更提 PR 前须补跑 `pnpm test`」。

### 2.1 Unix 静默输出与失败导航契约

- **全绿（`exit 0`）**：吞掉所有子进程冗余 `stdout`/`stderr`，仅向 `stdout` 输出单行摘要：
  `OK check:fast [<scopes>: <steps>] <elapsed>s`
  例如：`OK check:fast [server: conventions,lint,typecheck,test] 1.6s` 或无代码变更时 `OK check:fast [none: conventions] 0.2s`。
- **失败（`exit 1`）**：立即向 `stderr` 输出 `FAIL check:fast [<step>] <elapsed>s`，原样透传失败子命令的 `stdout`/`stderr`；若输出尚未包含 `pnpm guidance retrieve`，按失败步骤和关键词追加精确指引（`conventions`/`knip` 复用其自身输出，`oxlint` 复用规则卡匹配，`typecheck` 指向 `typescript-erasable-esm`，`test` 指向 `deterministic-tests`）。
- **缺失依赖兜底**：若当前新派生 Worktree 尚未执行 `pnpm install`（如 `node_modules` 不存在或子命令报 `ENOENT`），直接打印 `FAIL check:fast [env] 当前工作树未安装依赖，请先执行 pnpm install` 并 `exit 1`。

## 3. `.githooks/*` 内核级门禁与 `package.json` 接入

### 3.1 `package.json` 脚本登记

修改 [package.json](../../../../package.json) `scripts` 新增 3 项：

- `"flow": "node scripts/flow-context.mjs"`
- `"check:fast": "node scripts/check-fast.mjs"`
- `"prepare": "git config core.hooksPath .githooks"`（CI 在 `actions/checkout@v4` 后运行，存在 `.git`；若未来出现无 `.git` 打包场景再补 `git rev-parse --git-dir` 守护）

### 3.2 钩子脚本与多 Worktree 共享兼容

新增 `.githooks/pre-commit` 与 `.githooks/commit-msg`（纯 POSIX `sh`，各 ≤ 10 行，提交时赋予可执行权限 `0755`）：

```sh
#!/bin/sh
set -eu
ROOT=$(git rev-parse --show-toplevel)
[ -f "$ROOT/scripts/flow-context.mjs" ] || exit 0
command -v node >/dev/null 2>&1 || { echo "git hook: missing node in PATH" >&2; exit 1; }
exec node "$ROOT/scripts/flow-context.mjs" --guard-commit
```

`.githooks/commit-msg` 结构相同，末行改为 `exec node "$ROOT/scripts/flow-context.mjs" --guard-msg "$1"`。

- **Worktree 共享机制**：本仓未启用 `extensions.worktreeConfig`，`git config core.hooksPath .githooks` 写入公共 `.git/config`。主工作区运行一次 `pnpm install` / `pnpm run prepare` 后，所有 `.worktrees/*` 与 T3 托管 Worktree 自动共享门禁。
- **过渡期与旧分支兼容**：Git 相对当前 Worktree 根目录解析 `.githooks`。当并行旧分支或历史 Worktree 尚未合入 `.githooks/` 时，Git 找不到对应钩子文件会自动跳过而不阻断；若部分检出存在钩子但缺失 `scripts/flow-context.mjs`，`[ -f "$ROOT/scripts/flow-context.mjs" ] || exit 0` 保证平滑回退；若 `node` 不在 `PATH` 则明确报错拦截（Fail-closed），严禁使用 `--no-verify` 静默绕过。

## 4. `apps/server/tsconfig.json` 增量编译与 Worktree 缓存隔离

对比 [apps/desktop/tsconfig.app.json](../../../../apps/desktop/tsconfig.app.json)（已通过 `./node_modules/.tmp/tsconfig.app.tsbuildinfo` 缓存）与 [apps/server/tsconfig.json](../../../../apps/server/tsconfig.json)（当前未开启 `incremental`），并针对 TypeScript 6.0.3 的实测行为做缓存隔离：

- **实测风险**：在 TypeScript 6.0.3 中，若 `tsconfig.json` 开启 `"incremental": true` 与 `"tsBuildInfoFile": "./node_modules/.cache/tsconfig.tsbuildinfo"`，先跑 `tsc --noEmit` 再跑 `tsc` 可以正常生成 `dist/`；但如果之后删除 `dist/` 再跑 `tsc`，因 `node_modules/.cache/tsconfig.tsbuildinfo` 仍记录为最新状态，`tsc` 会**跳过重新发射 `dist/*.js`**。
- **确定方案**：
  1. 修改 [apps/server/tsconfig.json](../../../../apps/server/tsconfig.json)：在 `compilerOptions` 追加 `"incremental": true` 与 `"tsBuildInfoFile": "./node_modules/.cache/tsconfig.tsbuildinfo"`（保留 `"extends": "../../tsconfig.base.json"`，满足 [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs) C6 校验）。
  2. 修改 [apps/server/package.json](../../../../apps/server/package.json) `scripts.build`：在 `tsc` 命令补充 `--tsBuildInfoFile ./dist/.tsbuildinfo`，即：
     `tsc --tsBuildInfoFile ./dist/.tsbuildinfo && node --input-type=module -e "import { cpSync } from 'node:fs'; cpSync('drizzle', 'dist/drizzle', { recursive: true })"`。
- **隔离效果**：
  - `pnpm --filter server run typecheck`（`tsc --noEmit`）独占 `apps/server/node_modules/.cache/tsconfig.tsbuildinfo`，缓存落在 [.gitignore](../../../../.gitignore) 已忽略的 `node_modules/` 内，每个 Worktree 天然独立、零锁冲突。
  - `pnpm --filter server run build` 独占 `apps/server/dist/.tsbuildinfo`，重复构建保持增量提速，且清理 `dist/` 后自动重建全部输出，绝不出现空 `dist/`。

## 5. 现有治理脚本升级

### 5.1 升级 [scripts/check-knip.mjs](../../../../scripts/check-knip.mjs)

- **核实 Knip 6.34 JSON 结构**：`knip --reporter json` 输出 `{ issues: [{ file, files, exports, types, nsExports, nsTypes, enumMembers, duplicates, cycles, dependencies, devDependencies, optionalPeerDependencies, unlisted, binaries, unresolved, ... }] }`（`duplicates`/`cycles` 元素为数组，其余为 `{ name }` 对象）。
- **按问题类型精准路由 Guidance 卡**：
  - 依赖类（`dependencies`、`devDependencies`、`optionalPeerDependencies`、`unlisted`、`binaries`、`unresolved`、`catalog`、`catalogReferences`）→ 输出 `— 修正直接依赖或 catalog 声明；pnpm guidance retrieve workspace-catalog-deps`（沿用 [workspace-catalog-deps](../../../../.agents/skills/workloom/guidance/engineering/workspace-catalog-deps.md)）。
  - 孤立代码类（`files`、`exports`、`types`、`nsExports`、`nsTypes`、`namespaceMembers`、`enumMembers`、`duplicates`、`cycles`）→ 输出 `— 优先竖切接线；分段切片过渡项须在 knip.jsonc 以 // Issue #N / Slice X: ... 立账并按期销账；pnpm guidance retrieve staged-slice-and-knip`。
- **`knip.jsonc` 立账注释检查**：解析 [knip.jsonc](../../../../knip.jsonc) 中 `ignoreIssues` 区块上方注释；若未包含 `// Issue #<N> / Slice <X>:` 格式说明，向 `stderr` 输出非阻断提示（不破坏现有 Slice 2 豁免条目，待后续业务清理或人工授权后再视需要收紧为阻断）。

### 5.2 升级 [scripts/workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs)

- 保持 `validate`、`search`、`retrieve` 校验与参数协议不变（继续强制校验 frontmatter 五字段 `id`/`domain`/`baseline`/`triggers`/`enforced_by`、文件名与目录对齐、以及全部相对链接 `existsSync`）。
- 在 `scan` 模式的正则映射表中补充新规则卡并去重输出（避免与 `check:knip` 自身输出重复打印）：
  - 匹配 `/staged-slice-and-knip|\b(files|exports|types)\b.*knip/i` → `staged-slice-and-knip`
  - 匹配 `/flow-context\.mjs|\.githooks|PR_REQUIRED|BLOCKED_PROTECTED|branch-and-fast-verify/` → `branch-and-fast-verify`

### 5.3 升级 [scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs)

- **多 Worktree 现场分类展示**：解析 `git worktree list --porcelain`（保留首个条目为主工作区，其余为并行 Worktree），识别每棵工作树的角色与关联单号（正则 `/(?:^|[/_-])issue[-/]?(\d+)(?:$|[^0-9])/i`，同时兼容 `feat/issue-62-...`、`t3/issue-65-...` 与无连字符 `t3/issue64-...`）。
- **结构化 `## 本地现场`**：清晰区分「主工作区（`milestone/*` 或 `dev`）」与「并行切片 Worktree 列表（含目录名、分支名、关联 `#N`）」，并同步将第 71 行进行中单号匹配正则升级为 `issue[-/]?${i.number}(?:$|[^0-9])`。
- **零漂移与误操作提示**：在 `milestone/*` 上执行时，不因当前为里程碑分支或存在多个并行 Worktree 产生误报漂移，且保持 `<!-- auto:start -->`～`<!-- auto:end -->` 幂等写回；若在非 `milestone/*` 的 `slice` Worktree 执行，向 `stderr` 打印提醒「切片 Worktree 不应提交 `PROGRESS.md`，请仅在里程碑集成节点刷新」。

## 6. [.github/workflows/ci.yml](../../../../.github/workflows/ci.yml) 云端门禁降噪

将触发与并发配置调整为：

```yaml
on:
  push:
    branches: [dev, main]
  pull_request:
    branches: [dev, main, 'milestone/**']
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

保留现有 `pnpm install --frozen-lockfile`、`pnpm run check` 与 `pnpm test` 步骤，消除特性分支每次 `push` 触发双份 CI 跑批的噪声；因 PR 引用为 `refs/pull/<N>/merge` 而主干推送为 `refs/heads/dev`，并发组不会互相误取消。

## 7. 新增 2 张 Engineering Guidance 规则卡

参照 [workspace-catalog-deps](../../../../.agents/skills/workloom/guidance/engineering/workspace-catalog-deps.md) 与 [monorepo-package-exports](../../../../.agents/skills/workloom/guidance/engineering/monorepo-package-exports.md) 的四段式结构（`❌ 禁止`、`✅ 现代做法`、`例外边界`、`A→B→C 验证与字典指针`），每张严格 ≤ 50 行。**关键校验约束**：[scripts/workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs) 第 13–14 行对正文中全部 Markdown 链接做 `existsSync(resolve(dirname(file), link))` 检查，因此卡片正文仅保留指向 [离线规范目录](../../../../.agents/skills/workloom/resources/standards/README.md) 的相对链接（在卡片内写作 `../../resources/standards/README.md`），不使用外链或锚点链接。

1. **`.agents/skills/workloom/guidance/engineering/staged-slice-and-knip.md`**
   - Frontmatter：`id: staged-slice-and-knip`、`domain: engineering`、`baseline: Workloom / Node 24 / TypeScript 6`、`triggers: knip 孤立文件 分段切片 ignoreIssues 假读取`、`enforced_by: Knip check-knip.mjs`。
   - 要点：优先竖切接线；严禁在入口文件写无消费者的假 `import` 或 `void` 欺骗 Knip；分段切片过渡期在 `knip.jsonc` `ignoreIssues` 上方按 `// Issue #N / Slice X: <原因与销账条件>` 立账，消费者合入同单删除豁免。
2. **`.agents/skills/workloom/guidance/engineering/branch-and-fast-verify.md`**
   - Frontmatter：`id: branch-and-fast-verify`、`domain: engineering`、`baseline: Workloom / Node 24 / Git Hooks`、`triggers: flow 分支 轨道 check:fast pre-commit commit-msg worktree PROGRESS`、`enforced_by: flow-context.mjs .githooks`。
   - 要点：改动前跑 `pnpm flow` 看轨道；日常迭代跑 `pnpm run check:fast`，提 PR 前跑 `pnpm run check && pnpm test`；严禁 `main`/`dev` 直提、严禁 `milestone/*` 直提共享包/迁移/依赖/跨包改动、严禁切片 Worktree 暂存 `PROGRESS.md`、严禁 `--no-verify`；给出 `.githooks` 拦截排障三步法。

## 8. 实施步骤、验证与回退

获人工审查与实施授权后，按以下 6 步顺序执行（文件改动清单严格限定在下表范围内）：

| 步骤 | 改动文件 | 验证命令与预期结果 | 回退条件 |
| --- | --- | --- | --- |
| 1. 流程探针 | 新增 `scripts/flow-context.mjs`；修改 [package.json](../../../../package.json)（新增 `flow`） | 运行 `pnpm flow` 与 `pnpm flow --json`，核对 `< 50ms`、JSON 字段完整；用临时只读场景或模拟入参核对 `dev`/`milestone/*`（单包小修 vs 触碰 `packages/contracts` vs 纯收口）/`slice`（含暂存 `PROGRESS.md`）及 `--guard-msg` 合法/非法消息退出码（`0`/`1`）。 | 任一轨道判定误放行或误拦合法收口，暂停接入 Hooks 并修正规则表。 |
| 2. 增量编译隔离 | 修改 [apps/server/tsconfig.json](../../../../apps/server/tsconfig.json)、[apps/server/package.json](../../../../apps/server/package.json) | 依次运行 `pnpm --filter server run typecheck`（复跑核对提速与缓存落于 `apps/server/node_modules/.cache/tsconfig.tsbuildinfo`）→ `pnpm --filter server run build` → 删除 `apps/server/dist` 后再次 `pnpm --filter server run build`，确认 `dist/main.js` 与 `dist/drizzle` 完整重建。 | 若 `rm -rf dist` 后构建缺失输出，立即回退 `apps/server/package.json` 的 `build` 改为 `tsc --incremental false`。 |
| 3. 增量快检器 | 新增 `scripts/check-fast.mjs`；修改 [package.json](../../../../package.json)（新增 `check:fast`） | 依次测试：① 无代码改动运行 `pnpm run check:fast` 输出单行 `OK check:fast [...]`；② 临时改动单包内文件复跑核对只检查受影响包且全绿单行；③ 临时制造 lint/type 错误确认立即 `exit 1` 并透传原输出与 `guidance` 提示（随后恢复临时改动）。 | 若 `vitest related` 跨包行为异常，回退按 `directPackages` 过滤并记录限制。 |
| 4. Git Hooks | 新增 `.githooks/pre-commit`、`.githooks/commit-msg`（`0755`）；修改 [package.json](../../../../package.json)（新增 `prepare`） | 运行 `pnpm run prepare` 并核对 `git config core.hooksPath` 为 `.githooks`；在当前 Worktree 与临时验证中核对空分支/非法提交消息拦截生效、`scripts/flow-context.mjs` 缺失分支优雅放行。 | 若钩子在旧 Worktree 引发阻塞，立即检查 `[ -f "$ROOT/scripts/flow-context.mjs" ]` 保护或执行 `git config --unset core.hooksPath` 回退。 |
| 5. 现有脚本与规则卡 | 升级 [scripts/check-knip.mjs](../../../../scripts/check-knip.mjs)、[scripts/workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs)、[scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs)；新增 2 张 guidance 卡 | 运行 `pnpm guidance validate`（预期 `13 cards validated`）、`pnpm guidance retrieve staged-slice-and-knip,branch-and-fast-verify`、`pnpm guidance scan`；用只读方式核对 `sync-progress.mjs` 展示主工作区与多并行 Worktree（不提交 `PROGRESS.md`）。 | 若 `guidance validate` 报元数据或断链错误，修正卡片后再继续。 |
| 6. CI 降噪与全仓回归 | 修改 [.github/workflows/ci.yml](../../../../.github/workflows/ci.yml) | 运行 `pnpm run check`、`pnpm run check:fast` 与既有 `pnpm test`；确认全绿且无任何业务源码或测试文件改动。 | 任一全仓门禁失败时保留现场定位，不放宽断言或跳过检查。 |

## 9. Test Selection 与人工确认项

- **Test Selection（遵守 4A 默认不写测试边界）**：本单未获测试写入授权，实施阶段**不新增、不修改、不删除任何测试文件**；验收以既有 `pnpm run check`、`pnpm test` 回归，以及针对 `flow-context.mjs`、`check-fast.mjs`、`.githooks` 与 `apps/server` 增量构建的命令行端到端实测日志作为证据。若人工后续单独授权补测，建议仅为 `flow-context.mjs` 的纯判定函数（分支角色、升级边界、提交消息校验）新增独立单测。
- **需人工审查拍板的 3 个细节（默认采用推荐项）**：
  1. **`milestone/*` 收口特批范围**：默认仅特批 `PROGRESS.md` 与 `docs/dev-plan/**`；是否需要将 `TODOS.md` 一并纳入收口特批列表？
  2. **`apps/server/package.json` 的 `build` 缓存隔离方式**：默认改为 `tsc --tsBuildInfoFile ./dist/.tsbuildinfo`（保留增量构建且 `rm -rf dist` 自动失效）；若希望构建彻底无状态，也可改用 `tsc --incremental false`。
  3. **`knip.jsonc` 存量豁免注释检查级别**：当前 [knip.jsonc](../../../../knip.jsonc) 第 39 行注释为 `// Slice 2 lands these modules...`（尚无 `Issue #N` 编号）；默认将 `check-knip.mjs` 对 `ignoreIssues` 缺少 `// Issue #N / Slice X:` 的检查设为**非阻断提示**，避免阻断现有 `check:knip` 绿灯，待同步清理或补注编号后再决定是否升级为硬报错。
