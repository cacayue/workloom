# Issue #35：Workloom 现代化工程底座与可检索指引体系方案

- 关联 Issue：[cacayue/workloom#35](https://github.com/cacayue/workloom/issues/35)
- 前置基线：分支 `issue-5-local-runtime`，提交 `fbc1959aec10bad763d78520c306ac2cad1f5264`（[#33](https://github.com/cacayue/workloom/issues/33) 已完成 `packages/*` 工作区收录、`catalog:` 统一 TypeScript `6.0.3` / `effect@4.1.3` / `@types/node@24.19.2` 及 `packages/client-runtime/src/client.ts` 归位；[#34](https://github.com/cacayue/workloom/issues/34) 已抽取共用 `workloom-toolchain` 入口）
- 实施计划：[plan.md](plan.md)

---

## 一、问题诊断：为什么“一讲就会、一做就错”

近期开发先后暴露出两类表面不同、根因一致的问题：

1. **指引侧问题**（已在 #34 初步收敛）：工具链共性曾散落在前端/Host/测试/构建技能中；参考项目实现曾与本仓规范混写；单个错误码（TS2307）曾被当成技能入口。
2. **工程侧问题**（在 #33 中暴露并止血）：共享包移出 `apps/packages/` 后工作区漏收导致根 `typecheck` 假绿；`provider-core` 漏声明直接依赖 `effect`；`packages/client-runtime/client.ts` 落在 `src/` 外导致 `tsconfig` 静默漏检；未显式要求时 Agent 容易暴力将所有内部文件铺入 `package.json` 的 `exports` 或滑回旧版本 Node/TS 写法。

从第一性原理看，根因有三：

- **训练先验拉偏**：问答态模型能复述 Node 24+/TS 6/Monorepo 最佳实践，编码态注意力集中在业务逻辑和消错，本能滑回训练语料众数（Node 18 写法、暴力 `exports`、局部复制类型）。
- **全量离线手册无法承担编码前纠偏**：`.agents/skills/workloom/resources/standards/` 存有 5 万余行上游文档，但它属于“字典”而非“反模式禁令”；模型觉得自己“会”时不会主动翻阅，且全量手册无法常驻注意力窗口。
- **确定性门禁缺失**：工作区只有单包 `apps/desktop/eslint.config.js`，缺少全仓 Linter、未声明依赖/幽灵文件扫描、包结构/依赖方向校验和 CI，导致“做到 A→B 跳过 C”或“自创方案 D”不会遇红灯。

---

## 二、参考项目本地调研与取舍

基于主工作区 `Reference/` 一手源码核对（只读分析）：

| 参考来源 | 一手观察到的核心做法 | 本仓决策（采纳 / 调整 / 拒绝） |
| --- | --- | --- |
| **T3 Code**（`Reference/agent-runtimes/t3code`） | 弃用传统 ESLint，统一 Oxlint/Oxfmt（经 `vite-plus`）；根 `tsconfig.base.json` + `tsconfig.effect.json`（`@effect/language-service`）；`knip` 查文件/依赖/导出；`no-restricted-imports` 附带教学型报错；35 条自研 `oxlint-plugin-t3code` 规则。 | **采纳**：Oxlint 全仓基线、根 `tsconfig.base.json`、`knip`、教学型 `no-restricted-imports`。<br>**后置**：`@effect/language-service`（待 `apps/server` Effect 资源层代码铺开后仅挂 Host 层，遵循[技术栈边界](../../architecture/01-technology-stack.md#effect-仅用于-host-基础设施)）及自定义 `oxlint-plugin-workloom`（随高频坑按需逐条增补）。 |
| **Orca**（`Reference/agent-runtimes/orca`） | 同样采用 Oxlint + Oxfmt；`.oxlintrc.json` 启用 `typescript`、`unicorn`（强制 `prefer-node-protocol`、`prefer-at`、`prefer-import-meta-properties` 等现代写法）、`react`、`react-hooks`、`react-perf`，按目录 `overrides` 隔离前后端；叠加 `oxlint-plugin-react-doctor`、`oxlint-plugin-anti-slop`、`ast-grep` 与百条历史债 ratchet。 | **采纳**：Oxlint 现代 `unicorn`/`typescript`/`react` 规则组合、按目录隔离 `overrides`。<br>**后置**：`react-doctor`、`anti-slop`、`ast-grep`。<br>**拒绝**：面向历史债务的上百条 ratchet（Workloom 为新仓，直接立绿灯门禁）。 |
| **Google `modern-web-guidance-src`**（`Reference/agent-skills/modern-web-guidance-src`） | 用“按意图检索的原子指引卡（`search` → `retrieve`）+ 黄金示例与例外边界（`keepWhen`/`dropWhen`）+ 确定性旧模式扫描（`legacy-scan`）+ 自证披露 + 行为评估 Grader”四步闭环解决编码态跑偏；仓库本身也用 Oxlint。 | **采纳**：原子场景卡、`search / retrieve / scan` 本地三命令工作流、机器报错映射 `<guide-id>`、行为级 eval。<br>**拒绝**：向量 RAG 模型、云端存储与 Web Dashboard（单仓几十张卡用轻量本地关键词索引即可）。 |

**与官方 Skill 的分工边界**：
- HTML / CSS / DOM / 无障碍与浏览器平台特性：继续直接调用仓内已有的 [modern-web-guidance](../../../.agents/skills/modern-web-guidance/SKILL.md)，不重复建设。
- 工具自身完整语法与高级配置（pnpm、Vite、Vitest、Vue）：继续由 `antfu-ecosystem/*` 承担参考职责，不在 `workloom-toolchain` 复制第二份手册。
- **Workloom 工程结构、Node 24+、TypeScript 6、Effect 4、React/Vite/SQLite 架构范式**：由本仓 **Oxlint/Knip/结构门禁（引擎 A）+ `workloom-guidance`（引擎 B）** 协同承接。

---

## 三、目标四层架构与双引擎设计

### 3.1 四层资产边界（单一维护源）

| 层次 | 职责 | 承载文件 | 约束强度 |
| --- | --- | --- | --- |
| **L1 确定性工程底座（Harness）** | 把“不该犯的错”变成秒级红灯，报错信息自带纠偏指令 | `tsconfig.base.json`、`.oxlintrc.json`、`knip.jsonc`、`scripts/check-repo-conventions.mjs`、根 `package.json`（`pnpm run check`）、`.github/workflows/ci.yml` | 机器强制 |
| **L2 项目真值层（SSOT）** | 定义目录职责、包依赖 DAG、类型单一归属与工程条款 | [AGENTS.md](../../../AGENTS.md)、`packages/AGENTS.md`（新建）、[apps/AGENTS.md](../../../apps/AGENTS.md)、[engineering-and-writing.md](../../handbook/standards/engineering-and-writing.md) | 项目契约 |
| **L3 执行技能与原子指引（Skills + Guidance）** | 编码前用 1 屏反先验纠偏表覆盖旧习惯，指明黄金路径与 A→B→C 完工证据 | `.agents/skills/workloom/guidance/`、`scripts/workloom-guidance.mjs`、6 个 `workloom-*` Skill 与行为级 `evals.json` | 流程与检索约束 |
| **L4 离线字典与外部参考** | 查精确 API 签名、小版本细节与外部设计对照，不承担日常防跑偏 | `.agents/skills/workloom/resources/standards/`、[sources.md](../../../.agents/skills/workloom/resources/sources.md)、`antfu-ecosystem/*`、`Reference/` | 按需查阅 |

### 3.2 引擎 A：确定性门禁分工

1. **根 `tsconfig.base.json`**：统一 `strict`、`verbatimModuleSyntax`、`erasableSyntaxOnly`、`skipLibCheck`、`moduleDetection` 等基线；各包按 NodeNext（`packages/*`、`apps/server`、`apps/desktop` node 配置）或 Bundler（`apps/desktop` app 配置）继承。
2. **全仓 `.oxlintrc.json`**：取代单包 `apps/desktop/eslint.config.js`（移除 `apps/desktop` 冗余 ESLint 依赖链），毫秒级执行；用 `overrides` 将 React 规则限定在 `apps/desktop/**`，并在 `packages/client-runtime/**`、`apps/desktop/**` 用 `no-restricted-imports` 阻断 `node:*`、`@effect/platform-node` 及跨层导入 `apps/server`。
3. **`knip.jsonc`**：全工作区扫描未声明直接依赖、未引用文件与孤儿导出。
4. **`scripts/check-repo-conventions.mjs`**（零第三方依赖 Node ESM）：专门覆盖 Oxlint 与 Knip 管不到的 6 条 Workloom 结构硬约束（C1 工作区全覆盖、C2 共享包默认单入口 `exports["."] = "./src/index.ts"`、C3 核心共享依赖走 `catalog:`、C4 无 `src/` 外幽灵 `.ts`/`.tsx` 源码、C5 包单向依赖 DAG、C6 所有 workspace 包具 `typecheck` 且继承根 `tsconfig.base.json`）。每条失败输出同时给出目标文件、违反条款、修复建议及对应 `pnpm guidance retrieve <id>`。

### 3.3 引擎 B：本地 `workloom-guidance`（轻量版 `$modern-web-guidance`）

1. **原子指引卡（`.agents/skills/workloom/guidance/<domain>/<id>.md`）**
   - 首批只沉淀当前真实代码已踩坑或即将高频触发的 8 张卡（每张 40~70 行，单屏可读）：
     - `engineering/monorepo-package-exports`
     - `engineering/workspace-catalog-deps`
     - `engineering/package-dag-and-ssot`
     - `engineering/deterministic-tests`
     - `language/node-24-modern-apis`
     - `language/typescript-erasable-esm`
     - `framework/effect-v4-resource-scope`
     - `framework/react-19-state-ownership`
   - 统一 Frontmatter：`id`、`domain`、`baseline`、`triggers`、`enforced_by`。
   - 统一四段正文：`❌ 禁止（旧习惯/暴力解）`、`✅ 本仓现代做法（Golden Pattern）`、`例外边界`、`完工验证（A→B→C）与离线字典指针`。
2. **本地零依赖 CLI（`scripts/workloom-guidance.mjs`，根脚本 `pnpm guidance`）**
   - `pnpm guidance search "<2-5词场景>"`：按 frontmatter 与标题关键词评分返回候选列表（含 `id`、`domain`、`enforced_by`）。
   - `pnpm guidance retrieve "<id1,id2>"`：输出完整原子卡正文。
   - `pnpm guidance scan [path]`：运行 `check:conventions` + `oxlint` + `knip`，并按规则映射表输出受命中违规对应的 `pnpm guidance retrieve <id>` 建议，形成“报错 → 查卡 → 一次改对”闭环。

### 3.4 防退化闭环（踩坑升级漏斗）

固化进 [.agents/skills/workloom/README.md](../../../.agents/skills/workloom/README.md)，后续每次出现“一讲就会、一做就错”按优先级从上往下落：

1. 能做成 `check-repo-conventions` / `.oxlintrc.json` / `knip` / `tsconfig` 自动报错 → **直接升级 L1 门禁**；
2. 能固化进结构样板（`@workloom/contracts`）→ **更新样板**；
3. 机器无法判定的语义或跨步验证 → **新增或更新 1 张原子卡 + 1 条行为级 eval**；
4. 仅属个案排障或上游知识 → **归入 `docs/lessons/` 或 `Reference/`，不膨胀 Skill 正文**。

---

## 四、不包含项与风险控制

- **不包含项**：不改产品业务逻辑；不触碰未跟踪草稿 `packages/provider-core/src/server/`；不提前安装 `@effect/language-service`、`oxlint-plugin-react-doctor`、`oxlint-plugin-anti-slop`、`ast-grep`；不构建向量检索或外部服务。
- **主要风险与缓解**：
  1. *迁移 `apps/desktop` ESLint 到 Oxlint 时出现规则覆盖缺口或误报* → 实施前先对照 [apps/desktop/eslint.config.js](https://github.com/cacayue/workloom/blob/23465b5c54ffa110af329f09b2a8e84a6bdde3c2/apps/desktop/eslint.config.js) 已有规则（`js.recommended`、`tseslint.recommended`、`react-hooks`、`react-refresh`）逐项核对 Oxlint 等价规则，先验证全仓零报错再移除旧 ESLint 依赖。
  2. *`knip` 在当前脚手架阶段对刚建立的共享包导出产生误报* → 在 `knip.jsonc` 中明确定义 `packages/*` 与 `apps/*` 的合法入口（`src/index.ts`、`src/main.ts`、`src/main.tsx`），并在验证时分别测试“真实未用文件/未声明依赖必报红”与“合法公开入口不误报”。
  3. *TS `6.0.3` 抽根 `tsconfig.base.json` 导致 `apps/desktop`（Bundler 模式）与 `apps/server`（NodeNext 模式）配置冲突* → 根基线只放与模块解析无关的通用严格选项，模块解析和输出目录留在各包局部配置。

---

## 五、人工审查确认清单（启动 Step 1 实施前）

1. 是否同意用全仓 `.oxlintrc.json` 替代 `apps/desktop/eslint.config.js`（并清理 `apps/desktop` 旧 ESLint 依赖）？
2. 首批 6 条结构门禁（C1–C6）与 8 张 `workloom-guidance` 原子卡的范围是否符合预期、有无增删？
3. 是否授权按 [plan.md](plan.md) 的 Step 1 → Step 4 顺序在 `issue-5-local-runtime` 上逐切片实施并本地提交？
