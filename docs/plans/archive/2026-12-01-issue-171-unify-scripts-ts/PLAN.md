---
type: dev-plan
created_at: 2026-12-01
updated_at: 2026-12-02
task_type: 工具链重构
status: archived
issue: 171
milestone: Governance
track: foundation
code_status: merged
verify_status: pending
prs: [175]
---
# 统一仓库自维护工具与脚本为 TypeScript（`.mts`）实施计划

所属 [Issue #171](https://github.com/cacayue/workloom/issues/171)。当前基线：`milestone/m1.3 @ a370379d`。运行基线：Node 24（本机 `v24.21.0`，CI `node-version: 24`）原生支持可擦除 TypeScript 执行，仓内已有先例 [apps/server/package.json](../../../../apps/server/package.json) 的 `generate:codex`（直接运行 `node --use-env-proxy src/providers/codex/script/generate.ts`）。

## 目标与授权边界

- **目标**：在不改变根 [package.json](../../../../package.json) 模块语义、不引入额外运行时加载器（如 `tsx`）的前提下，将仓库自维护的 Node/治理工具分阶段统一为 TypeScript（`.mts`），并补齐根脚本的 `noEmit` 静态类型检查与全套工具链接线（`knip`、`vitest`、`oxlint`、`check:fast`、`.githooks`）。
- **设计选型**：
  - 根 [package.json](../../../../package.json) 未声明 `"type": "module"`，根 `scripts/` 统一使用 **`.mts`** 后缀以保持显式 ESM；
  - 严格遵循 [tsconfig.base.json](../../../../tsconfig.base.json) 的 `erasableSyntaxOnly`、`verbatimModuleSyntax`、`strict`、`exactOptionalPropertyTypes`，相对导入写真实 `.mts` 扩展名、类型导入使用 `import type`。
- **明确不包含**：
  - **必须保留 Python**：[.agents/servers/decision-router/](../../../../.agents/servers/decision-router/server.py) 及其 `drivers/hf_seq_cls.py`、`setup.py`、`drivers/base.py` 与 `uv` 运行环境（强依赖 PyTorch、`transformers`、`huggingface_hub`）；仅迁移其 Node 编排入口 [workloom-router.mjs](../../../../scripts/workloom-router.mts)。
  - **保留极薄 Shell 入口**：[.githooks/](../../../../.githooks/pre-commit)（`pre-commit`、`commit-msg`、`pre-push`）保留 `#!/bin/sh` 外壳，只更新其存在性检查与 `exec node` 路径。
  - **不私改上游同步技能**：[.agents/skills/sources.json](../../../../.agents/skills/sources.json) 映射的外部技能（如 `unslop`、`diagnosing-bugs`、`poteto-mode`）受 [sync-skills.mjs](../../../../scripts/sync-skills.mts) 同步覆盖，不在落地目录单改。
  - **保留平台原生外壳**：`pi-agent-cli` 的 POSIX `.sh` / Windows `.ps1` 启动与入口测试、[external-skill-updater](../../../../.agents/skills/skill-maintenance/external-skill-updater/scripts) 的 `.ps1` 维护脚本。
  - **不批量回改历史证据与本地临时目录**：[artifacts/](../../../../artifacts) 与 `.local/` 保持原样。
- **授权闸门**：
  - **本轮仅交付**：Issue #171、独立 worktree 与本 `PLAN.md`（未提交、未改代码）。
  - **阶段 1（根 `scripts/` 迁移 + 类型检查与工具链接线）**：须待人工审定本计划并授予实施授权后开工。
  - **阶段 1B（迁移 `scripts/__tests__/*.test.mjs` 为 `.test.mts`）**：触及测试文件，须另获 **4B 测试修改授权**；未获授权前须保持原有测试发现与导入路径兼容（不破坏既有 3 个测试文件）。
  - **阶段 2（`Reference/check-index.py` 与 `.agents/skills/` 自维护脚本）**：按子项收益与独立运行约束逐项确认后再执行，不打包强推。

## 行为不变量

1. **CLI 契约不变**：所有 `pnpm <script>` 命令名、参数解析、stdout/stderr 输出格式（含 `--json`）与退出码与迁移前一致。
2. **Git Hook 绝不静默失效**：`.githooks/pre-commit`、`commit-msg`、`pre-push` 中的 `[ -f "$ROOT/scripts/flow-context.mts" ] || exit 0` 与 `exec node "$ROOT/scripts/flow-context.mts"` 必须同步切换，严禁出现因旧路径不存在而直接返回 `0` 跳过守卫的情况。
3. **变更检测与门禁不降级**：
   - `flow-context` 的 `TOPOLOGY_FILE_RE` 继续覆盖 `scripts/*.mts`，确保脚本增删改触发 `check:knip`；
   - `check-fast` 在 `scripts/*.mts` 或 `tsconfig.scripts.json` 变更时继续触发 `scripts` 测试与根脚本 `typecheck:scripts`；
   - `check-repo-conventions` 的 C4/C6 包边界约束不因根脚本迁移而放宽。
4. **安全白名单不放宽**（阶段 2）：`safe-refactoring-executor/scripts/run-tests.py` 的允许执行程序与路径白名单在迁移后保持等价严格度。

## 有序实施步骤

### 阶段 1：根 `scripts/` 迁 `.mts` 与全工具链接线（核心优先）

> 建议在单一可合入切片内完成根脚本改名、类型标注与接线，避免 `.mjs` / `.mts` 长期双轨并存。

1. **搭建根脚本 `noEmit` 类型检查基线**
   - **改动对象**：根 [package.json](../../../../package.json)、新增根 `tsconfig.scripts.json`、同步 `pnpm-lock.yaml`（如需要）。
   - **动作**：
     - 在根 `package.json` 的 `devDependencies` 中按 `catalog:` 引入 `"typescript": "catalog:"` 与 `"@types/node": "catalog:"`（[pnpm-workspace.yaml](../../../../pnpm-workspace.yaml) 已锁定 `typescript: 6.0.3` 与 `@types/node: 24.19.2`）；
     - 新增 `tsconfig.scripts.json`，继承 `./tsconfig.base.json`，配置 `noEmit: true`、`module: "nodenext"`、`target: "es2023"`、`types: ["node"]`、`noUncheckedIndexedAccess: true`、`isolatedModules: true`、`rewriteRelativeImportExtensions: true`，`include: ["scripts/**/*.mts"]`；
     - 在根 `package.json` 增加 `"typecheck:scripts": "tsc -p tsconfig.scripts.json --noEmit"`，并并入 `"typecheck": "pnpm -r run typecheck && pnpm run typecheck:scripts"`。
   - **验证命令**：`pnpm install --frozen-lockfile`（或更新锁文件后验证）与 `pnpm run typecheck:scripts`。
   - **预期结果**：根脚本类型检查可独立运行并零错误通过。
   - **回退/止损**：若 `catalog:` 引入导致 Knip 误报未使用依赖，核对 `knip.jsonc` 根工作区配置，禁止用全局忽略绕过。

2. **迁移根 `scripts/` 全部 18 个 `.mjs` 工具为 `.mts`**
   - **改动对象**：[scripts/](../../../../scripts) 下 18 个模块：
     - 底层无脚本内依赖：`test-policy.mjs`、`design-tokens.mjs`、`storyboard-governance.mjs`、`ui-inspect-state.mjs`、`sync-progress.mjs`、`sync-skills.mjs`、`check-knip.mjs`、`check-refactor-metrics.mjs`、`dev.mjs`；
     - 上层编排与门禁：`flow-context.mjs`、`delivery.mjs`、`check-fast.mjs`、`check-repo-conventions.mjs`、`archive-plan.mjs`、`storyboard-build.mjs`、`ui-inspect.mjs`、`workloom-router.mjs`、`workloom-guidance.mjs`。
   - **动作**：
     - 按依赖自底向上改名为 `.mts`，补齐函数参数、返回值与外部命令/JSON 解析类型，显式区分 `import type`；
     - 同步更新模块间相对导入（`./test-policy.mts`、`./flow-context.mts`、`./design-tokens.mts`、`./storyboard-governance.mts`、`./ui-inspect-state.mts`、`./workloom-router.mts`）；
     - 同步更新脚本内部硬编码路径与正则：
       - [flow-context.mjs](../../../../scripts/flow-context.mts) 第 8 行高影响正则纳入 `tsconfig.scripts.json`，第 10 行 `TOPOLOGY_FILE_RE` 从 `scripts\/[^/]+\.mjs` 更新为 `scripts\/[^/]+\.mts`；
       - [check-fast.mjs](../../../../scripts/check-fast.mts) 第 36 行 `scripts/workloom-guidance.mts`、第 37 行 `f.startsWith("scripts/") && f.endsWith(".mts")`（并增加 `scripts/*.mts` / `tsconfig.scripts.json` 变动时执行 `typecheck:scripts`）；
       - [archive-plan.mjs](../../../../scripts/archive-plan.mts) 第 75 行子进程路径改为 `scripts/sync-progress.mts`；
       - [workloom-guidance.mjs](../../../../scripts/workloom-guidance.mts) 第 46 行动态导入 `./workloom-router.mts` 及第 74 行 `flow-context\.mts` 匹配模式；
       - `sync-skills.mts`、`check-refactor-metrics.mts`、`design-tokens.mts` 的 CLI 用法提示文案。
   - **验证命令**：`pnpm run typecheck:scripts && pnpm run lint`。
   - **预期结果**：18 个 `.mts` 全部通过 `tsc --noEmit` 与 `oxlint` 检查，且 `rg "\.mjs" scripts/` 除测试/MIME 映射等合理保留项外无残留脚本路径。
   - **回退/止损**：若某脚本存在与 `exactOptionalPropertyTypes` 冲突的隐式 `undefined` 语义，逐项显式修正类型，不得放宽 `tsconfig.base.json`。

3. **同步入口、Hook、工具链配置与文档引用**
   - **改动对象**：根 [package.json](../../../../package.json)、[.githooks/pre-commit](../../../../.githooks/pre-commit)、[.githooks/commit-msg](../../../../.githooks/commit-msg)、[.githooks/pre-push](../../../../.githooks/pre-push)、[knip.jsonc](../../../../knip.jsonc)、[.oxlintrc.json](../../../../.oxlintrc.json)、[vitest.config.mts](../../../../vitest.config.mts) 及相关文档/指引卡中的 `scripts/*.mjs` 引用。
   - **动作**：
     - 根 `package.json` 全部 20 条 `node scripts/*.mjs` 切换为 `node scripts/*.mts`；
     - 3 个 `.githooks/*` **同时**更新存在性检查与 `exec node` 指向 `scripts/flow-context.mts`；
     - [knip.jsonc](../../../../knip.jsonc) 根工作区 `entry` 与 `project` 更新为 `scripts/*.mts`；
     - [.oxlintrc.json](../../../../.oxlintrc.json) 测试覆写补充 `"**/*.test.mts"`（若阶段 1B 暂不迁测试，保留 `"**/*.test.mjs"` 共存）。
   - **验证命令**：
     - `pnpm flow --json`
     - `pnpm run check && pnpm test`
     - 正反演练 `.githooks/pre-commit` 与 `commit-msg`（确认非空拦截生效，不静默返回 0）。
   - **预期结果**：全量门禁（`check:conventions`、`lint`、`check:knip`、`typecheck`、`build`、`storybook:build`、`guidance validate`、`skills:check`）与 `pnpm test` 全绿。
   - **回退/止损**：若未获阶段 1B 的 4B 授权导致既有 `.test.mjs` 找不到 `../flow-context.mjs` 等导入目标，必须暂停改名或先获 4B 授权同步更新测试导入，绝不跳过 `scripts` 测试项目。

### 阶段 1B：迁移 `scripts/__tests__/`（须明确 4B 测试授权）

- **改动对象**：[flow-and-delivery.test.mjs](../../../../scripts/__tests__/flow-and-delivery.test.mts)、[sync-progress.test.mjs](../../../../scripts/__tests__/sync-progress.test.mts)、[test-policy.test.mjs](../../../../scripts/__tests__/test-policy.test.mts)、[vitest.config.mts](../../../../vitest.config.mts)、[.oxlintrc.json](../../../../.oxlintrc.json)。
- **动作**：
  - 将 3 个测试文件迁为 `.test.mts`，更新相对导入为 `../flow-context.mts`、`../delivery.mts`、`../sync-progress.mts`、`../test-policy.mts` 及对应测试样例路径（如 `scripts/example.mts`）；
  - [vitest.config.mts](../../../../vitest.config.mts) 的 `scripts` 项目 `include` 更新为 `["scripts/__tests__/**/*.test.mts"]`。
- **验证命令**：`pnpm exec vitest run --project scripts && pnpm run check && pnpm test`。
- **预期结果**：`scripts` 项目全部既有测试通过，且被 `tsconfig.scripts.json` 覆盖类型检查。
- **回退/止损**：未获 4B 授权时严禁修改测试文件；可与阶段 1 一并在授权后合入，避免中间断链。

### 阶段 2：按需分批迁移其余自维护非 ML 工具（独立子切片）

每项均在阶段 1 合入后按实际维护收益决定是否推进，不强绑进阶段 1：

1. **切片 2A · `pi-agent-cli` SDK 运行时**（[pi-agent-cli](../../../../.agents/skills/delivery-operations/pi-agent-cli)）
   - **改动对象**：`sdk/runtime/*.mjs`、`sdk/scripts/run-pi-agent-sdk.mjs`、`scripts/read-pi-role.py`（保留 `.sh` / `.ps1` 平台外壳及测试；已有 `sdk/extensions/task-result.ts` 无需重写）。
   - **前提**：确认独立使用该技能的宿主均满足 Node 24 基线；保留角色配置、事件与结果契约一致。
   - **验证**：运行 `pi-runtime` 测试与 `pnpm run skills:check`。
2. **切片 2B · `Reference/check-index.py`**（[Reference/check-index.py](../../../../Reference/check-index.mts)）
   - **改动对象**：迁为 TS 校验脚本并同步 [Reference/AGENTS.md](../../../../Reference/AGENTS.md) 调用说明（测试须获 4B 授权同步迁移）。
   - **前提**：人工确认 `Reference/` 无需脱离 Node 仅凭 Python 独立运行；须完整保留严格模式、`--catalog` 模式、URL 解码、中文描述长度规则与退出码。
3. **切片 2C · 其余自维护技能脚本**（低优先级，按需）
   - [reference-flow-walkthrough/scripts](../../../../.agents/skills/architecture-and-engineering/reference-flow-walkthrough/scripts)：锚点校验脚本；
   - [safe-refactoring-executor/scripts](../../../../.agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts)：目标解析、步骤执行与 `run-tests`（**严禁放宽**可执行程序与脚本路径白名单）；
   - [visual-answer](../../../../.agents/skills/thinking-and-planning/visual-answer)：优先 `runtime/**/*.mjs`，Stack 侧 `build.py` / `fetch_icons.py` / `render_png.py`（Chromium 渲染链）优先级最低；
   - [skill-creator](../../../../.agents/skills/skill-maintenance/skill-creator)：受 YAML/归档与既有 Python 调用者约束，无明确收益前暂留。

## 验收与 Test Selection

| 阶段 | 内环检查 | 合入全量门禁 | 人工 / 运行验收 |
| --- | --- | --- | --- |
| 本计划落盘 | `pnpm flow`（确认位于独立 worktree） | N/A（本轮不提交） | 相对链接零断链、范围与授权闸门清晰 |
| 阶段 1 + 1B（根 `scripts/` + 测试） | `pnpm run check:fast` + `pnpm run typecheck:scripts` + `pnpm exec vitest run --project scripts` | `pnpm run check && pnpm test` | `.githooks/*` 正反触发验证、`pnpm flow --json` / `pnpm delivery` / `pnpm guidance validate` 实跑无退化 |
| 阶段 2（各可选切片） | 对应技能自有校验 + `pnpm run skills:check` | `pnpm run check && pnpm test` | 各工具核心 CLI 参数与退出码等价对比 |

## 坐标与证据

- 所属 Issue：[Issue #171](https://github.com/cacayue/workloom/issues/171)
- 交付分支与基线：`refactor/issue-171-unify-scripts-ts`（基于 `milestone/m1.3 @ a370379d`）
- 关键配置基线：[package.json](../../../../package.json) · [tsconfig.base.json](../../../../tsconfig.base.json) · [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml) · [knip.jsonc](../../../../knip.jsonc) · [vitest.config.mts](../../../../vitest.config.mts) · [.oxlintrc.json](../../../../.oxlintrc.json) · [.github/workflows/ci.yml](../../../../.github/workflows/ci.yml)
- 核心关联脚本：[flow-context.mjs](../../../../scripts/flow-context.mts) · [check-fast.mjs](../../../../scripts/check-fast.mts) · [check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mts) · [archive-plan.mjs](../../../../scripts/archive-plan.mts) · [workloom-guidance.mjs](../../../../scripts/workloom-guidance.mts) · [sync-skills.mjs](../../../../scripts/sync-skills.mts)
