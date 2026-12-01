# Issue #35 实施计划：现代化工程底座与可检索指引体系

- 任务：[Issue #35](https://github.com/cacayue/workloom/issues/35)
- 方案说明：[proposal.md](proposal.md)
- 执行分支：`issue-5-local-runtime`（工作树 `.worktrees/issue-5`）
- 输入基线：`fbc1959aec10bad763d78520c306ac2cad1f5264`（Node `24+`，pnpm `12.21.0`，TypeScript `6.0.3`，Effect `4.1.3`，Vite `8.3.8`，React `19.3.1`）

> 本文件维护实施步骤、验证矩阵与恢复条件；当前任务状态只在 Issue #35 正文维护。经人工审查批准后再启动 Step 1 实施。

---

## 一、范围、保留项与提交切片

- **受影响范围**：根工具链配置、`apps/*` 与 `packages/*` 的 `package.json`/`tsconfig*.json`、`scripts/`、`.github/workflows/ci.yml`、`AGENTS.md`、`packages/AGENTS.md`、`docs/handbook/standards/engineering-and-writing.md`、`.agents/skills/workloom/`、与 `workloom` 重叠的顶层技能收敛（`antfu-ecosystem/*`、`frontend-experience/{tailwindcss,web-design-guidelines}`、`playwright-skill` 子入口）、无关 `.NET/C#` 与冲突/示例 `ecc/` 技能退役整理及技能索引（`CATALOG.md`、`SKILLS_INDEX.md`）。
- **必须保留**：不修改产品业务逻辑代码；不触碰工作树中未跟踪的 `packages/provider-core/src/server/`；不删除 `Reference/` 或 `resources/standards/` 已有资产；不执行 `git push` 或关闭 Issue。
- **提交切片**：按 Step 1 → Step 4 分 4 次独立语义提交，每次提交前跑完本步验收并在提交后立即回写 Issue #35 评论。

---

## 二、分步实施清单

### Step 1：确定性工程底座（Harness）

**提交目标**：`build(tooling): add unified tsconfig, oxlint, knip, convention checks and CI (#35)`

| 文件 / 路径 | 具体动作 |
| --- | --- |
| `tsconfig.base.json`（新建） | 定义全仓共享编译基线：`strict: true`、`verbatimModuleSyntax: true`、`erasableSyntaxOnly: true`、`moduleDetection: "force"`、`skipLibCheck: true`、`noFallthroughCasesInSwitch: true`。 |
| `packages/contracts/tsconfig.json`<br>`packages/provider-core/tsconfig.json`<br>`packages/client-runtime/tsconfig.json`<br>`apps/server/tsconfig.json`<br>`apps/desktop/tsconfig.app.json`<br>`apps/desktop/tsconfig.node.json` | 统一继承 `../../tsconfig.base.json`，各包只保留运行环境相关选项（`target`/`lib`/`module`/`moduleResolution`/`types`/`rootDir`/`outDir`/`jsx`/`include`）。 |
| `pnpm-workspace.yaml`<br>`package.json`（根） | 在 `catalog` 增加 `oxlint`、`knip`（锁定确切版本）；根 `devDependencies` 引用 `"catalog:"`。新增根脚本：`check:conventions`、`lint`、`check:knip`、`check`（串联 `check:conventions && lint && check:knip && typecheck && build`）。 |
| `.oxlintrc.json`（新建） | 启用 `typescript`、`unicorn`、`react`、`react-hooks`、`react-perf`、`oxc` 插件：强制 `unicorn/prefer-node-protocol`、`unicorn/prefer-at`、`unicorn/prefer-import-meta-properties`、`unicorn/prefer-object-from-entries`、`typescript/consistent-type-imports`、`typescript/no-import-type-side-effects`、`typescript/no-explicit-any`、`oxc/no-accumulating-spread`；用 `overrides` 将 React 规则限定在 `apps/desktop/**`；用 `no-restricted-imports` 阻断浏览器包导入 `node:*`/`@effect/platform-node`/`apps/server` 及已被 Node 原生替代的旧包，报错文案附带 `pnpm guidance retrieve <id>`。 |
| `apps/desktop/eslint.config.js`<br>`apps/desktop/package.json` | 验证 `.oxlintrc.json` 覆盖原有 JS/TS/React Hooks 检查后，移除 `apps/desktop/eslint.config.js`、旧 ESLint 依赖链与单包 `lint` 脚本，改为统一走根 `pnpm run lint`。 |
| `knip.jsonc`（新建） | 配置 `apps/desktop`、`apps/server`、`packages/*` 的合法入口，启用未声明依赖、未引用文件与孤儿导出检查。 |
| `scripts/check-repo-conventions.mjs`（新建） | 用零外部依赖 Node ESM 实现 6 条硬门禁（C1 Workspace 全覆盖；C2 `packages/*` 默认单入口 `exports["."] = "./src/index.ts"`，含运行时子路径白名单机制；C3 核心依赖强制 `catalog:`；C4 无 `src/` 外幽灵 `.ts`/`.tsx` 文件；C5 包单向依赖 DAG；C6 各包具 `typecheck` 且继承 `tsconfig.base.json`）。每条报错输出违规位置、规范条款、修复动作及推荐 `guide-id`。 |
| `.github/workflows/ci.yml`（新建） | 在 `push` 与 `pull_request` 触发：安装指定 Node 24 与 pnpm 12，执行 `pnpm install --frozen-lockfile && pnpm run check`。 |

**Step 1 验证**：
1. 正向验证：运行 `pnpm install && pnpm run check`，核对输出包含全部 5 个工作区包并全绿。
2. 负向验证（临时制造故障并立即还原）：分别验证漏 workspace、在 `package.json` 多铺子路径 `exports`、漏声明直接依赖、`packages/client-runtime/` 根新增游离 `.ts` 文件、源码裸导入 `'fs'`、浏览器包导入 `'node:fs'` 均被精准报红并给出纠偏指引。

---

### Step 2：项目真值层对齐（SSOT）

**提交目标**：`docs(governance): add packages AGENTS and align SSOT engineering standards (#35)`

| 文件 / 路径 | 具体动作 |
| --- | --- |
| `packages/AGENTS.md`（新建） | 登记 `contracts`、`provider-core`、`client-runtime` 职责与符号归属（SSOT）；明确包依赖 DAG 与运行时边界（`effect/Schema` 可作共享契约，Effect Runtime/Layer 仅限 Host）；声明新建共享包以 `@workloom/contracts` 为结构样板，改动后必跑 `pnpm run check`。 |
| [AGENTS.md](../../../../../AGENTS.md) | 更新按任务读取表中“共享包源码”一行，指向 `packages/AGENTS.md`。 |
| [apps/AGENTS.md](../../../../../apps/AGENTS.md) | 将修改后验证命令同步为根 `pnpm run check`（覆盖约定校验、Lint、Knip、类型检查与构建）。 |
| [docs/handbook/standards/engineering-and-writing.md](../../../../handbook/standards/engineering-and-writing.md) | 在 `## 工程变更` 增补两条规则：跨包共享符号单一真值源（禁止在消费包复制同名副本）；新增或移动工作区包与入口后运行 `pnpm run check` 并核对实际覆盖包列表。 |

**Step 2 验证**：
1. 运行相对链接与锚点检查脚本，确认全部修改文档链接有效。
2. 核对 `packages/AGENTS.md` 未复制根 `AGENTS.md` 条款，且包清单与当前 `packages/` 一致。

---

### Step 3：本地 `workloom-guidance` 原子指引库与轻 CLI

**提交目标**：`feat(tooling): add local workloom-guidance cards and search/retrieve/scan CLI (#35)`

| 文件 / 路径 | 具体动作 |
| --- | --- |
| `.agents/skills/workloom/guidance/`（新建） | 落地首批 8 张原子卡（每张 40~70 行，统一 Frontmatter + `❌ 禁止` + `✅ 现代做法` + `例外边界` + `A→B→C 验证与字典指针`）：`engineering/monorepo-package-exports.md`、`engineering/workspace-catalog-deps.md`、`engineering/package-dag-and-ssot.md`、`engineering/deterministic-tests.md`、`language/node-24-modern-apis.md`、`language/typescript-erasable-esm.md`、`framework/effect-v4-resource-scope.md`、`framework/react-19-state-ownership.md`。 |
| `scripts/workloom-guidance.mjs`（新建） | 实现零第三方依赖 CLI：`search "<query>"`（按 id/domain/triggers/标题打分输出 JSON/列表）、`retrieve "<id1,id2>"`（输出原子卡全文）、`scan [path]`（串联执行 `check:conventions`、`oxlint`、`knip` 并将规则 ID 映射到对应 `<guide-id>` 给出 `pnpm guidance retrieve` 提示）、`validate`（校验所有原子卡 Frontmatter 完整、ID 唯一、相对链接有效）。 |
| `package.json`（根） | 新增 `"guidance": "node scripts/workloom-guidance.mjs"`，并将 `node scripts/workloom-guidance.mjs validate` 纳入 `check:conventions` 或 `check`。 |

**Step 3 验证**：
1. 运行 `pnpm guidance validate` 确认 8 张卡元数据与链接全通过。
2. 运行 4 组真实意图检索（如 `pnpm guidance search "共享包 exports"`、`pnpm guidance search "node 现代 api"`、`pnpm guidance search "effect 资源"`、`pnpm guidance search "react 状态"`），确认 Top-1/Top-2 命中目标卡。
3. 运行 `pnpm guidance retrieve monorepo-package-exports,node-24-modern-apis` 验证全文输出。
4. 临时注入一条旧写法（如裸 `'fs'` 或多子路径 `exports`），运行 `pnpm guidance scan` 确认报错自动映射并提示对应 `guide-id`，随后还原。

---

### Step 4：Workloom Skill 瘦身、行为 Evals 与索引对齐

**提交目标**：`refactor(skills): integrate workloom-guidance and behavior evals into Workloom skills (#35)`

| 文件 / 路径 | 具体动作 |
| --- | --- |
| [.agents/skills/workloom/README.md](../../../../../.agents/skills/workloom/README.md) | 新增“四层边界表”（L1 底座 / L2 真值 / L3 Skill+Guidance / L4 离线字典）与“踩坑升级漏斗”。 |
| [.agents/skills/workloom/workloom-toolchain/SKILL.md](../../../../../.agents/skills/workloom/workloom-toolchain/SKILL.md) 及 `references/` | 顶部接入“动手前 `pnpm guidance search/retrieve` → 交卷前 `pnpm run check`（核对覆盖包列表）”；新增 `references/package-lifecycle.md`（新建/移动包 6 步黄金清单）；[checks.md](../../../../../.agents/skills/workloom/workloom-toolchain/references/checks.md) 改以 `pnpm run check` 为首选入口；明确通用工具语法委托 `antfu-ecosystem/*`。 |
| [.agents/skills/workloom/workloom-host/SKILL.md](../../../../../.agents/skills/workloom/workloom-host/SKILL.md) 及 [nodejs.md](../../../../../.agents/skills/workloom/workloom-host/references/nodejs.md) | 接入 `pnpm guidance`（`node-24-modern-apis`、`effect-v4-resource-scope`）与 `pnpm run check`；在 `nodejs.md` 顶部补充简短 Node 24+ 反先验速查表。 |
| [.agents/skills/workloom/workloom-frontend/SKILL.md](../../../../../.agents/skills/workloom/workloom-frontend/SKILL.md) 及 [frontend-ui.md](../../../../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md) | 接入 `pnpm guidance`（`react-19-state-ownership`）与 `pnpm run check`；明确与 `modern-web-guidance`、`frontend-experience/*` 的调用顺位。 |
| [workloom-test](../../../../../.agents/skills/workloom/workloom-test/SKILL.md) / [workloom-build](../../../../../.agents/skills/workloom/workloom-build/SKILL.md) / [workloom-deploy](../../../../../.agents/skills/workloom/workloom-deploy/SKILL.md) | 统一挂接 `pnpm run check` 作为静态前置门槛与 A→B→C 完工证据口径。 |
| [.agents/skills/workloom/resources/standards/README.md](../../../../../.agents/skills/workloom/resources/standards/README.md) | 将离线资料显式分级为“一级（高变化/协议规范）”与“二级（离线 API 字典，日常纠偏走 `workloom-guidance`）”。 |
| `.agents/skills/antfu-ecosystem/{pnpm,vite,vitest,vue}` | 下沉至 `.agents/skills/workloom/resources/upstream/antfu/`（入口改名为 `upstream-SKILL.md`，取消顶层活动注册），由 `workloom-toolchain` / `workloom-frontend` 按需引用，并登记至 `resources/sources.md`。 |
| `.agents/skills/frontend-experience/{tailwindcss,web-design-guidelines}` | 高频规则提炼进 `workloom/guidance/`（Tailwind v4 语义变量）与 `frontend-ui.md`，原文下沉至 `.agents/skills/workloom/resources/upstream/` 并取消顶层活动注册。 |
| `.agents/skills/playwright-skill/`（7 个子 `SKILL.md`） | 仅保留顶层 `playwright-skill/SKILL.md` 一个活动入口；`ci`/`core`/`frontend`/`migration`/`pom`/`qa`/`playwright-cli` 降级为内部参考文档，去掉独立活动注册。 |
| `.agents/skills/architecture/` & `quality-assurance/`（8 个 `.NET/C#` 技能） | 退役移出活动技能目录（`aggregate-design-assistant`、`value-object-entity-converter`、`legacy-system-migration-planner`、`async-concurrency-pattern-recommender`、`performance-aware-coding-assistant`、`performance-regression-detector`、`production-diagnostics-assistant`、`unit-test-auto-generator`），按 `SourceProject/skills/README.md` 既有退役机制记录。 |
| `.agents/skills/ecc/`（约 10 个冲突栈/示例技能） | 退役移出活动技能目录（`frontend-patterns`、`backend-patterns`、`database-migrations`、`api-design`、`coding-standards`、`deployment-patterns`、`docker-patterns`、`project-guidelines-example`、`article-writing` 等与 Workloom 栈冲突或示例模板），保留通用方法类技能（如 `security-review`、`agent-harness-construction`、`iterative-retrieval` 等）。 |
| [.agents/skills/workloom/workloom-toolchain/evals/evals.json](../../../../../.agents/skills/workloom/workloom-toolchain/evals/evals.json)<br>`workloom-host/evals/evals.json`（新建）<br>`workloom-frontend/evals/evals.json`（新建） | 新增编码态行为诱饵用例（新建 3 模块共享包防暴力 `exports`、跨包类型防复制、Node 24 原生 API 防旧写法、修改公开导出防漏消费方检查）。 |
| [.agents/skills/CATALOG.md](../../../../../.agents/skills/CATALOG.md)<br>[.agents/skills/SKILLS_INDEX.md](../../../../../.agents/skills/SKILLS_INDEX.md) | 同步移除已下沉的 13 个重叠顶层活动条目及已退役的 `.NET/C#` 与无关 `ecc/` 条目，更新 `workloom` 与外部 Skill 的边界描述与引用路径。 |

**Step 4 验证**：
1. 校验所有改动 `SKILL.md` 的 YAML Frontmatter、`evals.json` JSON 格式与全仓相对链接。
2. 运行 `pnpm run check` 与 `pnpm guidance validate` 全绿。
3. 如实记录已运行项与未运行项（如宿主自动发现、真实端到端行为 eval 实跑）。

---

## 三、恢复条件与回滚策略

- **单步可逆**：每个 Step 对应 1 个独立语义 commit，任一步引入阻塞可通过 `git revert <sha>` 回退，不影响前置 #33 基线。
- **安装/依赖失败恢复**：若 `oxlint` 或 `knip` 安装因网络或锁文件策略受阻，记录完整错误并暂停 Step 1，不私自修改 supply-chain 策略或跳过 `--frozen-lockfile`。
- **ESLint 迁移保护**：在 `.oxlintrc.json` 验证通过全部现有源码前，不删除 `apps/desktop/eslint.config.js`。
- **中断恢复**：重新接手时按 [恢复任务](../../../../handbook/workflows/issue-driven-development.md#恢复任务) 回读 Issue #35 正文、最新进度评论与 `git log -n 5`，从下一个未完成 Step 继续。
