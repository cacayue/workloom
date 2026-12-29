---
type: dev-plan
issue: 114
milestone: Governance
track: foundation
code_status: merged
verify_status: verified
prs: [139]
created_at: 2026-11-29
updated_at: 2026-11-29
task_type: 路线图视图重构与研发周期校准
status: archived
---

# #114 参考 UE Public Roadmap 重构路线图视图并重校准 M1.3–M1.5 研发周期

所属 [Issue #114](https://github.com/cacayue/workloom/issues/114)（Open · `Governance` · `track:foundation` · `type:chore` · `state:in-progress`）。
基线：`chore/issue-114-roadmap-ue-refactor`，HEAD `58708125`（派生自 `milestone/m1.3`）。
依据：[计划目录与格式](../../README.md) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [工程与写作规范](../../../handbook/standards/engineering-and-writing.md) · [ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)。

## 1. 目标、已定决策与范围边界

解决当前 [ROADMAP.md](../../../../ROADMAP.md)、[PROGRESS.md](../../../../PROGRESS.md) 与 [docs/roadmap.json](../../../roadmap.json) 的三大结构性问题：① [scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs) 硬编码 `EXP_STAGES`（缺少 `M1.4`）导致 `M1.4` 定位渲染为 `undefined`、错列落入 `Later` 且在 Mermaid 路线图丢失；② 底层实现细节、源码包路径与 `Governance` 工程治理混入产品路线图，且同文重复渲染三张高密度宽表；③ `milestone/m1.3` 实际已交付 16+ 张对话核心硬化与 UI 单，而原命名的 Pi 驱动与底部终端尚未拆票，造成名实倒挂与周期蔓延错觉。

### 已拍板核心决策（D1–D4）

| 编号 | 决策项 | 已确认结论 |
| --- | --- | --- |
| **D1** | `M1.3`–`M1.5` 与远期池重校准 | ① `M1.3` 按既成交付事实重定名为 **「对话核心硬化与实时交互闭环」**（归口 `#62/#63/#73/#76–#82/#87–#89/#92–#95` 及在途 UI 收尾 `#110`）；② `M1.4` 聚焦 **「对话输入跃升与流控」**（Tiptap 胶囊、两阶段附件 v1、默认 Steer + Queue、流内复制与回底）；③ 原 `M1.3` 未拆票跨域项独立顺延为 **`M1.5 · Pi 多驱动与工作台内建工具`**（Pi 原生驱动 + 底部终端与文件结果入口）；④ `M2.1`–`M4.1` 统一纳入 **`Forward Looking`（远期探索池）**。 |
| **D2** | 对标 UE Public Roadmap 的职责三分 | ① [ROADMAP.md](../../../../ROADMAP.md) 只面向产品演进：按 **`Shipped` / `Current (Now)` / `Next` / `Forward Looking`** 波次 × **4 条用户价值泳道** 渲染卡片与成熟度标签（`Experimental` / `Beta` / `Production-Ready` / `Forward Looking`），移除源码包路径、`Governance` 行与第 3 张冗余证据长表；② [PROGRESS.md](../../../../PROGRESS.md) 承接当期战术执行、独立剥离的 **`Engineering Health / Governance`** 轨道与漂移/护栏告警；③ `PLAN.md` 证据索引下沉归口至 [docs/plans/README.md](../../README.md)。 |
| **D3** | Schema v2 与动态阶段推导 | [docs/roadmap.json](../../../roadmap.json) 升级 `schemaVersion: 2`，引入 `lanes`（4 大用户价值泳道）、能力卡 `maturity` 与 `userValue` 字段，将 `Governance` 剥离至独立 `engineeringHealth` 段；[scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs) 彻底移除硬编码 `EXP_STAGES`，按 `milestones` 数组顺序与 `horizon`（或活跃阶段推导）动态生成波次与 Mermaid 链路。 |
| **D4** | 研发周期护栏落档 | 在 [docs/handbook/workflows/issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) 补充两条硬护栏：**已封账模块 UI 冻结律**（体验微调与批量治理归入专属治理波次，单周期治理占比目标 `<= 25%`）与 **并行 Worktree WIP 上限**（活跃未合入 Worktree `<= 3` 个，合入后即时 `pnpm delivery sync --cleanup`）。 |

### 授权边界、关联单协调与不包含项

- **当前授权（计划审阅阶段）**：仅在独立 Worktree 落盘未提交的本 `PLAN.md` 供人工确认；不修改 `PROGRESS.md`、`docs/plans/README.md`、产品代码与测试文件，不执行 `commit` / `push` / 开 PR。
- **与 `#90` 反 Slop 审计的边界协调**：[issue-90/proposal.md](../legacy-plans/archive/legacy-work-items/issue-90/proposal.md) 指出了 `sync-progress.mjs` 中 `EXP_STAGES` 硬编码与 `verified` 宽松推导两类问题。本单负责消除 `EXP_STAGES` 硬编码并重构视图投影，保持现有状态推导函数接口清晰，不与 `#90` 的验收口径治理产生冲突。
- **不包含项**：
  - 不修改 `apps/*` 或 `packages/*` 产品业务源码；
  - 默认遵循 **4A 边界**：未获显式 4B 授权前不新增、修改或删除任何测试文件；
  - 遵守 [scripts/flow-context.mjs](../../../../scripts/flow-context.mjs) 切片守卫：切片分支不提交派生的 `PROGRESS.md` 与 `ROADMAP.md`（合入 `milestone/m1.3` 后统一运行 `pnpm progress:sync` 刷新）；不改动其他并行 Worktree。

---

## 2. 数据结构与投影脚本设计

### 2.1 [docs/roadmap.json](../../../roadmap.json) Schema v2 设计

将现行 `schemaVersion: 1`（6 个内部模块域 + `Governance` 混排）升级为面向用户价值的 `schemaVersion: 2`：

1. **4 条用户价值泳道（`lanes`，替代原 `domains` 的 6 域与 `packages` 源码路径）**：
   - `L1`：**Agent 运行与多驱动**（原 `D1` + `D3` 核心运行时与环境隔离）
   - `L2`：**统一对话与工作台**（原 `D2` 工作台外壳、Composer、工具时间线与终端入口）
   - `L3`：**知识记忆与代码感知**（原 `D4` 知识库、FTS5 反链、画像与 Graphify 图谱）
   - `L4`：**研发流程与视觉验收**（原 `D5` + `D6` 产品侧研发流、项目管理与代码画布验收）
2. **产品里程碑数组（`milestones`，不再包含 `Governance`）**：
   - 仅保留产品版本波次，顺序即权威阶段序：`M1.1` → `M1.2` → `M1.3` → `M1.4` → `M1.5` → `M2.1` → `M2.2` → `M3.1` → `M4.1`；
   - 新增可选字段 `horizonMode`: `"release" | "forward-looking"`（`M1.1`–`M1.5` 为 `"release"`，`M2.1`–`M4.1` 显式标记为 `"forward-looking"`，彻底消除硬编码判断）。
3. **产品能力卡（`capabilities`）**：
   - 每张卡包含：`id`、`lane`（`L1`–`L4`）、`milestone`、`track`（`foundation | flow`）、`maturity`（`experimental | beta | production-ready | forward-looking`）、`title`（面向用户的能力标题，去除数据库表名/RPC 内部术语）、`summary`（一句话用户价值）、`archRef`、`issues`。
   - **归口校准**：在 `M1.3` 下补充 `#87`/`#88`/`#89`（顶栏面包屑与侧边栏多项目导航）及 `#110`（线程界面对齐 T3）归口卡片，彻底消除未绑定体验票漂移告警；将 `m1.3-pi-driver` 与 `m1.3-workbench-tools` 迁至 `M1.5`（标记 `maturity: "experimental"`）。
4. **独立工程健康段（`engineeringHealth`）**：
   - 承接原 `gov-progress-roadmap`、`gov-flow-protocol`、`gov-quality-guidelines` 及新增的交付工具链（`#84`）、路线图重构（`#114`）等治理能力项，仅投影到 [PROGRESS.md](../../../../PROGRESS.md)，不再污染产品路线图。

### 2.2 [scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs) 改造边界

1. **动态阶段序（删除第 9 行 `EXP_STAGES`）**：
   - 新增 `getStageOrder(roadmap)` 直接读取 `roadmap.milestones.map(m => m.code)`；
   - `resolveActiveStageCode`、`resolveBranchStageCode`、`collectHistoricalMileWarnings`、`renderExperienceMermaid` 全部消费动态 `stageOrder`，自然覆盖 `M1.1`–`M1.5` 与 `M2.1`–`M4.1`。
2. **动态波次推导 `computeHorizonMap(roadmap, activeStageCode)`**：
   - `milestone.horizonMode === 'forward-looking'` 固定归入 **`Forward Looking`**；
   - 其余 `release` 阶段按 `activeIdx` 推导：`< activeIdx` → **`Shipped`**，`=== activeIdx` → **`Current (Now)`**，`> activeIdx` → **`Next`**（如当前在 `M1.3`，则 `M1.1–M1.2` 为 `Shipped`，`M1.3` 为 `Current (Now)`，`M1.4–M1.5` 为 `Next`，`M2.1–M4.1` 为 `Forward Looking`）。
3. **重构 `ROADMAP.md` 渲染器（两段式，砍掉冗余三表）**：
   - **Section 1 · 版本周期与成熟度总览**：简洁列出各波次里程碑（定位、完成度、用户价值闭环、Non-Goals），`Governance` 不出现；
   - **Section 2 · 按版本波次分组的能力泳道视图**（`Current (Now)` → `Next` → `Forward Looking` → `Shipped` 折叠或精简表）：每波次内按 `L1`–`L4` 泳道呈现卡片，附状态图标 + 成熟度徽章（`Experimental` / `Beta` / `Production-Ready` / `Forward Looking`）+ 关联 Issue；
   - 删除原 `renderEvidenceLedger`（第 3 张超长证据台账），保留页脚指向 [docs/plans/README.md](../../README.md)。
4. **增强 `PROGRESS.md` 投影器**：
   - 保留当期里程碑双轨进度、焦点工单与完整动态 Mermaid 路线图（含 `M1.4`、`M1.5`）；
   - 新增 **`## Engineering Health / 工程治理轨道`** 小节，渲染 `roadmap.engineeringHealth` 与远端 `Governance` 开放事项统计；
   - 在 `## 漂移检查` 补充并行 Worktree WIP 超限告警（`trees.length - 1 > 3` 时提示清理）。

### 2.3 文档与远端 Milestone 对齐

- [docs/architecture/README.md](../../../architecture/README.md)：更新 `分阶段交付路线图（M1–M4）` 表格（第 142–151 行），与 `M1.3`（对话核心硬化）、`M1.4`（对话输入跃升与流控）、`M1.5`（Pi 多驱动与基础工具）保持一致。
- [docs/handbook/workflows/issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md)：在 `里程碑收口` 与 `选择 worktree` 章节补充已封账模块 UI 冻结律、治理分流比例约束与 WIP 上限。
- **远端 GitHub Milestones**（人工确认后执行）：更新 `M1.3` 标题/描述、创建或校准 `M1.4` / `M1.5` Milestone，核对并关闭已合入 PR `#74` 对应的 `#73`。

---

## 3. 逐文件改动清单

| 文件路径 | 变更类型 | 改动内容摘要 |
| --- | --- | --- |
| [docs/roadmap.json](../../../roadmap.json) | 重构 | 升级 `schemaVersion: 2`：4 条 `lanes`、`milestones` 校准 `M1.3`–`M1.5` 并标记 `Forward Looking`、卡片补充 `maturity`/`summary`、归口 `#87`–`#89`/`#110`、剥离 `engineeringHealth` |
| [scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs) | 重构 | 移除硬编码 `EXP_STAGES`，实现动态波次推导、`ROADMAP.md` UE 风格卡片视图与 `PROGRESS.md` 工程健康区及 WIP 告警 |
| [docs/architecture/README.md](../../../architecture/README.md) | 更新 | 同步 `分阶段交付路线图（M1–M4）` 表格，补齐 `M1.3`–`M1.5` 口径 |
| [docs/handbook/workflows/issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) | 更新 | 补充已封账 UI 冻结律、横向治理分流规则与并行 Worktree WIP 上限 |
| [ROADMAP.md](../../../../ROADMAP.md) / [PROGRESS.md](../../../../PROGRESS.md) | 派生（合入后刷新） | 切片内仅本地运行 `pnpm progress:sync` 抽检产物质量，**提交前还原不入切片提交**；PR 合入 `milestone/m1.3` 后统一刷新提交 |

---

## 4. 有序实施步骤、验证与回退

| 步骤 | 改动对象 | 验证命令与预期结果 | 失败/回退条件 |
| --- | --- | --- | --- |
| **Step 1 · 升级声明源** | [docs/roadmap.json](../../../roadmap.json) | `node -e "JSON.parse(require('fs').readFileSync('docs/roadmap.json','utf8'))"` 退出码 0；核对无重复 `id`、全部 `archRef` 路径存在、`#87`–`#89` 已归口 | JSON 校验或引用路径缺失时立即修正，不进入 Step 2 |
| **Step 2 · 重写投影脚本** | [scripts/sync-progress.mjs](../../../../scripts/sync-progress.mjs) | 运行 `pnpm progress:sync` 退出码 0；检查生成的 `ROADMAP.md` 含 0 处 `undefined`、无 `Governance` 产品行、`M1.4`/`M1.5` 位于 `Next`、`M2.1–M4.1` 位于 `Forward Looking`；检查 `PROGRESS.md` Mermaid 含完整 `M1.1→M1.5→M4.1` 且含 `Engineering Health` 小节 | 若离线/在线任一路径报错或渲染错位，修正脚本并重跑；检查完毕后执行 `git checkout -- ROADMAP.md PROGRESS.md` 遵守切片守卫 |
| **Step 3 · 同步架构与流程文档** | [docs/architecture/README.md](../../../architecture/README.md)、[docs/handbook/workflows/issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) | 核对两文档与 `docs/roadmap.json` 的 `M1.3`–`M1.5` 文案一致，无断链 | 若发现术语或链接漂移，当场修齐 |
| **Step 4 · 门禁验证与交付准备** | 全切片改动 | 运行 `pnpm run check && pnpm test` 退出码 0；运行 `pnpm flow` 确认 `commit: allowed`（仅含声明源、脚本、文档与计划，不含派生视图） | 任一门禁失败不得 `--no-verify`，按 stderr 修复；若整体方案需回退，直接丢弃切片分支 `chore/issue-114-roadmap-ue-refactor`，主仓零污染 |
| **Step 5 · 合入后集成刷新（PR 合入后）** | `milestone/m1.3` 主工作区 + 远端 GitHub Milestones | PR 合入后运行 `pnpm delivery sync --cleanup`，同步远端 Milestone 描述并关闭 `#73`，再运行 `pnpm progress:sync` 刷新并提交 `ROADMAP.md` 与 `PROGRESS.md` | 若远端 Milestone 权限受限，记录命令留待人工执行 |

---

## 5. 验收标准与 Test Selection

### 验收标准（对齐 Issue #114）

- **AC1（零失步与动态推导）**：`sync-progress.mjs` 无硬编码 `EXP_STAGES`，支持动态 `M1.1`–`M1.5` 与 `Forward Looking`，`ROADMAP.md` 零 `undefined`、零错列，`PROGRESS.md` Mermaid 完整展示演进链路。
- **AC2（UE 风格卡片视图与治理剥离）**：`ROADMAP.md` 按版本波次 × 4 大用户能力泳道渲染卡片与成熟度标签，`Governance` 剥离至 `PROGRESS.md` 的 `Engineering Health` 区块。
- **AC3（周期校准与漂移清零）**：`docs/roadmap.json` 与 `docs/architecture/README.md` 的 `M1.3`–`M1.5` 口径一致，`#87`–`#89` 归口后不再触发无主体验票告警。
- **AC4（门禁绿灯）**：`pnpm run check && pnpm test` 全部通过（退出码 0）。

### Test Selection（默认 4A vs 可选 4B 确认项）

- **默认方案（4A · 不写测试，当前生效）**：按根规则默认不新增、修改或删除测试文件；通过执行 `pnpm progress:sync` 实测渲染产物、核对离线/在线输出以及运行现有全量门禁 `pnpm run check && pnpm test` 完成验证。
- **可选增强（4B · 需用户显式授权）**：若用户本轮明确授权，可导出 `sync-progress.mjs` 中的纯函数（`getStageOrder`、`computeHorizonMap`、`renderRoadmap`），在 `scripts/__tests__/` 下新增单元测试并接入 [vitest.config.mts](../../../../vitest.config.mts)，锁死 `M1.4`/`M1.5` 动态波次与 `Forward Looking` 回归边界。

---

## 6. 工作区坐标与证据

- **工作树路径**：`/home/cacayue/.t3/worktrees/MyAgent/chore-issue-114-roadmap-b701749669475df3`
- **分支与基线**：`chore/issue-114-roadmap-ue-refactor`（HEAD `58708125`，基线 `milestone/m1.3`）
- **绑定单号**：[Issue #114](https://github.com/cacayue/workloom/issues/114)
- **前序讨论来源**：[Roadmap重构与研发周期对齐](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/15c82c9a-ac49-4331-9008-23eedfe1f762)

### 2026-11-30 · 切片生成抽检

在线投影：M1.1–M1.2 已交付，M1.3 当期，M1.4/M1.5 为 Next，其余四个版本均为 Forward Looking。两份视图未出现 undefined；产品路线图不含 Governance。工程轨道独立显示，WIP 为 18 > 3；#87–#89 未出现在未绑定告警中。断开 GitHub 连接后仍按本地里程碑分支定位 M1.3，保留九节点 Mermaid 链，远端计数显示未知。抽检后已还原两个派生文件。

本轮按实施授权仅运行生成检查、静态门禁与 flow；不执行 pnpm test，原 AC4 中的测试部分未验证。
