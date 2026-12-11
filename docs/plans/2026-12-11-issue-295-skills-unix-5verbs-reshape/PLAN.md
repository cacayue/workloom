---
type: dev-plan
issue: 295
related_issues: [161, 165, 265, 276, 289]
milestone: M1.5
track: foundation
status: active
code_status: planned
verify_status: pending
prs: []
created_at: 2026-12-11
updated_at: 2026-12-11
---

# #295 Skill 体系 Unix 化重塑：5 动词极简入口、四层渐进披露与自进化验证闭环

## 1. 目标边界、基线与开发前四项检查

### 1.1 合同入口、基线与范围边界

- **合同入口**：[Issue #295](https://github.com/cacayue/workloom/issues/295) · 本地工作项 [skills-unix-5verbs-reshape.md](../../work/skills-unix-5verbs-reshape.md)（Milestone: `M1.5` / Track: `foundation` / 治理基础重塑）。
- **代码与分支基线**：独立 worktree 分支 `refactor/issue-295-skills-unix-5verbs-reshape`，基于 `milestone/m1.5` @ `57b18ab4`；本文所有 `file:line` 锚点及 64 个 `SKILL.md` 全量清单均已按该提交实码核实。
- **不阻断 M1.5 产品验收**：本工作包仅涉及 `.agents/skills/`、`.agents/references/`、`.agents/servers/decision-router/`、`scripts/` 治理工具链与 `AGENTS.md` / `docs/handbook/` 指导文档，不触碰 `apps/desktop`、`apps/server`、`packages/*` 任何生产运行时逻辑，不阻断 M1.5 产品实机验收与发版。
- **核心量化目标与边界**：
  1. 将宿主顶层扫描发现面从现有 **64 个 `SKILL.md`** 收敛至 **13 个 `SKILL.md`**（**5 个顶层单一职责动词 + 4 个 Workloom 专务/域 Skill + 4 个独立正交工具**，压缩 **79.7%**），消除“60+ 入口互相打架、宿主盲选、双层路由维护成本高”的结构性问题；
  2. 将“验证与演进”从纯文字指南重塑为 **三层验证塔（`verify`）+ 闭环进化（`evolve`）**：**默认先用 4A（机械护栏 + 可复现运行观测 + 独立审查），仅在命中指定风险边界且获人类明示授权时按需申请 4B**，同时保持 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 与[测试编写边界](../../handbook/standards/engineering-and-writing.md#测试编写边界)不动摇；
  3. 同步清零技能文档中的历史漂移（如 `Orca Dark / T3 Light` 旧竞品主题名残余、僵尸 `reference-stub` 占位符、`workloom-guide` 静态路由耦合），并妥善保全既有可执行运行资产（如 `pi-agent-cli`）的调用契约。
- **当前阶段授权**：本轮仅修订施工级 `PLAN.md` 与 [skills-unix-5verbs-reshape.md](../../work/skills-unix-5verbs-reshape.md)；不改 `.agents/`、`scripts/`、生产源码或测试文件，不执行 commit / push。后续 Wave 1、Wave 2+3 原子切换（含针对具体测试文件与行为的 4B 写测授权以及评测集授权）与 Wave 4 实测收口按阶段分别取得人工授权后推进。

### 1.2 明确不做（Global Non-Goals）

- **不新建任何顶层第 6 个动词（如 `formal` / `review` / `pm` / `ship`）**：形式化验证作为 `verify` 内按需工具箱；独立审查并入 `verify`；项目管理与拆票拆入 `plan`/`evolve`；交付由 `build` + `pnpm delivery` 承载。
- **不动摇 ADR 0012 与三项核心红线**：`apps/desktop` 永久禁止自动化断言套件；核心包与治理脚本默认只跑已有测试，4B 写测仍须任务合同或本轮用户明确授权；前端新页面/新面板/复杂弹窗/布局重构仍强制经过 `workloom-ui-design` 人工签字闸门。
- **不搬迁 `.agents/skills/workloom/guidance/` 的物理根目录**：保持 `guidance/<domain>/<id>.md` 路径与 `pnpm guidance` CLI 接口稳定，避免无收益波及 `scripts/workloom-guidance.mts:14` 与 `scripts/__tests__/cache-properties.test.mts:15`。
- **不修改 `apps/` 或 `packages/` 生产源码**（唯一例外为 Wave 4 可选顺手同步 `apps/desktop/src/features/thread/tiptap-composer.stories.tsx:21-24` 的演示故事文案，且不改变任何行为）。
- **不将 TLA+ / 模型检查接入 `pnpm run check:fast` 或 CI 热环**：仅对全仓 3–4 个核心并发/恢复/租约协议作为设计级离线证明按需运行。

### 1.3 开发前四项检查

按[Issue 驱动开发 · 开发前四项检查](../../handbook/workflows/issue-driven-development.md#开发前四项检查)逐项锁定：

1. **归属（Ownership & >400 行热点保护）**：
   - **第 0 层常驻发现面**：根 [AGENTS.md](../../../AGENTS.md) 仅承载“漏了就越权”的硬红线与导航指针；5 个顶层动词归属 `.agents/skills/{plan,build,verify,evolve,debug}/SKILL.md`；4 个独立正交工具归属 `.agents/skills/tools/<name>/SKILL.md`。
   - **第 1 层专务闸门与域实现**：归属 `.agents/skills/workloom/{workloom-ui-design,workloom-frontend,workloom-host,workloom-test}/SKILL.md`；`guidance` 卡继续归属 `.agents/skills/workloom/guidance/<domain>/<id>.md`。
   - **第 2 层按需知识与高级工具箱**：`verify/RUNBOOK.md`、`verify/features/*.md` 与 `verify/formal/*.md` 归属 `.agents/skills/verify/`（非 `SKILL.md`，不进入宿主发现面）；离线参考资料归属 `.agents/references/`；工程复盘归属 [docs/lessons/](../../lessons/README.md)；低频运维手册归属 `docs/handbook/workflows/`。
   - **第 3 层机械底座与热点约束**：`scripts/sync-skills.mts`（244 行）与 `scripts/skill-invocation.mts`（64 行）负责目录结构、索引与请求门禁校验；`scripts/workloom-router.mts` 当前 **503 行（超过 400 行阈值）**，Wave 2+3 原子切换仅允许对其做**去耦合接线修改**（将 `routing-graph.json` 路径改为 `.agents/servers/decision-router/routing-graph.json` 并移除 `workloom-toolchain` 硬编码加权），**严禁向 `workloom-router.mts` 塞入任何新业务职责**。

2. **实现选择（Reuse / Extend / Adapt / Build）**：
   - **扩展复用现有底座**：继续复用 `scripts/sync-skills.mts`（目录扫描与 `CATALOG.md` 生成）、`scripts/workloom-guidance.mts`（`guidance` 卡片检索与扫描推卡）、`scripts/gov.mts`（治理增量缓存）、`scripts/flow-context.mts`（轨道判定）与 `pnpm ui:inspect`（离屏无断言观测），不另造第二套脚本引擎或外部调度框架。
   - **自建精炼动词契约与 `verify` 观测骨架**：新建 5 个顶层动词 `SKILL.md` 及 `verify/RUNBOOK.md`、`verify/features/` 骨架；上游方法论（Matt Pocock / pstack / Qiushi / antfu）精粹内化为对应动词的可执行检查点，原文档下沉至 `.agents/references/upstream/` 保留溯源与许可。
   - **外部形式化工具按需选用**：第 1 档复用仓内已有依赖 `fast-check`（零新增运行时依赖）；第 2 档设计级 TLA+（`tlaplus` / `pstack/statechart`）仅作为可选离线设计工具，不绑定 `package.json` 必装依赖，退出成本为零。

3. **多阶段状态与跃迁边界（核心设计公理）**：
   - **关键澄清：5 个动词是“人的动作入口”，不是“项目的 5 个线性状态”**。项目的持久化状态仍由本地工作项 `docs/work/<slug>.md` 的 `status: open | verifying | done`（[ADR 0021](../../decisions/0021-arch-driven-local-pm.md)）和 Git 分支/PR 状态承载；同一工作项可在 `plan` / `build` / `verify` / `debug` / `evolve` 间按证据回环，但跨授权边界必须硬停。
   - **判别字段与门禁状态机**：

| 跨界跃迁 | 判别条件 / 闸门 | 允许转换 | 拒绝转换（硬停动作） |
| --- | --- | --- | --- |
| `plan`（探索）→ `plan`（收敛落盘） | 方向已拍板 + Track B 查重完成 + 分别核对建单/本地落盘、远程同步、worktree 独立授权 | 按已获授权范围生成本地工作项与 `PLAN.md`；另获对应授权后才执行远程同步或绑定 worktree | 未获建单/写入授权直接写 `docs/work/`；凭“写计划”推导 `pm:gh sync` 或 `delivery start`；在 `plan` 内改生产代码 |
| `plan` → `build`（前端新布局/新页面/新面板/复杂弹窗） | `ui_signoff` 闸门 + `workloom-ui-design` 签字记录 | 先经 `workloom-ui-design` 产出同构 TSX/Story → 人类明确签字 → 进入 `build` + `workloom-frontend` 接线 | 跳过 UI 签字直接接真实路由/Host API；UI 阶段偷改 Host 代码 |
| `build` → `verify` | L1/L2 静态与已有套件底座状态 | L1/L2 通过 → 进入 `verify` 中层（RUNBOOK / 真机读回）与顶层（独立审查） | 底座静态/已有测试未过直接宣称可验（必须打回 `build`） |
| `verify` → `workloom-test`（4B） | **正向目录白名单**（仅限核心包 `packages/contracts`、`packages/provider-core`、`apps/server` 或治理脚本 `scripts/` 的确定性边界）+ 命中 4B 风险雷达 + 任务合同或本轮人类明示授权覆盖的具体测试文件与具体行为 | 获明确授权后加载 `workloom-test`，仅在授权文件与行为边界内新增、修改、移动或删除测试 | 在 `apps/desktop` 写任何断言测试；在白名单外目录默认写测；凭“继续/验证一下”擅自新增、修改、移动或删除任何测试文件 |
| `debug` → `build` | 本轮任务授权类型（只读定位委托 vs 已含修复授权） | 原任务已授权修复 → 携带最小复现反例与根因 `file:line` 交回 `build` 实施修复 | 仅授权只读排查时顺手改代码；无新证据连败 2 次仍盲猜续改 |
| `build`/`verify` → 提交 / 推送 / 合并 / 关单 | 分离的交付授权（commit / push / PR / merge / close） | 逐项核对对应授权后经 `pnpm delivery` / `pnpm pm:gh` 执行 | 由 commit 推导 push 权限；未验收即用 `Closes #N` 关单；使用 `--no-verify` |
| `verify`/`evolve` → 规则/门禁/Skill 写入 | 治理范围写入授权 + 三段反例试金石（针对新硬门禁） | 获治理写入授权后沉淀护栏/卡并同步删旧文字 | `evolve` 顺手混做新业务功能，或未经授权直接改写全仓门禁 |

4. **旧入口退役与回退判据**：
   - **零双轨并存与零红态合入原则**：内部路由入口（`workloom-guide`、`flows/*.md`、被内化合并的旧 Skill）与门禁脚本不可拆成“先放新目录再改白名单”或“先删最后一个 `reference-stub` 再改测试”的红态中间合入。Wave 1 保持全绿可独立合入；**Wave 2 明确定义为同分支内不可独立合入的内容准备阶段，与 Wave 3 合并为同一个原子可合入切换候选（Wave 2+3 原子切换）**，一次性完成新 5 动词、`tools/`、`.agents/skills.json`、`sync-skills.mts`、`routing-graph.json`、`CATALOG.md`、全量活跃文档链接及获 4B 授权的测试同步，**禁止合入后长期保留“旧 `workloom-guide` + 新 5 动词”两套并行顶层路由，也禁止出现独立合入即断绿的 Wave 2**。
   - **原子切换前硬前置条件与回退目标**：进入 Wave 2+3 原子切换前，必须先取得针对具体测试文件（`scripts/__tests__/policy-properties.test.mts` 及任何拟移动/删除的技能内测试文件）与具体行为的 4B 写测授权；**未获授权时直接停在切换前，严禁先删最后一个 `reference-stub`**。Wave 2+3 原子切换的**唯一回退目标是绿色的 Wave 1**（单步 `git revert` / 重置回 Wave 1 即可恢复既有 `pnpm skills:check && pnpm run check && pnpm test` 全绿）。若确需提前独立合入内容草案，草案只能暂存在宿主与 `sync-skills.mts` 均不扫描的隔离路径，且保留域包不得提前链接尚未生效的活动路径（本计划默认不走草案先行，直接采用 Wave 2 内容准备 + Wave 3 原子切换）。
   - **回退判据与撤旧责任**：若 Wave 4 隔离冷启动实测或 `/plan` 显式命令冲突实测出现红线失守或宿主内置命令冲突，须在 Wave 4 授权范围内修正对应动词 `description` / 硬禁区文案或按冲突预案调整项目显式调用名并复测，不得降级恢复 64 个旧 Skill 混排。所有上游资料与历史退役记录保留在 `.agents/references/upstream/` 与 `SourceProject/skills/README.md`，由治理维护者（#295 负责人）在 Wave 4 收口确认。

## 2. 四层金字塔与三层渐进式披露体系

### 2.1 四层金字塔与三层渐进式披露模型

本次重塑将原有扁平的 64 个 `SKILL.md` 压实为**四层金字塔**，并配合宿主加载的**三层渐进式披露**（L0 常驻元数据 `name + description` → L1 命中后读取 `SKILL.md` 正文 → L2 按任务需要按需读取子指引/RUNBOOK/guidance/离线参考）：

```text
第 0 层 · 常驻发现面（宿主扫描，共 13 个 SKILL.md，替代原 64 个）
├── 根 AGENTS.md（极瘦：仅留“漏了就越权”的硬红线 + 5 动词/目录指针）
├── 5 个单一职责顶层动词：plan · build · verify · evolve · debug
├── 4 个 Workloom 专务/域 Skill（第 1 层能力，直达零中转）：
│   workloom-ui-design · workloom-test · workloom-frontend · workloom-host
└── 4 个独立正交工具 Skill（tools/）：
    visual-answer · humanizer-zh · unslop · development-handoff

第 1 层 · Workloom 专务闸门与域实现（4 个，已从原 9 个收敛）
├── workloom-ui-design（不可跳过的人工签字闸门）
├── workloom-test（4B 外科手术刀，apps/desktop 永久禁入）
├── workloom-frontend（签字后 Dev 接线与前端域契约）
└── workloom-host（Host 服务、协议、SQLite、执行器域契约）

第 2 层 · 按需知识库与高级工具箱（零 SKILL.md，彻底移出顶层发现面）
├── .agents/skills/verify/RUNBOOK.md + verify/features/*.md（Feature Map）
├── .agents/skills/verify/formal/（形式化验证工具箱：第 1 档轻形式化 + 第 2 档 TLA+/statechart）
├── .agents/skills/workloom/guidance/<domain>/<id>.md（pnpm guidance retrieve/search）
├── .agents/references/（离线参考与上游方法原件，宿主不扫描）
└── docs/handbook/workflows/（含下沉的 deployment-and-recovery.md）+ docs/lessons/

第 3 层 · 机械确定性底座（可自动化绝不靠文字提醒）
└── pnpm flow · pnpm pm:status · pnpm delivery · pnpm run check:fast / check · pnpm ui:inspect · pnpm skills:check
```

**三层渐进式披露预算控制**：
- **L0（常驻扫描）**：仅 13 条 `name + description`；每条 `description` 严格写清三要素——**何时选 / 何时不选 / 产出什么**，杜绝“万能入口”语义重叠。
- **L1（命中即读）**：每个顶层动词 `SKILL.md` 建议 ≤ 85 行；每个 `workloom/*` 域 Skill 建议 ≤ 60 行（沿用 `.agents/skills/AGENTS.md:9` 复核红线，不设硬报错但超限即审查是否应拆入 L2）。
- **L2（按需拉取）**：`verify/RUNBOOK.md`、`verify/features/*`、`verify/formal/*`、`guidance` 卡与 `.agents/references/*` 仅在明确命中场景或报错 `stderr` 给出卡 ID 时读取，日常普通会话零 Token 税。

### 2.2 第 0 层：根 `AGENTS.md` 瘦身原则

现有根 [AGENTS.md](../../../AGENTS.md)（37 行）中多条长段落已与 `docs/handbook/` 重复。重塑后根 `AGENTS.md` 只保留**漏了就会越权或破环的 7 条硬红线** + **5 动词与目录导航表**：
1. 目录层级继承与 `CodeGraph` 优先探索（`codegraph_explore`）+ 外部资料先查 `Reference/`；
2. 除 `DIRECT_FIX` 外，所有写入先绑定工作项与对应授权，主仓常驻 `milestone/<id>` 禁用原地切切片分支，Track B 走 `pnpm delivery`；
3. **先判目录，再判授权（ADR 0012）**：`apps/desktop` 永久禁写自动化断言套件（固定 4A）；核心包与治理脚本默认只跑已有测试，4B 写测须任务合同或本轮明示授权；
4. **UI 人工签字闸门**：新页面、新面板、复杂弹窗与布局重构必经 `workloom-ui-design` 签字后才进前端接线；
5. 写入前轨道不明跑 `pnpm flow`；日常内环 `pnpm run check:fast`，跨包/PR/收口 `pnpm run check && pnpm test`；长文件遵循 `pnpm guidance retrieve safe-file-write`；
6. 禁止 `--no-verify`、禁止泄露/提交凭据与私有数据、保全他人未提交改动；
7. 建单、写入、写测、commit、push、PR、merge、发布、关单与清理分别核对授权，提交不代表验收完成。

同时将 `AGENTS.md:24` 原指向 `workloom-guide/SKILL.md` 的入口替换为 **5 动词速选表（`plan` / `build` / `verify` / `evolve` / `debug`）**，并保留“纯问答、直修或用户点名工具时直接跳过流程仪式；遇到‘等等/没听懂/重讲一下/`wait-what`’立即暂停补齐上下文再恢复”两条全局微约束。

### 2.3 第 0 层：5 个单一职责顶层动词规范

#### 两对易混动词的真实动作边界（防语义打架）

| 易混动词对 | 核心问题与触发前提 | 真实动作边界（允许写什么 / 必须停在哪） | 典型边界切换 |
| --- | --- | --- | --- |
| **`build` vs `debug`** | `build`：改动目标与根因已明确，且**已获修改代码授权**；<br>`debug`：故障根因未明，或仅获只读定位授权。 | `build` 执行授权范围内的代码改动、同波次删旧路并跑通 L1/L2 底座；<br>`debug` 只做复现、沿调用链查证根因 `file:line` 与波及面并产出最小反例（**绝不在只读委托下顺手改代码**）。 | 同一故障：只读排查停在 `debug` 根因结论且生产 `git status` 为空；已获修复授权则由 `debug` 带最小反例交回 `build` 改码。 |
| **`verify` vs `evolve`** | `verify`：判断**当前候选实现**是否满足规格与契约；<br>`evolve`：处理**已证实且值得治理的反复失误、退回或规则漂移**。 | `verify` 只读审查、运行底座与观测读回、声明未覆盖盲区并给出签字/4B 建议（不改生产代码、不改测试、不改治理规则）；<br>`evolve` 诊断分歧类型并在另获治理写入授权后沉淀机械门禁/`guidance`/规则并同步删旧文字（不顺手做新业务功能，也不要求每次验证都新增文档）。 | 单次验证发现实现缺陷直接打回 `build`；仅当评审退回、同类故障复发或里程碑收口需治本时才转入 `evolve`。 |

#### 通用停等 / 交接 4 行状态块规范

仅在**命中授权闸门停等、阻塞交接或跨会话移交**时输出以下 4 行状态块；**普通问答、`DIRECT_FIX` 直修与已获完整授权的连续推进严禁刷屏输出**：

```text
stage: <plan | build | verify | evolve | debug>
done: <本轮已实证完成的动作与产物坐标>
gate: <当前停等闸门或缺失授权；无阻塞时写 none>
next: <建议下一步动作与需要人类确认的决定>
```

#### 动词 1：`plan`（`.agents/skills/plan/SKILL.md`）

- **精确 `description` 规范**：
  > 需求探索、里程碑校准、架构边界设计与收敛可执行实施计划/工作项。何时选：方向未定需头脑风暴取舍、需求澄清与领域建模、按 Feature 拆可独立验收切片、或获授权编写正式 `PLAN.md` 与工作项；何时不选：已有明确计划准备写代码（用 `build`）、排查故障根因（用 `debug`）、验证已有实现（用 `verify`）、纯概念问答或主仓 `DIRECT_FIX` 小修。产出：对话决策草案、按需 BDD 补盲行为列表、或获授权落盘的 `docs/work/<slug>.md` 与 `docs/plans/.../PLAN.md`。
- **内部双模式自动区分**：
  1. **探索 / 头脑风暴模式（方向未定）**：融合原 `qiushi::contradiction-analysis` / `overall-planning` / `investigation-first` 与 `mattpocock::grill-with-docs` / `grilling` / `domain-modeling` / `prototype` 精粹——先用 `CodeGraph` 与一手源码摸清「事实 / 推断 / 未知」，分轮收敛关键设计树（每题附推荐答案，决策留给人），必要时按 [ADR 0021](../../decisions/0021-arch-driven-local-pm.md) 校准下期里程碑目标与不做项（原 `workloom-pm` 校准段）。**默认停留在对话，不强迫建单、不提前落盘**；若跨多会话且未决项互相牵制，按需查阅 `.agents/references/upstream/mattpocock/wayfinder.md`。
  2. **收敛契约模式（方向已定，准备开工）**：复用对应里程碑 Feature 的 `accept` 验收口径，仅针对边界/异常/跨层盲区补充可执行 BDD 行为（**严禁搞固定条数配额或注水场景**）；按[开发前四项检查](../../handbook/workflows/issue-driven-development.md#开发前四项检查)定清归属、实现选择、状态跃迁与旧路退役；融合原 `pstack::architect` / `mattpocock::codebase-design` 定类型签名与深模块接缝。
- **Track B 正式落盘与四项独立授权边界**：仅当用户要求落盘 Track B 正式计划或工作项时，必须严格拆分以下**四项独立授权边界**，绝不把后续动作串成自动执行链：
  1. **只读查重 + 本地建单/落盘（须建单与本地写入授权）**：先只读查重（`pnpm pm:status` / `docs/work/`），提出范围并核对授权后，才执行本地 `pnpm pm:new`、写入 `docs/work/<slug>.md` 与按需 `PLAN.md`；
  2. **GitHub 远程同步（独立核对远程建单/同步授权）**：仅在明确授权远程操作后运行 `pnpm pm:gh sync`，未获远程授权绝不擅自建远程 Issue；
  3. **复用已有或新建 worktree（独立核对分支/worktree 授权）**：仅在明确授权开辟工作区后运行 `pnpm delivery start`，未获授权绝不私自切分支或建 worktree；
  4. **代码实施（独立实施授权）**：`plan` 阶段永不改生产源码或测试文件，实施须另获授权交回 `build`。
  涉及旧路径退役或持久化清理先读 `pnpm guidance retrieve retirement-and-fallback-boundaries,data-destruction-guard`。
- **允许动作**：只读源码/架构/ADR 查证、对话追问与方案对比、按需叠加 `visual-answer` 出依赖/架构图、在分别核对对应授权后落盘本地工作项/计划/ADR。
- **硬禁区**：**绝不修改任何生产源码或测试文件**；未获各自对应授权禁止写 `docs/work/`、禁止运行 `pnpm pm:gh sync` 建远程单、禁止运行 `pnpm delivery start` 开分支/worktree；禁止把猜测写成依赖边或替人类拍板产品取舍。

#### 动词 2：`build`（`.agents/skills/build/SKILL.md`）

- **精确 `description` 规范**：
  > 在授权范围内编写或重构代码并跑通静态与已有测试底座。何时选：已有明确规格或计划需落地实现、执行直修或重构、接线已签字 UI、或按授权执行提交与 PR 交付；何时不选：方向未定需先做方案设计（用 `plan`）、仅排查不明根因（用 `debug`）、仅做独立验收/审查/实机验证（用 `verify`）。产出：符合分层契约的代码改动、同波次删除的旧路径、以及 L1/L2 护栏实跑结果。
- **核心执行序列**：
  1. **先判轨与目录**：先运行 `pnpm flow`，按 `DIRECT_FIX`（主仓单应用快轨）或 `PR_REQUIRED`（绑定工作项 + 独立 worktree）进入；再判目录加载对应第 1 层域包（前端加载 `workloom-frontend`，Host/共享包加载 `workloom-host`；高风险重构前置跑 `pnpm metrics:crap` / `pnpm metrics:dry` 并按小步可回退检查点推进）。
  2. **UI 签字硬闸门**：凡命中**新页面、新面板、复杂弹窗或布局重构**，**强制先路由 `workloom-ui-design`**，生成同构 TSX + 页面 Story 并**停在人工签字闸门**；未取得人工签字绝不进入真实路由 / Host API 接线。仅改既有文案、间距且不改变结构、交互与状态矩阵的小微调可直通 `workloom-frontend`。
  3. **同波次删旧路与最小改动**：按 `retirement-and-fallback-boundaries` 同波次删除被替代的内部旧路径，不留双轨胶水；跨包/跨端字段变更同步检查所有消费者（融合原 `pstack::blast-radius` 消费者自查）。
  4. **L1 / L2 底座护栏与报错推卡**：日常内环跑 `pnpm run check:fast`，跨包入口变更/PR 合入前跑 `pnpm run check && pnpm test`；利用 `scripts/conventions/shared.mts:18-20` 与 `scripts/check-fast.mts:67-69` 失败 `stderr` 自动携带的 `pnpm guidance retrieve <id>` 拉卡修正，禁止 `--no-verify`。
  5. **分步授权交付**：获各自对应授权后，按 Conventional Commit 整理提交、执行 `pnpm delivery push` / `pr create`（待人工验收 PR 写 `Refs #N`）。
- **允许动作**：在已授权工作区与范围内修改目标代码/文档、运行已有检查与构建、按需调用 `workloom-ui-design` / `workloom-frontend` / `workloom-host` 与 `guidance` 卡。
- **硬禁区**：**不擅自新增、修改或删除任何测试文件**（`apps/desktop` 永久禁入；核心包 4B 写测须另获明确授权并交 `workloom-test`）；旧测试因合法契约变更失败时保持测试原样并报告位置；**不代用户执行未授权的 commit / push / merge / 关单**。

#### 动词 3：`verify`（`.agents/skills/verify/SKILL.md`）

- **精确 `description` 规范**：
  > AI 时代三层验证塔总控：运行底座门禁、执行真机/离屏副作用读回验证、开展独立代码与目标审查，并按 4B 风险雷达决定是否提示人工特批补测。何时选：代码完成后验收、审阅 diff/PR/既有模块、核对工作项验收进度、或执行 4A 实页取证；何时不选：需求规划（用 `plan`）、编码实现（用 `build`）、深挖未知根因（用 `debug`）。产出：分层的直接运行证据、独立审查结论（区分已实证与待证调用链）、明示未覆盖盲区及人工签字/4B 特批建议。
- **三层验证塔（默认先用 4A，遇到指定风险再按需申请 4B）**：
  1. **底座 · 机械护栏与已有套件**：
     - 核对 V0 静态护栏（`pnpm run check:fast` 或 `pnpm run check`：conventions C1–C25、tokens、oxlint、typecheck、knip、storybook:build）+ 已有确定性 Vitest 套件（`pnpm test`）+ SQLite 隔离空库迁移校验（触及 schema/migration 时）。
     - **硬熔断**：底座任一必检项失败时，**立即打回 `build`**，不在坏底座上空耗中层与顶层验证。
  2. **中层 · 可复现运行观测与真实副作用读回**：
     - 读取 `.agents/skills/verify/RUNBOOK.md`（按 **Launch → Doctor → Lever → Cleanup** 四段操作隔离实例；**Cleanup 绝不删除已生成的截图、ARIA 树、日志或验收证据**）与 `.agents/skills/verify/features/<feature>.md` Feature Map。
     - **观测控制优先级**：**优先使用确定性控制 CLI 与只读读回**（`pnpm ui:inspect --story <id> --snap --tree [--script]`、oRPC/HTTP 状态回读、SQLite 只读查询、SSE 帧序列验证）；仅当 CLI 无法覆盖真实桌面交互手势/窗口焦点/端到端渲染时，才升级为 **Computer Use / 浏览器操控真机**。
     - **强制真实副作用读回与诚实盲区声明**：禁止把“按钮点击成功 / HTTP 200 / 进程存活”当作业务完成，必须读回最终持久化状态或可见 DOM/ARIA 锚点；对本次未运行的环境、未触达的分支与跳过项，**必须显式列出「未覆盖盲区」**。
     - **消除旧主题名漂移**：彻底废弃旧 `testing-and-verify.md:20,44`（以及 `workloom-ui-design/SKILL.md:12`、`workloom-frontend/SKILL.md:32`、`desktop-design-tokens-and-stories.md:19`）中硬编码的 `Orca Dark / T3 Light`，统一改为**引用 [ui-design/DESIGN.md](../../../ui-design/DESIGN.md) 双主题单源**（现行 `Loom Obsidian` 与 `Loom Vellum`），未来主题演进不再多处漂移。
  3. **顶层 · 独立审查、4B 风险雷达与人工签字**：
     - **独立审查**（整合原 `workloom-review`、`mattpocock::code-review`、`review-goal-progress` 与 `pstack::blast-radius`）：支持 PR/WIP diff 双轴审查（Standards + Spec）与指定既有模块无 diff 审查。输出按根因去重，**强制严格区分「已实证（附命令/运行读回或直接源码实据）」与「待证调用链（静态推断但未经运行态覆盖）」**，严禁把静态阅读包装为运行通过。
     - **4B 风险雷达判据**（只提示不越权）：仅当目标位于**正向白名单目录（`packages/contracts`、`packages/provider-core`、`apps/server` 或 `scripts/` 的确定性边界）**，且命中“**编不出（TS/静态检查抓不住）、点不出（4A/ui:inspect 难稳定触发交错或异常字节）、炸了丢数据 / 串流 / 跨驱动崩**”三联判据（对应 ADR 0012 四类核心边界：线协议、Provider stdio、SQLite 迁移约束、并发租约/核心治理决策）时，向人类提出具体的 **4B 特批建议**（列出目标测试文件与待证不变量）；未获明确特批前绝不新增、修改、移动或删除任何测试文件。
     - **人工实页签字**：面向人类呈现候选版本、四类证据（源码检查 / 运行验证 / 浏览器与离屏验证 / 人工验收）与未覆盖盲区；工作项未获签字前保持 `verifying`（PR 写 `Refs #N`）。
- **允许动作**：只读代码审查、运行已有检查与观测命令、隔离环境读回状态、按授权记录证据到工作项 `## 验收证据`。
- **硬禁区**：**严禁擅自新增/修改/删除任何测试文件或生产代码**；严禁替人类签字或用构建绿灯冒充实页验收；严禁在 Cleanup 中误删验收证据或越权清理共享数据。

#### 动词 4：`evolve`（`.agents/skills/evolve/SKILL.md`）

- **精确 `description` 规范**：
  > 闭环复盘与系统自进化：把评审退回、同类复发故障与里程碑复盘沉淀为更可靠的机械门禁、guidance 卡或文档规则，并同步删减失效文字。何时选：PR/验收被打回、同类缺陷第二次复发、或里程碑收口复盘与技能/文档漂移治理；何时不选：常规新功能开发（用 `plan`/`build`）、当场定位生产故障（用 `debug`）。产出：分歧诊断结论、按四级阶梯落位的治理提案或授权变更、以及新硬门禁的三段反例验证记录。
- **三个明确触发节点**：
  1. **退回评审**：PR 审阅打回、UI 签字退回或 4A 实页验收失败退回 `open`；
  2. **同类问题复发**：相同根因的缺陷、漏查或越权倾向第二次出现；
  3. **里程碑复盘**：里程碑收口核对架构漂移、验收关单（原 `workloom-pm` 收口段）与技能/规则体检。
- **核心进化机制**：
  1. **EvalOpt 三类分歧诊断**：先对照原始 diff、报错输出与验收差距，判定分歧属于哪一类——**观测漂移**（缺可观察指标/读回，补 `RUNBOOK`/`ui:inspect`/日志）、**语义漂移**（提示词/契约定义歧义，修 `SKILL.md`/`guidance`/术语表）、还是**权威源漂移**（文档与源码/ADR 脱节，修单源正文并补反链）。
  2. **`pstack/correct` 四级优先沉淀阶梯（自下而上，先加硬再删软）**：
     - 第 1 级（最优）：沉入**底座机械门禁**（类型收窄、C1–C25 约定规则、oxlint、Vitest 既有边界）——只要机器能拦，**必须同步删除被该门禁替代的旧文字规则**，防止规则堆叠膨胀；
     - 第 2 级：沉入**中层观测或 `guidance` 卡**（`verify/RUNBOOK.md`、`verify/features/`、`.agents/skills/workloom/guidance/`，并在报错 `stderr` 自动关联卡 ID）；
     - 第 3 级：修订 **Skill 正文 / `docs/handbook/` / `docs/lessons/` / ADR**（遵循单源与双向反链）；
     - 第 4 级（兜底）：仅在无法结构化时留作工作项或交接说明。
  3. **新硬门禁「三段反例试金石」与果断回滚**：
     - 任何新增自动检查/硬门禁生效前必须实测通过三组用例：**① 旧错必败**（复现原问题时稳定拦截）；**② 修复必过**（正确修复后稳定放行）；**③ 合理替代也过**（等价合法写法不被误杀）。
     - 若新门禁或新规则在后续实测中无效、滞后或产生高频误报，**必须果断回滚并在 `docs/lessons/` 或工作项留痕**，禁止打补丁叠罗汉。
  4. **Skill 资产与索引维护**：调整技能时同步遵循 `.agents/skills/AGENTS.md` 四问、运行 `pnpm skills:check` 与 `node scripts/workloom-guidance.mts validate`，按需查阅 `.agents/references/skill-maintenance/`。
- **允许动作**：只读复盘诊断、提出沉淀方案与三段反例设计；在**另获治理范围写入授权**后修改门禁、`guidance` 卡、Skill 或文档，并按授权完成里程碑收口与 `pnpm pm:gh sync`。
- **闭环验收口径**：以“**一个真实漏检或误路由 → 一次获授权修正 → 同例复核通过**”定义有效进化闭环，**不要求每次验证或复盘都新增文档**。
- **硬禁区**：**绝不在 `evolve` 中顺手混做新业务功能**；**复盘本身不自动取得治理文件或测试文件的写入权**；严禁只加文字不删已被替代的冗余规则。

#### 动词 5：`debug`（`.agents/skills/debug/SKILL.md`）

- **精确 `description` 规范**：
  > 只读根因定位与最小复现反例构造。何时选：一眼看不出根因的 Bug、偶现并发/状态异常、回归定位、性能回退或跨层故障归因；何时不选：根因已明准备直接编码修复（用 `build`）、做整模块例行审查（用 `verify`）、讨论新需求方案（用 `plan`）。产出：可复现的最小反例、沿调用链确认的根因 `file:line` 与波及面、以及修复层建议。
- **核心诊断纪律**（融合原 `mattpocock::diagnosing-bugs`、`pstack::how`、`qiushi::investigation-first` / `contradiction-analysis`）：
  1. **先见可观察复现，再提假设**：优先复用已有命令、日志、`ui:inspect` 或协议回放拿到真实失败证据；先用 `CodeGraph` 沿 `transport → runtime → providers → persistence → contracts` 追到负责该行为的层，绝不在调用方猜兜底。
  2. **最小反例 + 三栏账本**：明确区分「已证实事实 / 待验假设 / 未知边界」，每次验证只改变一个变量，形成最小可复现反例。
  3. **连败 2 次强制停手换前提**：**同一假设在没有新增一手证据的情况下连续失败 2 次，必须立即停手**，禁止继续“试一下改这行”；退回重审前提——检查该职责是否放错了层、或用矛盾分析重新拆解主导因素，必要时向人类同步停等状态块。
  4. **严格边界交接**：
     - 若本轮属于**只读委托排障**：输出最小复现、根因 `file:line`、波及面与建议修法即停止，**绝不顺手改生产代码**；
     - 若原任务**已包含修复授权**：带着已证实的根因与最小复现反例**交回 `build` 执行修复**（修复后走 `verify`）；若同类问题属复发，修复完建议转 `evolve` 沉淀防线。
- **允许动作**：只读源码/日志/配置/数据库状态检查、运行只读诊断与复现命令、使用临时只读探测确认假设。
- **硬禁区**：只读委托严禁改生产文件；严禁未经授权新增/修改测试文件；严禁无新证据连败超过 2 次仍盲目试错；严禁在调用方加掩盖症状的 fallback 兜底。

### 2.4 第 0 层：独立正交工具 Skill（4 个，归属 `.agents/skills/tools/`）

经全量 64 个 Skill 实码核查，以下 **4 个工具型 Skill** 语义与 5 个研发动词完全正交、跨阶段高频独立触发且不宜强行塞入某一动词，保留于顶层发现面的 `.agents/skills/tools/`：

| Skill | 新路径 | 保留理由与正交边界 |
| --- | --- | --- |
| `visual-answer` | `.agents/skills/tools/visual-answer/SKILL.md` | 架构/状态机/依赖/对比可视化图解（HTML/Mermaid/Excalidraw），适用于纯问答、`plan`、`verify` 与复盘任意阶段。 |
| `humanizer-zh` | `.agents/skills/tools/humanizer-zh/SKILL.md` | 独立中文文本去 AI 腔工具，面向文档、PR 描述、公告等纯语言质量场景，不属工程流程阶段。 |
| `unslop` | `.agents/skills/tools/unslop/SKILL.md` | 独立视觉质感去 AI 味重塑（外部 `sources.json` `locked` CC-BY-4.0 资产），可独立应用户要求调用或配合 UI 打磨。 |
| `development-handoff` | `.agents/skills/tools/development-handoff/SKILL.md` | 生成跨会话/跨 Agent/跨机器执行交接提示词，本身不派发也不改代码，可从任意动词的停等点按需触发。 |

> 说明：原 `safe-file-write` 属写入基础设施纪律，下沉为 `guidance` 卡并在根 `AGENTS.md` 挂简短指针，不再占顶层 Skill 席位；原 `pi-agent-cli` 退出自动发现但原位保留完整可执行包与调用契约（见 §3.4）；原 `gh`、`skill-creator`、`external-skill-updater` 属低频专项操作手册，迁入 `.agents/references/` 按需查阅。

### 2.5 第 1 层：Workloom 专务闸门与域实现 Skill（原 9 个压为 4 个）

保留 `.agents/skills/workloom/` 下 **4 个不可替代的专务闸门与域实现 Skill**，其余 5 个按职责精准拆解下沉：

| 原 Skill（9 个） | 处置方式 | 重塑后精确职责与关键升级 |
| --- | --- | --- |
| `workloom-ui-design` | **保留 · 不可跳过闸门** | 承接新页面、新面板、复杂弹窗与布局重构：读 [DESIGN.md](../../../ui-design/DESIGN.md)（**删除 `SKILL.md:12` 硬编码 `Orca Dark / T3 Light`，改为引用 `DESIGN.md` 单源**），用真实原语与契约 fixture 产同构 TSX + 页面 Story，停在人工签字闸门。 |
| `workloom-test` | **保留 · 4B 外科手术刀（重大升级）** | **永久禁入 `apps/desktop`（ADR 0012）**；仅在核心包或治理脚本获明确写测授权后启用。<br>1. **吸收 `mattpocock::tdd` 精粹**：接缝优先、测试公开可观察行为而非私有实现（反耦合）、禁止测 Mock 自身或恒真断言（反自证）；<br>2. **只写 3 种高杠杆防线**：① 跨驱动契约测试（`@workloom/contracts` / `provider-core` 多驱动兼容）；② 独立 `fast-check` 属性/状态机模型测试；③ SQLite 生产迁移约束与 Provider 子进程真实 stdio 边界测试；<br>3. **自带减法纪律**：每次 4B 变更同时排查并提议清理已沦为假信号、绑死内部实现的脆弱旧测（须遵守测试边界，报告并经授权清理）。 |
| `workloom-frontend` | **保留 · 前端域实现** | 签字后复用同一 TSX 接真实路由、Query/Store 与 Host API；遵守 C11 分层与双语词典单源；**修复 `SKILL.md:32` 与 `references/frontend-ui.md:52` 的 `Orca Dark / T3 Light` 漂移为引用 `DESIGN.md` 单源**；原指向 `workloom-toolchain` 改为 `pnpm guidance retrieve`。 |
| `workloom-host` | **保留 · Host 域实现** | Host 服务、oRPC/SSE 协议、SQLite/Drizzle 迁移、Effect v4 资源作用域、Provider 协议与 Yjs 协作实现与排障；更新原指向 `workloom-toolchain` / `worktree-management` 的链接。 |
| `workloom-pm` | **拆入 `plan` / `evolve`** | 里程碑校准、Feature 拆票与 `pnpm pm:new` 并入 `plan`；验收核对、架构漂移检查与 `pnpm pm:gh sync` 关单收口并入 `evolve`（`verify` 仍只读核验进度）。 |
| `workloom-review` | **并入 `verify`** | 指定既有模块/领域的无 diff 只读深度审查完整并入 `verify` 顶层独立审查段（按 Shared/Host/Desktop 沿真实消费者追查，区分已实证与待证调用链）。 |
| `workloom-build` | **下沉 `guidance`** | 下沉为 `.agents/skills/workloom/guidance/engineering/workloom-build-and-packaging.md`，构建报错时由 `check:fast` / `guidance scan` 自动推卡。 |
| `workloom-toolchain` | **下沉 `guidance` + `references`** | 核心规则下沉为 `.agents/skills/workloom/guidance/engineering/workloom-toolchain-and-ts.md`（与现有 `monorepo-package-exports`、`workspace-catalog-deps`、`typescript-erasable-esm` 协同）；原有 7 篇 `references/*.md` 专题迁至 `.agents/references/workloom-toolchain/`。 |
| `workloom-deploy` | **迁入 `docs/handbook/`** | 迁入 `docs/handbook/workflows/deployment-and-recovery.md` 作为低频运维与恢复标准手册。 |

### 2.6 第 2 层：按需知识库与高级工具箱（零顶层发现面噪音）

第 2 层所有文档均**不含 `SKILL.md` 文件名**或位于宿主不扫描目录，仅由第 0/1 层按需读取或由 CLI 报错触发：

1. **`verify` 中层观测资产（位于 `.agents/skills/verify/`）**：
   - `verify/RUNBOOK.md`：统一定义四段式可复现操作手册：
     - **Launch**：在独立数据目录/端口启动被测实例或离线 Storybook（严禁子工作区私占主仓默认 `pnpm dev` 端口）；
     - **Doctor**：核验构建指纹 `x-workloom-build` / `x-workloom-instance`（对齐 `scripts/ui-inspect-live.mts:35`）、DB 迁移版本与健康端点；
     - **Lever**：优先给出确定性 CLI 观测手柄（`pnpm ui:inspect --story <id> --snap --tree [--script]`、HTTP 查询回读、SQLite 只读检查），再定义升级真机 Computer Use 的触发条件与读回锚点；
     - **Cleanup**：安全停止临时进程与回收临时句柄，**硬约束：Cleanup 绝不删除本轮产出的截图、ARIA 树、日志或验收证据文件**。
   - `verify/features/` Feature Map：按产品 Feature 维护轻量索引（如 `thread-workbench.md`、`workspace-worktree.md`、`settings.md`、`workbench-tools.md`、`provider-runtime.md`），遵循**反维护泥潭单源原则**：**每页只记录该功能独有的状态、动作与读回位置（Story ID、路由、HTTP/SQLite 读回点、已知高风险边界），所有通用启动/健康检查/观测/清理命令只在 `verify/RUNBOOK.md` 保留一份**，主题统一引用 [DESIGN.md](../../../ui-design/DESIGN.md) 单源。
2. **形式化验证工具箱（位于 `.agents/skills/verify/formal/`，不新建顶层动词，按具体协议风险按需启用）**：
   - **第 1 档 · 轻形式化验证（`verify/formal/lightweight-property-models.md`）**：纯 TypeScript + `fast-check` 独立状态机参考模型 / 有界穷举遍历（与生产实现分离，防自证），适用于协议编解码、幂等回执、队列流控、治理纯函数（延续 `scripts/__tests__/policy-properties.test.mts` 与 `apps/server` `*.properties.test.ts` 模式）。仅在获 4B 写测授权后落盘测试。
   - **第 2 档 · 设计级模型检查（`verify/formal/tla-and-statecharts.md`）**：TLA+ 模型检查 + `pstack/statechart` 生成人话 Mermaid 状态图与最短反例路径。
     - **严格限定适用范围（全仓仅 3–4 个核心协议，按需启用）**：① `thread_inputs` 输入信箱 / 单车道 `runs` 取消与续跑（ADR 0018）；② Host 启动屏障进程清场与重启续跑熔断（ADR 0013 / 0017）；③ 多 Agent 协作微内核共享写租约、条件更新级联取消与 `SIGCHLD`（[ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)）；④ 后续多驱动（Codex/Pi/ACP）并发会话与权限裁决交集。
     - **四条硬纪律**：① **先见失败**（先故意注入违规或缩短不变量，亲眼验证模型检查器能抓出最短反例，防止空洞永真规约）；② **绑定源码锚点与 `sync_commit`**（每份模型头声明对应源码路径、函数锚点与最近同步 commit SHA，源码漂移时可核查过期）；③ **绝不进入热环**（不接入 `check:fast` / `pnpm test` / 默认 PR CI，仅在协议设计或重大状态机变更时按需运行）；④ **诚实证明标尺**：**未实际运行过 TLC / 反例验证的模型文档一律标注 `设计参考（未运行模型检查）`，不得记为已证明**。
3. **离线知识与经验库**：
   - `.agents/references/`：承载已下沉的外部方法参考（`upstream/{antfu,ecc,mattpocock,pstack,qiushi}/`、`workloom-toolchain/`、`delivery/`、`frontend/`、`research/`、`skill-maintenance/`）及既有 `standards/`、`playwright-skill/`、`modern-web-guidance/`，统一维护 `README.md` 与 `upstream/SOURCES.md`（保留原仓库 URL、commit SHA 与开源许可，不参与宿主 Skill 扫描）。
   - `pnpm guidance retrieve / search`：保留于 `.agents/skills/workloom/guidance/<domain>/<id>.md`（既有 20 张卡 + 本次新增 4 张卡，共 24 张卡，继续由 `scripts/workloom-guidance.mts` 校验与检索）。
   - [docs/lessons/](../../lessons/README.md) 与 `docs/handbook/workflows/`：沉淀工程复盘与低频部署手册。

### 2.7 第 3 层：机械确定性底座

保持并强化既有零猜测 CLI 底座，凡能由第 3 层判定的约束一律不在第 0/1 层重复写长文：
- `pnpm flow`：轨道判别（`DIRECT_FIX` vs `PR_REQUIRED`）、受影响包与验证命令推导；
- `pnpm pm:status` / `pnpm pm:new` / `pnpm pm:gh`：Arch-PM 本地工作项状态、里程碑进度与单向 GitHub 同步；
- `pnpm delivery start|push|pr|sync`：Track B 分支、worktree 与 PR 生命周期管理；
- `pnpm run check:fast` / `pnpm run check` / `pnpm test`：L1/L2 治理、约定、Token、Lint、Typecheck、Knip、Storybook 与核心套件；失败 `stderr` 自动附带 `pnpm guidance retrieve <id>`；
- `pnpm ui:inspect`：无断言离屏观测（双主题、视口、ARIA 树、交互脚本与只读状态读回）；
- `pnpm skills:check`：校验 13 个活动 `SKILL.md` 目录拓扑、生成 `CATALOG.md`、校验新 5 动词路由可达性与全量 Markdown 链接。

## 3. 全量 64 个现有 `SKILL.md` 逐项去向映射表

### 3.1 数量对账总览（64 → 13，净减 51 个顶层发现项）

| 去向分类 | 原有数量 | 处置方式说明 | 计入新顶层 `SKILL.md` |
| --- | ---: | --- | ---: |
| 新建顶层单一职责动词 | —（替代 `#1` 等流程入口） | 新建 `plan` / `build` / `verify` / `evolve` / `debug` | **+5** |
| 保留 Workloom 专务闸门与域实现 | **4** | `workloom-ui-design` / `workloom-frontend` / `workloom-host` / `workloom-test` | **4** |
| 保留独立正交工具 | **4** | 迁至 `.agents/skills/tools/`（`visual-answer` / `humanizer-zh` / `unslop` / `development-handoff`） | **4** |
| 内化合并进 5 动词 / `workloom-test` / 手册 | **28** | 精粹吸收进目标动词或专务包；上游原件保留于 `.agents/references/upstream/`，删除原 `SKILL.md` | 0 |
| 下沉 `guidance` 卡 | **5** | 4 项新增 `guidance` 卡（共 20→24 张），`tailwindcss` 并入现有卡 + 离线参考 | 0 |
| 迁入 `docs/handbook/` | **1** | `workloom-deploy` 迁为低频部署与恢复手册 | 0 |
| 迁入 `.agents/references/` | **12** | 移出顶层发现面，按需读取（含 `modern-web-guidance`、`playwright-skill` 等，完整连带脚本/资产处置见 §3.4） | 0 |
| 退出自动发现（保留可执行包） | **1** | `pi-agent-cli` 仅撤 `SKILL.md` 退出宿主发现，原位保留全部运行器、角色、SDK 与测试资产（见 §3.4） | 0 |
| 退役清理 | **9** | 原 `reference-stub`、非本仓技术栈及退役命令模式移出 `.agents/skills/`，在 `SourceProject/skills/README.md` 留痕 | 0 |
| **合计** | **64** | **100% 全覆盖，零遗漏、零重叠** | **13** |

### 3.2 全量逐项映射明细（1–30：`root-router`、`workloom`、`delivery-operations`、`thinking-and-planning`）

> 核对基线：[CATALOG.md](../../../.agents/skills/CATALOG.md) 与 [sources.json](../../../.agents/skills/sources.json)（共 64 条技能数据行，按原分组逐一编号）。

| # | 原 Skill 名称与路径（`.agents/skills/` 下） | 去向分类 | 新路径 / 吸收目标 | `sources.json` 处理 | 历史引用清理点 |
| ---: | --- | --- | --- | --- | --- |
| 1 | `workloom-guide`<br>`workloom-guide/SKILL.md` | 内化合并 | 拆入 `plan`/`build`/`verify`/`evolve`/`debug` + 根 `AGENTS.md`；`routing-graph.json` 迁 `.agents/servers/decision-router/routing-graph.json`；删 `flows/*.md` | 无（自维护） | `AGENTS.md:24`、`sync-skills.mts:15,46,78`、`workloom-router.mts:290`、`engineering-and-writing.md:49`、`workloom-ui-design/SKILL.md:8`、`tiptap-composer.stories.tsx:21` |
| 2 | `workloom-ui-design`<br>`workloom/workloom-ui-design/SKILL.md` | 保留专务闸门 | `.agents/skills/workloom/workloom-ui-design/SKILL.md`（原位保留） | 无（自维护） | 修复 `L8` 断链（改指 `plan`）与 `L12` 主题漂移（`Orca Dark / T3 Light` → `DESIGN.md` 单源） |
| 3 | `workloom-frontend`<br>`workloom/workloom-frontend/SKILL.md` | 保留域实现 | `.agents/skills/workloom/workloom-frontend/SKILL.md`（原位保留） | 无（自维护） | 修复 `L20`（改指 `guidance` / `.agents/references/workloom-toolchain/`）、`L32` 及 `references/frontend-ui.md:52` 主题漂移 |
| 4 | `workloom-host`<br>`workloom/workloom-host/SKILL.md` | 保留域实现 | `.agents/skills/workloom/workloom-host/SKILL.md`（原位保留） | 无（自维护） | 修复 `L16`（改指 `guidance`）、`L21`（改指 `issue-driven-development.md#选择-worktree`）、`L27`（删 `delivery-operations/README.md` 链接） |
| 5 | `workloom-test`<br>`workloom/workloom-test/SKILL.md` | 保留专务闸门 | `.agents/skills/workloom/workloom-test/SKILL.md`（升级 4B 外科手术刀） | 无（自维护） | 吸收 `mattpocock::tdd` 纪律与减法清理；修复 `L12,14` 指向 `workloom-toolchain/references/` 改为 `.agents/references/workloom-toolchain/` |
| 6 | `workloom-pm`<br>`workloom/workloom-pm/SKILL.md` | 内化合并 | 拆入 `plan`（里程碑校准与拆票）与 `evolve`（验收核对、漂移与 `pm:gh sync`） | 无（自维护） | `workloom/README.md:5`、`SKILLS_INDEX.md:30`、`routing-graph.json:25` |
| 7 | `workloom-review`<br>`workloom/workloom-review/SKILL.md` | 内化合并 | 并入 `verify` 顶层独立审查段（支持无 diff 指定模块审查） | 无（自维护） | `workloom/README.md:10`、`SKILLS_INDEX.md:14`、`routing-graph.json:54` |
| 8 | `workloom-build`<br>`workloom/workloom-build/SKILL.md` | 下沉 `guidance` | `.agents/skills/workloom/guidance/engineering/workloom-build-and-packaging.md` | 无（自维护） | `workloom/README.md:12`、`routing-graph.json:67`、`bench-cases.json:167` |
| 9 | `workloom-toolchain`<br>`workloom/workloom-toolchain/SKILL.md` | 下沉 `guidance` | `.agents/skills/workloom/guidance/engineering/workloom-toolchain-and-ts.md`；原 7 篇 `references/*.md` 迁 `.agents/references/workloom-toolchain/` | 无（自维护） | `workloom/README.md:6`、`workloom-router.mts:353`、`bench-cases.json:151`、`workloom-frontend/SKILL.md:20`、`workloom-host/SKILL.md:16`、`workloom-test/SKILL.md:12,14` |
| 10 | `workloom-deploy`<br>`workloom/workloom-deploy/SKILL.md` | 迁入 `docs/handbook/` | `docs/handbook/workflows/deployment-and-recovery.md` | 无（自维护） | `workloom/README.md:13`、`docs/handbook/README.md` 补索引 |
| 11 | `development-handoff`<br>`delivery-operations/development-handoff/SKILL.md` | 保留独立工具 | `.agents/skills/tools/development-handoff/SKILL.md` | 无（自维护） | 更新 `routing-graph.json:89`（或新路由表）、`SKILLS_INDEX.md` |
| 12 | `github-issue-first-delivery`<br>`delivery-operations/github-issue-first-delivery/SKILL.md` | 内化合并 | 吸收进 `plan`/`build` 与 `docs/handbook/workflows/issue-driven-development.md` | 无（自维护） | `AGENTS.md:25`（移除 `delivery-operations/README.md`）、`routing-graph.json:29`、`bench-cases.json:126,144` |
| 13 | `worktree-management`<br>`delivery-operations/worktree-management/SKILL.md` | 内化合并 | 吸收进 `plan`/`build` 与 `issue-driven-development.md#选择-worktree`（`pnpm delivery start` 机械化） | 无（自维护） | `workloom-host/SKILL.md:21`、`.agents/references/standards/README.md:12`、`SKILLS_INDEX.md:10` |
| 14 | `git-commit-pr-writer`<br>`delivery-operations/git-commit-pr-writer/SKILL.md` | 内化合并 | 吸收进 `build` 交付收口段与 `issue-driven-development.md#提交与回写` | 无（自维护） | `SKILLS_INDEX.md:10`、`delivery-operations/README.md:7`（随目录退役） |
| 15 | `clean-branches-and-worktrees`<br>`delivery-operations/clean-branches-and-worktrees/SKILL.md` | 内化合并 | 吸收进 `build`/`evolve` 与 `pnpm delivery sync --cleanup` | 无（自维护） | `delivery-operations/README.md:8`（随目录退役） |
| 16 | `gh`<br>`delivery-operations/gh/SKILL.md` | 迁入 `.agents/references/` | `.agents/references/delivery/gh-cli.md` | 无（自维护） | `SKILLS_INDEX.md:31` |
| 17 | `pi-agent-cli`<br>`delivery-operations/pi-agent-cli/SKILL.md` | 退出自动发现（保留可执行包） | **原位保留可执行包及原调用契约**：保留 `.agents/skills/delivery-operations/pi-agent-cli/{scripts,roles,sdk,references,evals,tsconfig.json}` 全部资产，仅将 `SKILL.md` 改为非发现说明 `README.md`（另在 `.agents/references/delivery/pi-agent-cli.md` 放指针索引）；从 `.agents/skills.json` 移除 `delivery-operations`（详见 §3.4） | 无（自维护） | `workloom-guide/flows/side-flows.md:37`（随 `flows/` 删除）；`sync-skills.mts` 登记非 Skill 运行目录白名单；验收改由原 preflight/测试入口验证 |
| 18 | `safe-file-write`<br>`delivery-operations/safe-file-write/SKILL.md` | 下沉 `guidance` | `.agents/skills/workloom/guidance/engineering/safe-file-write.md` | 无（自维护） | `AGENTS.md:16` 改为指向 `guidance` 卡 / `pnpm guidance retrieve safe-file-write` |
| 19 | `visual-answer`<br>`thinking-and-planning/visual-answer/SKILL.md` | 保留独立工具 | `.agents/skills/tools/visual-answer/`（完整迁入 `SKILL.md`、`README.md`、`agents/openai.yaml` 与 `references/*.md` 含 `backends.md`） | 无（自维护） | **同步更新 `.agents/servers/README.md:5`**（`../skills/tools/visual-answer/references/backends.md`）、新路由表 `orthogonal_addons` 与 `plan`/`evolve` 内链接 |
| 20 | `qiushi::contradiction-analysis`<br>`thinking-and-planning/contradiction-analysis/SKILL.md` | 内化合并 | 精粹吸收进 `plan`（探索破局）与 `debug`；含子文档整目录复制归 `.agents/references/upstream/qiushi/contradiction-analysis/`（入口改 `README.md`） | 从 `sources.json` 移除，溯源迁 `upstream/SOURCES.md` + `qiushi-LICENSE` | `SKILLS_INDEX.md:11` |
| 21 | `qiushi::investigation-first`<br>`thinking-and-planning/investigation-first/SKILL.md` | 内化合并 | 三栏账本吸收进 `plan`/`debug`；含子文档整目录复制归 `.agents/references/upstream/qiushi/investigation-first/`（入口改 `README.md`） | 同上（`qiushi-skill` 整体移出） | `workloom-guide/flows/design-and-plan.md:10`（随删除） |
| 22 | `qiushi::overall-planning`<br>`thinking-and-planning/overall-planning/SKILL.md` | 内化合并 | 辩证对与底线检查吸收进 `plan`；原件归 `.agents/references/upstream/qiushi/overall-planning.md` | 同上（`qiushi-skill` 整体移出） | `workloom-guide/flows/design-and-plan.md:22`（随删除） |
| 23 | `mattpocock::grill-with-docs`<br>`thinking-and-planning/grill-with-docs/SKILL.md` | 内化合并 | 分轮追问与文档同步吸收进 `plan`；原件归 `.agents/references/upstream/mattpocock/grill-with-docs.md` | 从 `sources.json` 移除，溯源迁 `upstream/SOURCES.md` + `mattpocock-LICENSE` | `SKILLS_INDEX.md:11,21`、`mattpocock-adapter.md` 一并复制入 `upstream/mattpocock/` |
| 24 | `mattpocock::grilling`<br>`thinking-and-planning/grilling/SKILL.md` | 内化合并 | 追问引擎吸收进 `plan`；原件归 `.agents/references/upstream/mattpocock/grilling.md` | 同上 | `routing-graph.json:16`、`bench-cases.json:118` |
| 25 | `mattpocock::domain-modeling`<br>`thinking-and-planning/domain-modeling/SKILL.md` | 内化合并 | 术语/ADR 纪律吸收进 `plan` 与 `truth-sync-and-adr-hygiene` 卡；含子文档（`ADR-FORMAT.md`/`GLOSSARY-FORMAT.md`）整目录复制归 `.agents/references/upstream/mattpocock/domain-modeling/`（入口改 `README.md`） | 同上 | `SKILLS_INDEX.md:11` |
| 26 | `mattpocock::prototype`<br>`thinking-and-planning/prototype/SKILL.md` | 内化合并 | 丢弃型原型验证边界吸收进 `plan` 探索段；含子文档（`LOGIC.md`/`UI.md`）整目录复制归 `.agents/references/upstream/mattpocock/prototype/`（入口改 `README.md`） | 同上 | `SKILLS_INDEX.md:11` |
| 27 | `mattpocock::wayfinder`<br>`thinking-and-planning/wayfinder/SKILL.md` | 迁入 `.agents/references/` | `.agents/references/upstream/mattpocock/wayfinder.md`（由 `plan` 在超单会话探索时按需读取） | 同上（原 `locked` 移出 `sources.json`） | `SKILLS_INDEX.md:11` |
| 28 | `mattpocock::research`<br>`thinking-and-planning/research/SKILL.md` | 退役清理 | 删除原 `reference-stub` 占位符，留痕 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | 解除 `policy-properties.test.mts:18-19` 对 stub 存在性的旧假设（需 4B 授权） |
| 29 | `mattpocock::to-spec`<br>`thinking-and-planning/to-spec/SKILL.md` | 退役清理 | 由 `plan` 收敛契约替代，删除占位符，留痕 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:11`、`tiptap-composer.stories.tsx:23` |
| 30 | `mattpocock::to-tickets`<br>`thinking-and-planning/to-tickets/SKILL.md` | 退役清理 | 由 `plan` 按 Feature 拆工作项替代，删除占位符，留痕 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:11` |

### 3.3 全量逐项映射明细（31–64：`architecture-and-engineering`、`frontend-and-design`、`quality-and-rigor`、`skill-maintenance`）

| # | 原 Skill 名称与路径（`.agents/skills/` 下） | 去向分类 | 新路径 / 吸收目标 | `sources.json` 处理 | 历史引用清理点 |
| ---: | --- | --- | --- | --- | --- |
| 31 | `pstack::architect`<br>`architecture-and-engineering/architect/SKILL.md` | 内化合并 | 先定类型/签名/模块边界吸收进 `plan`；原件归 `.agents/references/upstream/pstack/architect.md` | 从 `sources.json` 移除，溯源迁 `upstream/SOURCES.md` + `pstack-LICENSE` | `routing-graph.json:12`、`bench-cases.json:11,110`、`SKILLS_INDEX.md:12` |
| 32 | `mattpocock::codebase-design`<br>`architecture-and-engineering/codebase-design/SKILL.md` | 内化合并 | 深模块/接缝词汇吸收进 `plan`/`build`；含子文档（`DEEPENING.md`/`DESIGN-IT-TWICE.md`）整目录复制归 `.agents/references/upstream/mattpocock/codebase-design/`（入口改 `README.md`） | 从 `sources.json` 移除（同 `mattpocock`） | `SKILLS_INDEX.md:12`、`docs/architecture/08-references.md:158` |
| 33 | `mattpocock::improve-codebase-architecture`<br>`architecture-and-engineering/improve-codebase-architecture/SKILL.md` | 内化合并 | 只读架构体检吸收进 `evolve`/`verify`；原件归 `.agents/references/upstream/mattpocock/improve-codebase-architecture.md` | 从 `sources.json` 移除；同步删除 `sync-skills.mts:193,197,205` 特判 | `SKILLS_INDEX.md:12`、`sync-skills.mts:193-206` |
| 34 | `pstack::how`<br>`architecture-and-engineering/how/SKILL.md` | 内化合并 | 调用链与分层归属核查吸收进 `plan` 摸底与 `debug`；原件归 `.agents/references/upstream/pstack/how.md` | 从 `sources.json` 移除（同 `pstack`） | `SKILLS_INDEX.md:12` |
| 35 | `pstack::why`<br>`architecture-and-engineering/why/SKILL.md` | 内化合并 | ADR/Issue/提交历史决策溯源吸收进 `plan`/`evolve`；原件归 `.agents/references/upstream/pstack/why.md` | 从 `sources.json` 移除（同 `pstack`） | `SKILLS_INDEX.md:12` |
| 36 | `architecture::safe-refactoring-executor`<br>`architecture-and-engineering/safe-refactoring-executor/SKILL.md` | 内化合并 | 可回退小步重构 + `CRAP/DRY/mutate` 度量吸收进 `build`（配合既有 `refactor-quality-metrics` 卡）；原 `scripts/*.mts` 与 `evals/evals.json` 完整复制归 `.agents/references/engineering/safe-refactoring-executor/`（见 §3.4） | 无（自维护） | `workloom-guide/flows/execute-and-review.md:26`（随删除） |
| 37 | `mattpocock::tdd`<br>`architecture-and-engineering/tdd/SKILL.md` | 内化合并 | 接缝设计、反耦合、反自证核心纪律吸收进 `workloom-test`（4B 专属）；含子文档（`mocking.md`/`tests.md`）整目录复制归 `.agents/references/upstream/mattpocock/tdd/`（入口改 `README.md`） | 从 `sources.json` 移除（原 `locked`） | `SKILLS_INDEX.md:15,35` |
| 38 | `architecture::reference-flow-walkthrough`<br>`architecture-and-engineering/reference-flow-walkthrough/SKILL.md` | 迁入 `.agents/references/` | 整目录（含 `scripts/verify-anchors.mts`、`scripts/verify-anchors.test.mts` 与 `references/*.md`）迁入 `.agents/references/research/reference-flow-walkthrough/`（改名为 `README.md`，在 `Reference/AGENTS.md` 挂指针；移动测试文件须获明确授权，见 §3.4） | 无（自维护） | `SKILLS_INDEX.md:40`；文档内 `verify-anchors.mts` 示例路径同步更新 |
| 39 | `ecc::agent-harness-construction`<br>`architecture-and-engineering/agent-harness-construction/SKILL.md` | 迁入 `.agents/references/` | `.agents/references/upstream/ecc/agent-harness-construction.md`（供 `evolve` 优化工具面按需查阅） | 从 `sources.json` 移除，溯源迁 `upstream/SOURCES.md` + `ecc-LICENSE` | `architecture-and-engineering/ecc-adapter.md` 一并复制归 `upstream/ecc/` |
| 40 | `antfu::pnpm`<br>`architecture-and-engineering/pnpm/SKILL.md` | 迁入 `.agents/references/` | **整目录（21 文件，含 `references/*.md` 与 `GENERATION.md`）复制归 `.agents/references/upstream/antfu/pnpm/`**（仅入口改 `README.md`，保留全部内部相对链接；配合 `workspace-catalog-deps` 卡） | 从 `sources.json` 移除，溯源迁 `upstream/SOURCES.md` + `antfu-ecosystem-LICENSE.md` | `SKILLS_INDEX.md:32`、`.agents/references/standards/README.md:14` |
| 41 | `antfu::vite`<br>`architecture-and-engineering/vite/SKILL.md` | 迁入 `.agents/references/` | **整目录（8 文件，含 `references/*.md` 与 `GENERATION.md`）复制归 `.agents/references/upstream/antfu/vite/`**（仅入口改 `README.md`；配合 `workloom-build-and-packaging` 卡） | 同上（`antfu` 整体移出） | `SKILLS_INDEX.md:32` |
| 42 | `antfu::vitest`<br>`architecture-and-engineering/vitest/SKILL.md` | 迁入 `.agents/references/` | **整目录（21 文件，含 `references/*.md` 与 `GENERATION.md`）复制归 `.agents/references/upstream/antfu/vitest/`**（仅入口改 `README.md`；配合 `workloom-test` 与 `deterministic-tests` 卡） | 同上（`antfu` 整体移出） | `SKILLS_INDEX.md:32`、`.agents/references/standards/README.md:14` |
| 43 | `ecc::api-design`<br>`architecture-and-engineering/api-design/SKILL.md` | 退役清理 | 非本仓栈（通用 REST），移出 `.agents/skills/`，记录留 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:43` |
| 44 | `ecc::backend-patterns`<br>`architecture-and-engineering/backend-patterns/SKILL.md` | 退役清理 | 非本仓栈（Express/Next.js），移出 `.agents/skills/`，记录留 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:43` |
| 45 | `ecc::database-migrations`<br>`architecture-and-engineering/database-migrations/SKILL.md` | 退役清理 | 非本仓栈（PostgreSQL/ORM），移出 `.agents/skills/`，记录留 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:43` |
| 46 | `unslop`<br>`frontend-and-design/unslop/SKILL.md` | 保留独立工具 | `.agents/skills/tools/unslop/SKILL.md` | **保留于 `sources.json`**，`to` 改为 `tools/unslop`（`mode: "locked"`） | `SKILLS_INDEX.md:13` |
| 47 | `frontend-design`<br>`frontend-and-design/frontend-design/SKILL.md` | 迁入 `.agents/references/` | 创意探索要点吸收至 `workloom-ui-design` 0→1 段；全文迁 `.agents/references/frontend/frontend-design.md` | 无（自维护） | `SKILLS_INDEX.md:33` |
| 48 | `modern-web-guidance`<br>`frontend-and-design/modern-web-guidance/SKILL.md` | 迁入 `.agents/references/` | 删壳 `SKILL.md`；正文保留在既有 `.agents/references/modern-web-guidance/guides/`，由 `workloom-frontend` 直指 | 从 `sources.json` 移除，版本与 Apache-2.0/CC-BY-4.0 许可记入 `.agents/references/README.md` | `SKILLS_INDEX.md:33` |
| 49 | `tailwindcss`<br>`frontend-and-design/tailwindcss/SKILL.md` | 下沉 `guidance` | Workloom 约定并入既有 `desktop-design-tokens-and-stories.md` 卡；含 `resources/*.md`、`kit.json`、`skill-rules-fragment.json` 整目录复制归 `.agents/references/frontend/tailwindcss/`（入口改 `README.md`） | 无（自维护） | `SKILLS_INDEX.md:32` |
| 50 | `ecc::frontend-patterns`<br>`frontend-and-design/frontend-patterns/SKILL.md` | 退役清理 | 非本仓栈（React/Next.js 通用），移出 `.agents/skills/`，记录留 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:43` |
| 51 | `open-pencil`<br>`frontend-and-design/open-pencil/SKILL.md` | 退役清理 | `.fig` 编辑已与 ADR 0022 解耦（HTML/CSS 沙盒 + PNG），移出 `.agents/skills/`，留痕 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:43` |
| 52 | `pstack::blast-radius`<br>`quality-and-rigor/blast-radius/SKILL.md` | 内化合并 | 波及面与消费者实证核查吸收进 `build` 自查与 `verify`；原件归 `.agents/references/upstream/pstack/blast-radius.md` | 从 `sources.json` 移除（同 `pstack`） | `SKILLS_INDEX.md:14,23` |
| 53 | `mattpocock::code-review`<br>`quality-and-rigor/code-review/SKILL.md` | 内化合并 | 双轴审查（Standards + Spec）与 WIP 盘点吸收进 `verify`；原件归 `.agents/references/upstream/mattpocock/code-review.md` | 从 `sources.json` 移除（同 `mattpocock`） | `SKILLS_INDEX.md:14,22,23`、`routing-graph.json:50` |
| 54 | `review-goal-progress`<br>`quality-and-rigor/review-goal-progress/SKILL.md` | 内化合并 | 逐项区分已实现/已验证/缺口吸收进 `verify` 顶层核验；含 `references/*.md` 整目录复制归 `.agents/references/engineering/review-goal-progress/`（入口改 `README.md`） | 无（自维护） | `SKILLS_INDEX.md:38`、`routing-graph.json:63`、`bench-cases.json:175` |
| 55 | `ecc::security-review`<br>`quality-and-rigor/security-review/SKILL.md` | 下沉 `guidance` | 高频安全检查清单下沉 `.agents/skills/workloom/guidance/engineering/security-review-checklist.md`；原件归 `.agents/references/upstream/ecc/security-review.md` | 从 `sources.json` 移除（同 `ecc`） | `SKILLS_INDEX.md:14`、`workloom-review/SKILL.md:25`（随删除） |
| 56 | `playwright-skill`<br>`quality-and-rigor/playwright-skill/SKILL.md` | 迁入 `.agents/references/` | 删壳 `SKILL.md`（经 `git ls-files` 实盘该目录仅此 1 个 `.md`，0 个非 Markdown 资产）；正文保留在既有 `.agents/references/playwright-skill/REFERENCE.md`，由 `verify/RUNBOOK.md` 与 `workloom-test` 按需查阅 | 从 `sources.json` 移除，版本与 MIT 许可记入 `.agents/references/README.md` | `SKILLS_INDEX.md:35`、`.agents/references/standards/README.md:14` |
| 57 | `pstack::correct`<br>`quality-and-rigor/correct/SKILL.md` | 内化合并 | 四级纠正阶梯深度内化进 `evolve`；删原 `reference-stub` 占位符 | 从 `sources.json` 移除 | `SKILLS_INDEX.md:17` |
| 58 | `mattpocock::diagnosing-bugs`<br>`quality-and-rigor/diagnosing-bugs/SKILL.md` | 内化合并 | 最小复现 → 假设检验 → 根因定位深度内化进 `debug`；原 `scripts/hitl-loop.template.sh` 复制归 `.agents/references/upstream/mattpocock/diagnosing-bugs/`；删原 `reference-stub` 占位符 | 从 `sources.json` 移除 | `SKILLS_INDEX.md:14`、`docs/architecture/03-workbench-and-tools.md:71`、`docs/architecture/08-references.md:158` |
| 59 | `pstack::interrogate`<br>`quality-and-rigor/interrogate/SKILL.md` | 内化合并 | 假设漏洞追问吸收进 `plan`/`verify`；删原 `reference-stub` 占位符 | 从 `sources.json` 移除 | 解除 `policy-properties.test.mts:18-19` 对 stub 的依赖 |
| 60 | `pstack::poteto-mode`<br>`quality-and-rigor/poteto-mode/SKILL.md` | 退役清理 | 精炼/实证纪律已融入 5 动词与状态块，移出 `.agents/skills/`；原件及 `scripts/` 完整归档至 `.agents/references/upstream/pstack/poteto-mode/`（或按测试删移授权处置 `watch-pr/*.test.ts`，见 §3.4）并留痕 `SourceProject/skills/README.md` | 从 `sources.json` 移除 | `SKILLS_INDEX.md:16`（撤销 `/poteto-mode` 特例）、**`.agents/notes/governance-recurrence-matrix.md:9`**（同步修复 `types.compile.ts#L76-L87` 活链接） |
| 61 | `humanizer-zh`<br>`skill-maintenance/humanizer-zh/SKILL.md` | 保留独立工具 | `.agents/skills/tools/humanizer-zh/SKILL.md` | 无（自维护） | `SKILLS_INDEX.md:17` |
| 62 | `skill-creator`<br>`skill-maintenance/skill-creator/SKILL.md` | 迁入 `.agents/references/` | 整目录（含 `LICENSE.txt`、`assets/`、`eval-viewer/`、`scripts/*.py`）完整迁入 `.agents/references/skill-maintenance/skill-creator/`（改名为 `README.md`，供 `evolve` 按需查阅） | 无（自维护） | `workloom-guide/flows/side-flows.md:38`（随删除） |
| 63 | `external-skill-updater`<br>`skill-maintenance/external-skill-updater/SKILL.md` | 迁入 `.agents/references/` | 整目录（含 `scripts/{collect-skill-refs.ps1,safe-remove-skill-dirs.ps1}`）完整迁入 `.agents/references/skill-maintenance/external-skill-updater/`（改名为 `README.md`，供 `evolve` 同步 `sources.json` 时查阅） | 无（自维护） | `SKILLS_INDEX.md:39` |
| 64 | `skills-index-updater`<br>`skill-maintenance/skills-index-updater/SKILL.md` | 内化合并 | 由 `pnpm skills:check --write-catalog` 机械化替代，目录核对清单并入 `evolve` 与 `.agents/skills/AGENTS.md` | 无（自维护） | `SKILLS_INDEX.md:39` |

### 3.4 非 Markdown 技能资产全量盘点与处置表（实码 `git ls-files .agents/skills` 核查）

开工前在基线执行 `git ls-files .agents/skills | grep -v '\.md$'` 全量盘点，共检出 **108 个非 Markdown 文件**（分布在运行脚本、测试、角色配置、SDK、评估集、许可证与工具配置中；以下各行合计 27+4+1+0+2+7+16+2+10+3+2+5+16+13 = 108）。以下逐目录明确处置方式，**严禁整目录盲删误伤任何脚本、测试或运行时资产**：

| 技能目录 | 实盘非 Markdown 资产清单 | 处置方式与路径归属 | 授权与验收要求 |
| --- | --- | --- | --- |
| `delivery-operations/pi-agent-cli/` | **运行器、角色、SDK 与测试全套（27 个非 MD 文件）**：`scripts/{run-pi-agent-cli.sh,pi-agent-cli-preflight.sh,read-pi-role.mts,run-pi-agent-cli.test.sh}`、`roles/context-manager.toml`（及 `roles/*.md`、`roles/THIRD_PARTY_NOTICES.md`）、`sdk/extensions/task-result.ts`、`sdk/runtime/{package.json,event-sink,pi-boundary,pi-result-adapter,pi-result-tool,pi-runtime.test,pi-session-adapter,result-contract,sdk-round-runner,sdk-runner-core,vision-bridge}.mts`、`sdk/scripts/{run-pi-agent-sdk.mts,run-pi-agent.ps1,run-pi-agent.test.ps1,lib/PiGitEvidence.psm1,lib/PiProcessSupervisor.psm1}`、`tsconfig.json`、`{agents,sdk/agents}/openai.yaml`、`{evals,sdk/evals}/evals.json` | **推荐最小安全方案 · 原位保留可执行包仅退出自动发现**：原位保留 `.agents/skills/delivery-operations/pi-agent-cli/` 内全部运行脚本、角色、SDK、配置与测试，仅将 `SKILL.md` 改为非发现说明 `README.md`（另在 `.agents/references/delivery/pi-agent-cli.md` 放置速查指针）；从 `.agents/skills.json` 移除 `.agents/skills/delivery-operations`，并在 `scripts/sync-skills.mts` 中为 `delivery-operations/pi-agent-cli` 建立明确非 Skill 运行目录白名单（见 §4.1）。<br>*可选远期迁出方案*：若后续单独立项迁入 `.agents/servers/pi-agent-cli/`，须先单列全部调用方（`README.md`、`references/*.md`、`roles/THIRD_PARTY_NOTICES.md`、`tsconfig.json`）并单独取得移动 3 个测试文件（`run-pi-agent-cli.test.sh`、`pi-runtime.test.mts`、`run-pi-agent.test.ps1`）的显式授权。 | 原位保留方案**零移动/零删除测试文件**；验收**必须**通过原有预检/测试入口（`bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.test.sh` 及只读 preflight）验证，**不得以“新手册 `.md` 存在”替代**。 |
| `frontend-and-design/unslop/` | `LICENSE`、`agents/openai.yaml`、`scripts/{snapshot.mjs,story.mjs}` | **整目录迁入 `.agents/skills/tools/unslop/`**（完整保留脚本与许可，`sources.json` 改 `to: "tools/unslop"`）。 | 零删失；核对脚本相对路径仍有效。 |
| `thinking-and-planning/visual-answer/` | `agents/openai.yaml`（另含 `README.md` 与 `references/*.md` 含 `backends.md`） | **整目录迁入 `.agents/skills/tools/visual-answer/`**；同步更新 `.agents/servers/README.md:5` 指向 `../skills/tools/visual-answer/references/backends.md`。 | 零删失；`DOC-LINK` 覆盖 `.agents/servers/README.md`。 |
| `quality-and-rigor/playwright-skill/` | **0 个非 Markdown 资产**（实盘仅含 `SKILL.md` 1 个文件；正文已在 `.agents/references/playwright-skill/`） | 删除壳 `SKILL.md`；更新 `.agents/references/standards/README.md:14` 指向 `../playwright-skill/REFERENCE.md`。 | 确认无遗留文件。 |
| `architecture-and-engineering/reference-flow-walkthrough/` | `scripts/verify-anchors.mts`、`scripts/verify-anchors.test.mts` | **整目录连脚本迁入 `.agents/references/research/reference-flow-walkthrough/`**（`SKILL.md` 改名 `README.md`，保留可执行锚点校验器，更新文档内示例路径）。 | 涉及移动测试文件 `verify-anchors.test.mts`，**须在原子切换前取得明确的测试文件移动授权**，迁后运行 `node --test .agents/references/research/reference-flow-walkthrough/scripts/verify-anchors.test.mts` 验证可用。 |
| `architecture-and-engineering/safe-refactoring-executor/` | `scripts/{common,execute-step,parse-refactoring-goal,policy,run-tests,safe-refactor}.mts`、`evals/evals.json` | 整目录非 `SKILL.md` 资产迁入 `.agents/references/engineering/safe-refactoring-executor/` 存档备查，不静默删除。 | 确认仓内零活调用方（实盘 `git grep` 仅自引用）。 |
| `quality-and-rigor/poteto-mode/` | `scripts/{bootstrap.ts,bun.lock,package.json,worktree-audit.sh}`、`scripts/watch-pr/{cli.ts,cli.test.ts,fakes.test-helper.ts,github.ts,github.test.ts,policy.ts,policy.test.ts,render.ts,tsconfig.json,types.compile.ts,types.ts,watch-pr}` | 整目录归档至 `.agents/references/upstream/pstack/poteto-mode/`（撤 `SKILL.md` 改为 `README.md`），**同步更新 `.agents/notes/governance-recurrence-matrix.md:9`** 对 `types.compile.ts#L76-L87` 的活跃链接，避免 `DOC-LINK` 报错。 | 含上游测试文件 `watch-pr/{cli,github,policy}.test.ts`，**须在原子切换前取得明确的测试文件移动授权**（禁止未授权静默删移）。 |
| `quality-and-rigor/diagnosing-bugs/` | `scripts/hitl-loop.template.sh`、`agents/openai.yaml` | `scripts/hitl-loop.template.sh` 迁入 `.agents/references/upstream/mattpocock/diagnosing-bugs/`；`openai.yaml` 随旧壳清理。 | 零脚本误删。 |
| `skill-maintenance/skill-creator/` | `LICENSE.txt`、`assets/eval_review.html`、`eval-viewer/{generate_review.py,viewer.html}`、`scripts/{__init__.py,aggregate_benchmark.py,generate_report.py,package_skill.py,quick_validate.py,utils.py}` | **整目录完整迁入 `.agents/references/skill-maintenance/skill-creator/`**（`SKILL.md` 改名 `README.md`，保留全部评估脚本、HTML 模板与许可）。 | 零脚本/资产误删。 |
| `skill-maintenance/external-skill-updater/` | `scripts/{collect-skill-refs.ps1,safe-remove-skill-dirs.ps1}`、`agents/openai.yaml` | 脚本完整迁入 `.agents/references/skill-maintenance/external-skill-updater/scripts/`（`SKILL.md` 改名 `README.md`）；`openai.yaml` 随旧壳清理。 | 零脚本误删。 |
| `frontend-and-design/tailwindcss/` | `kit.json`、`skill-rules-fragment.json` | 随旧文档迁入 `.agents/references/frontend/tailwindcss/` 归档（经实盘仓内零调用方）。 | 零资产静默丢失。 |
| `workloom/*/evals/evals.json` 与 `github-issue-first-delivery/evals/evals.json` | 保留域包 3 份（`workloom-frontend`/`workloom-host`/`workloom-ui-design`）、下沉包 2 份（`workloom-toolchain`、`github-issue-first-delivery`） | 保留域包 3 份原位保留；`workloom-toolchain/evals/evals.json` 迁 `.agents/references/workloom-toolchain/evals/`；`github-issue-first-delivery/evals/evals.json` 迁 `.agents/references/delivery/evals/`。 | 零评估资产丢失。 |
| 各目录 `agents/openai.yaml`（其余 16 份） | `codebase-design`、`tdd`、`clean-branches-and-worktrees`、`development-handoff`、`code-review`、`correct`、`interrogate`、`review-goal-progress`、`domain-modeling`、`grill-with-docs`、`grilling`、`prototype`、`research`、`to-spec`、`to-tickets`、`wayfinder` | `development-handoff/agents/openai.yaml` 随目录迁入 `.agents/skills/tools/development-handoff/`；其余 15 份为已退出发现面的旧 Skill 元配置，随旧壳清理。 | `skills:check` 无残留无效配置。 |
| 各目录许可证与根 JSON（11 份非 MD 许可证 + 2 份 JSON） | `ecc-LICENSE`（3）、`mattpocock-LICENSE`（3）、`pstack-LICENSE`（2）、`qiushi-LICENSE`（1）、`frontend-design/LICENSE.txt`（1）、`open-pencil/LICENSE.txt`（1）、`sources.json`、`workloom-guide/routing-graph.json`（另 `antfu-ecosystem-LICENSE.md` 为 `.md` 文件，同样随迁；`unslop/LICENSE` 与 `skill-creator/LICENSE.txt` 已计入各自目录行） | 上游 LICENSE 去重迁入 `.agents/references/upstream/<vendor>/` 并登记 `upstream/SOURCES.md`；`frontend-design/LICENSE.txt` 迁 `.agents/references/frontend/`；`open-pencil/LICENSE.txt` 退役留痕 `SourceProject/skills/README.md`；`sources.json` 精简保留 `unslop`（`to: "tools/unslop"`, `mode: "locked"`）；`routing-graph.json` 迁 `.agents/servers/decision-router/routing-graph.json`。 | 开源许可与溯源 100% 保全。 |

### 3.5 旧主题目录收敛与 `sources.json` 归属清理

- **旧主题根目录清理与 `delivery-operations/pi-agent-cli` 例外**：删除 `workloom-guide/`、`thinking-and-planning/`、`architecture-and-engineering/`、`frontend-and-design/`、`quality-and-rigor/`、`skill-maintenance/` 6 个旧顶层目录；`delivery-operations/` 下删除其余 7 个已合并/迁出/下沉子目录及旧 `README.md`，**仅原位保留非 Skill 运行目录 `delivery-operations/pi-agent-cli/`**（无 `SKILL.md`，由 `sync-skills.mts` 白名单显式管辖，不进入宿主自动发现）。
- **`sources.json` 精简为单条目**：仅保留仍在 `.agents/skills/` 内受 `pnpm skills:sync` 管理的外部活动 Skill——即 `unslop`（`to: "tools/unslop"`, `mode: "locked"`）。其余上游离线阅读资料的来源溯源统一由 `.agents/references/README.md` 与 `.agents/references/upstream/SOURCES.md` 承载，不再强绑 `sync-skills.mts` 的 `<theme>/<skill>/SKILL.md` 存在性校验。

## 4. 工程脚本、门禁、测试与文档精确联动清单

### 4.1 治理与路由脚本联动清单（含精确 `file:line` 锚点）

| 文件与精确锚点 | 现状耦合说明 | 重塑改造动作 |
| --- | --- | --- |
| [scripts/sync-skills.mts](../../../scripts/sync-skills.mts)<br>`L15-18, L42-47, L63-70, L76-147, L168, L193-206` | `L15` 硬编码 `rootSkills = new Set(['workloom-guide'])`；`L16-17` 硬编码 7 个旧主题目录；`L43-46` 生成 `root-router` 分节并硬链 `workloom-guide/SKILL.md`；`L78,81,96,103` 读取 `workloom-guide/SKILL.md`、`flows/*.md`、`routing-graph.json` 与 `bench-cases.json`；`L128-147` 校验顶层目录、`zombies`、`CATALOG.md` 与路由；`L168` 汇报 `N SKILL.md = N catalog rows`；`L193,197,205` 特判 `improve-codebase-architecture`。 | 1. `L15` 改为 `new Set(['plan', 'build', 'verify', 'evolve', 'debug'])`；`L16-17` 改为 `new Set(['workloom', 'tools'])`；<br>2. 新增显式非 Skill 运行目录白名单 `preservedNonSkillDirs`（精确限定 `delivery-operations` 仅允许唯一子树 `delivery-operations/pi-agent-cli/`），在 `L133-142` 豁免其 `Unexpected top-level entry` 与 `empty themes`（`zombies`）报错，同时硬性断言其内部 `0` 个 `SKILL.md`、无 `node_modules` 且 `delivery-operations/` 下无其他残留目录；<br>3. `L19` 的 `legacy` 防回退正则补入 `Orca Dark\|T3 Light`（防旧竞品主题名回流技能库）；<br>4. `L42-47` 将 `root-router` 分节改为 `verbs`（5 动词），目录抬头链接改指 `README.md` / `SKILLS_INDEX.md`；<br>5. `L76-126` 改为从 `.agents/servers/decision-router/routing-graph.json` 校验 5 动词与 8 个子技能可达性，移除 `workloom-guide/flows` 扫描；<br>6. `L137-140` 校验每个根动词目录仅含 1 个 `<verb>/SKILL.md`（`verify/RUNBOOK.md`、`verify/features/*.md`、`verify/formal/*.md` 非 `SKILL.md`，天然通过）；<br>7. 删除 `L193-206` 对 `improve-codebase-architecture` 的废弃特判。 |
| [scripts/skill-invocation.mts](../../../scripts/skill-invocation.mts)<br>`L9-10, L25-39, L61` | `L9` 强读取 `SKILLS_INDEX.md` 并扫描 `仅(?:限显式\|用户)调用`；`L25-39` 识别显式 `/name`、`$name` 或“使用/用 `name` 技能”，对不含 `-` 的短名仅响应显式前缀或“用 `name` 技能”，防止英文词误触发 `direct_bypass`；`L61` 强制 `workloom-test` 必须伴随 `testAuth`。 | 1. 保留极简版 `.agents/skills/SKILLS_INDEX.md`（速查 5 动词 + 4 专务 + 4 工具，零断读）；<br>2. 保持 `L25-39` 防误触设计（防止“构建 build 产物”误判为直接绕过门禁）；<br>3. 若 §6.2 宿主显式命令冲突实测确认 `/plan` 被目标宿主内置命令消费而启用替代调用名（如 `wl-plan`），同步核对 `L25-39` 与 `CATALOG.md` 名称解析；<br>4. 保持 `L61` 对 `workloom-test` 的 `testAuth` 硬锁与 `L48,61-62` 对 `ui_signoff` 的硬锁不动摇。 |
| [scripts/workloom-router.mts](../../../scripts/workloom-router.mts)<br>`L290, L353, L358, L392-467`（**503 行，>400 行热点**） | `L290` 硬编码读取 `../../skills/workloom-guide/routing-graph.json`；`L353` 对 `workloom-toolchain` 施加 `+0.35` 权重；`L358` 命中 `ui_signoff` 强路由 `workloom-ui-design`；`L392-467` 执行 `bench` 评测，其中 **`L463-466` 仅在 `result.red_violations` 非零时才设 `process.exitCode = 1`**（`accuracy < 1` 仍返回退出码 0）。 | **严守 >400 行热点禁令，只做最小去耦合接线，不增职责**：<br>1. `L290` 改为 `path.join(src, "routing-graph.json")`；<br>2. `L353` 移除已下沉的 `workloom-toolchain` 硬编码分支（拓扑变更由 `build` + `guidance` 承接）；<br>3. 保持 `L358` 对 `workloom-ui-design` 的强制闸门路由不变；<br>4. §6.1 验收脚本对 `pnpm router bench` 输出显式校验 `accuracy === 1 && red_violations === 0`，不单凭进程退出码判断通过。 |
| `.agents/servers/decision-router/`<br>[bench-cases.json](../../../.agents/servers/decision-router/bench-cases.json) `L11,110,118,126,144,151,167,175` + 新 `routing-graph.json` | 现有 30 条评测用例引用已内化/下沉的 `architect`、`grilling`、`github-issue-first-delivery`、`workloom-toolchain`、`workloom-build`、`review-goal-progress`；且 `bench-cases.json` 同时被 `policy-properties.test.mts:29-35` 与 `workloom-router.mts:393` 消费。 | 1. 将 `routing-graph.json` 从 `workloom-guide/` 迁至 `.agents/servers/decision-router/routing-graph.json`，重排为 `plan` / `build` / `verify` / `evolve` / `debug` 5 车道 + 保留专务/工具节点；<br>2. **在治理评测数据授权范围内**同步更新 `bench-cases.json` 中 8 处旧技能期望为新 5 动词及保留技能，并显式列入新增 `evolve` / `debug` 评测用例的授权，保证 `checkRoutes` 与 `pnpm router bench`（`accuracy === 1 && red_violations === 0`）零失配。 |
| [.agents/skills.json](../../../.agents/skills.json)<br>`L1-12` | 现有 8 条单层宿主发现清单（`workloom-guide` + 7 个旧主题目录），对齐 [02-runtime-and-providers.md:172](../../architecture/02-runtime-and-providers.md#skill-发现与多级目录对齐) 定义的单层扫描宿主投影契约；切换后除 `workloom` 外其余 7 条均会失效或暴露非 Skill 目录。 | 在 Wave 2+3 原子切换中同步更新为精确 7 条活动发现路径：`plan`、`build`、`verify`、`evolve`、`debug`、`workloom`、`tools`（均为 `.agents/skills/<name>`），移除 `workloom-guide`、`delivery-operations` 等全部旧路径，保证逐项路径存在且精确投影 13 个活动 `SKILL.md`。 |
| [scripts/check-fast.mts](../../../scripts/check-fast.mts)<br>`L89-90` | `L89` 监听 `.agents/skills/`、`.agents/references/`、`bench-cases.json`、`sync-skills.mts`、`skill-invocation.mts` 触发 `skills` 检查；`L90` 监听 `workloom/guidance/` 触发 `guidance` 检查。 | 在 `L89` 补充 `f === '.agents/servers/decision-router/routing-graph.json'`，确保修改路由表同样命中 L1 快检；`L90` 保持不变。 |
| [scripts/gov.mts](../../../scripts/gov.mts)<br>`L8-9` | `L8` 调用 `sync-skills.mts#checkSkills`，`L9` 调用 `workloom-guidance.mts#validateGuidance`。 | 入口无需改动；随 Wave 2+3 原子切换自动校验 13 个活动 `SKILL.md` 与 24 张 `guidance` 卡。 |
| [scripts/workloom-guidance.mts](../../../scripts/workloom-guidance.mts)<br>`L14, L82-86` | `L14` 扫描 `.agents/skills/workloom/guidance/*/*.md`；`L82` 在 `guidance scan` 报错输出中正则匹配并提示 `pnpm guidance retrieve <id>`。 | `L14` 目录不动（零破坏）；`L82` 按需增补构建/工具链报错到 `workloom-build-and-packaging` / `workloom-toolchain-and-ts` 的提示映射。 |
| [scripts/conventions/docs-and-plans.mts](../../../scripts/conventions/docs-and-plans.mts)<br>`L34-49` | `DOC-LINK` 强制校验根 `AGENTS.md`、子目录 `AGENTS.md`、`.agents/AGENTS.md`、`.agents/README.md`、`.agents/servers/README.md`、`.agents/notes/*.md`、`docs/*.md`、`**/DOCUMENTATION.md` 的相对链接与页内锚点。 | 脚本本身无需放宽；Wave 2+3 必须在同一原子切换候选内同步清理下方 §4.3 全部文档旧链接，确保 `DOC-LINK` 零错误。 |

### 4.2 `scripts/__tests__/` 测试耦合盘点（⚠️ 4B 写测授权硬边界）

逐一核查 `scripts/__tests__/` 下全部 7 个测试文件后，精确区分**冲突文件（需 4B 授权）**与**零冲突文件**：

| 测试文件与精确锚点 | 耦合现状 | 是否需改 & 授权要求 |
| --- | --- | --- |
| [scripts/__tests__/policy-properties.test.mts](../../../scripts/__tests__/policy-properties.test.mts)<br>`L14, L17-36` | **高危耦合点（进入原子切换前必获授权）**：<br>1. `L18-19`：`const stubs = catalog.filter(entry => entry.stub); expect(stubs.length).toBeGreaterThan(0)`，强依赖 `.agents/skills/` 中至少存在 1 个 `mode: "reference-stub"` 僵尸技能；一旦清退全部 6 个 `reference-stub`（`research`/`to-spec`/`to-tickets`/`correct`/`diagnosing-bugs`/`interrogate`），**该断言必挂**；<br>2. `L29-35`：加载 `.agents/servers/decision-router/bench-cases.json` 校验 `classifySkillRequest` 的门禁输出。 | **需要修改（必须在进入 Wave 2+3 原子切换前取得明确的 4B 写测授权，明确覆盖本文件及修改行为）**：<br>- 未获 4B 写测授权前直接停在切换前，**严禁先删最后一个 `reference-stub`**；<br>- 获授权后，将 `P4` 对 `stub: true` 不可选中的性质校验改为使用**内存合成的 `catalog` stub 条目**验证 `classifySkillRequest` 契约（解除对仓内残留真实僵尸 stub 的依赖），同时保留对真实 `CATALOG.md`、`workloom-test` 硬锁、`ui_signoff` 硬锁与新版 `bench-cases.json` 门禁的全量属性校验。 |
| 技能目录内既有测试文件（§3.4 实盘检出）<br>`reference-flow-walkthrough/scripts/verify-anchors.test.mts`<br>`poteto-mode/scripts/watch-pr/{cli,github,policy}.test.ts`<br>`pi-agent-cli/{scripts/run-pi-agent-cli.test.sh,sdk/runtime/pi-runtime.test.mts,sdk/scripts/run-pi-agent.test.ps1}` | 1. `pi-agent-cli` 3 份测试：因采用原位保留运行包方案，**不移动、不修改、不删除**；<br>2. `verify-anchors.test.mts` 与 `watch-pr/*.test.ts`：随其所属目录迁入 `.agents/references/` 时属于测试文件移动。 | **按具体文件逐项取得移动授权**：<br>- `pi-agent-cli` 零测试改动（仅执行原测试/预检入口作为验证）；<br>- 移动 `verify-anchors.test.mts` 与 `watch-pr/*.test.ts` 至 `.agents/references/` 前须取得针对这些文件的显式移动授权，未获授权则停在切换前或保留原位不动。 |
| [scripts/__tests__/cache-properties.test.mts](../../../scripts/__tests__/cache-properties.test.mts)<br>`L15` | 仅在临时目录构造 `.agents/skills/workloom/guidance/engineering/cache.md` 测试 `govern()` 增量缓存。 | **零冲突，无需修改**（因保留 `workloom/guidance/` 物理路径不变）。 |
| `scripts/__tests__/test-policy.test.mts`<br>`flow-and-delivery.test.mts`、`flow-properties.test.mts`<br>`pm-gh.test.mts`、`pm-pipeline.test.mts` | 经实码检索，均未引用 `workloom-guide`、`routing-graph.json` 或任何已移除 Skill 路径。 | **零冲突，无需修改**（仅作为 L2 回归套件验证）。 |
| [Reference/check-index.test.mts](../../../Reference/check-index.test.mts)<br>`L73-89` | 在临时 Git 目录用合成路径（含 `.agents/skills/workloom-guide/SKILL.md`）验证 `.gitignore` 忽略语义，不读真实 `.agents/skills/`。 | **非活调用方，明确不改**（不按活跃引用盲改忽略规则测试，亦不需额外测试修改授权）。 |

### 4.3 `AGENTS.md`、发现清单与文档联动清理清单（精确锚点）

> **边界区分**：下表纳入全部**活跃文档、配置与 `DOC-LINK`（`scripts/conventions/docs-and-plans.mts:34` 使用 `docs/*.md`，仅排除 `docs/plans/archive/**` 与 `docs/refs/**/raw/**`）实际扫描的链接对象**；未扫描的历史快照以及仅测 `.gitignore` 语义的 [Reference/check-index.test.mts:73-89](../../../Reference/check-index.test.mts#L73-L89) 不按活调用方盲改。严禁为迁就本次迁移而放宽 `DOC-LINK` 排除范围。

| 文件与锚点 | 需更新内容 |
| --- | --- |
| [AGENTS.md](../../../AGENTS.md) `L16, L24, L25, L31, L34` | `L16` 改指 `pnpm guidance retrieve safe-file-write`；`L24` 原 `workloom-guide/SKILL.md` 改为 5 动词极简速选入口（`plan` / `build` / `verify` / `evolve` / `debug`）；`L25` 删除失效的 `delivery-operations/README.md` 链接；精简重复长段，仅保留 7 条硬红线 + 导航表。 |
| [.agents/skills.json](../../../.agents/skills.json) `L1-12` | 更新单层扫描宿主清单为 7 条精确路径（`.agents/skills/{plan,build,verify,evolve,debug,workloom,tools}`），删除已退役旧目录与 `delivery-operations`。 |
| [.agents/servers/README.md](../../../.agents/servers/README.md) `L5` | **受 `DOC-LINK` 强制校验**：将 `../skills/thinking-and-planning/visual-answer/references/backends.md` 同步更新为 `../skills/tools/visual-answer/references/backends.md`。 |
| [.agents/references/standards/README.md](../../../.agents/references/standards/README.md) `L12, L14` | `L12` 的 `../../skills/delivery-operations/worktree-management/SKILL.md` 改为 `../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree`；`L14` 的 `pnpm`、`vitest`、`playwright-skill` 链接分别改为 `../upstream/antfu/pnpm/README.md`、`../upstream/antfu/vitest/README.md`、`../playwright-skill/REFERENCE.md`。 |
| [docs/architecture/03-workbench-and-tools.md](../../architecture/03-workbench-and-tools.md) `L71` | **受 `DOC-LINK` 强制校验**：将旧 `diagnosing-bugs/SKILL.md` 链接更新为新入口 `.agents/skills/debug/SKILL.md`（或对应离线参考）。 |
| [docs/architecture/08-references.md](../../architecture/08-references.md) `L158` | **受 `DOC-LINK` 强制校验**：将旧 `codebase-design`、`diagnosing-bugs` 等旧技能入口链接更新为新入口（`plan`/`debug`）或 `.agents/references/upstream/mattpocock/codebase-design/README.md` 离线原件。 |
| [docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md](../../refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md) `L52` | **受 `DOC-LINK` 强制校验**：保留历史诊断当时的技能名称，将失效相对路径 `workloom-guide/SKILL.md` 改为基线固定提交链接或行内代码字面量，不篡改历史事实、不放宽 `DOC-LINK`。 |
| [.agents/AGENTS.md](../../../.agents/AGENTS.md) `L7, L11` 与 [.agents/README.md](../../../.agents/README.md) `L5, L11` | **受 `DOC-LINK` 强制校验**：移除 `.agents/AGENTS.md:7` 失效的 `skills/delivery-operations/README.md` 链接；说明 `.agents/skills/` 为 5 动词 + `workloom/` 4 专务 + `tools/` 4 工具（并注明 `delivery-operations/pi-agent-cli` 为原位保留的非 Skill 运行目录），同步 `decision-router` 路由表归属。 |
| [.agents/notes/governance-recurrence-matrix.md](../../../.agents/notes/governance-recurrence-matrix.md) `L9` | **受 `DOC-LINK` 强制校验**：将 `../skills/quality-and-rigor/poteto-mode/scripts/watch-pr/types.compile.ts#L76-L87` 同步更新为归档后的 `../references/upstream/pstack/poteto-mode/scripts/watch-pr/types.compile.ts#L76-L87`。 |
| [apps/AGENTS.md](../../../apps/AGENTS.md) `L3` 与 [packages/AGENTS.md](../../../packages/AGENTS.md) | `apps/AGENTS.md:3` 引用 `.agents/skills/workloom/guidance/framework/desktop-accessibility.md`（路径不变，继续有效）；核对两文件与新 5 动词表述一致，不增冗余。 |
| [.agents/skills/README.md](../../../.agents/skills/README.md) 与 [.agents/skills/AGENTS.md](../../../.agents/skills/AGENTS.md) | 将“1 个根路由 + 7 个主题目录”更新为“5 个根动词 + 2 个主题目录（`workloom`、`tools`），共 13 个活动 `SKILL.md`（外加原位保留的非 Skill 运行目录 `delivery-operations/pi-agent-cli`）”；`AGENTS.md:9` 明确顶层动词建议 ≤85 行、专务/域入口建议 ≤60 行。 |
| [.agents/skills/SKILLS_INDEX.md](../../../.agents/skills/SKILLS_INDEX.md) 与 [.agents/skills/workloom/README.md](../../../.agents/skills/workloom/README.md) | 重写为极薄 13 入口速查索引与 4 专务目录（删除原 `workloom-pm`/`review`/`build`/`toolchain`/`deploy` 链接与旧黄金连招）。 |
| [.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md](../../../.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md) `L19` | 将硬编码 `Orca Dark 与 T3 Light` 改为引用 `ui-design/DESIGN.md` 双主题单源。 |
| [docs/handbook/standards/engineering-and-writing.md](../../../docs/handbook/standards/engineering-and-writing.md) `L49` | 将 `[4A 观测流程](../../../.agents/skills/workloom-guide/flows/testing-and-verify.md#4a--只跑已有验证默认)` 改为指向 `.agents/skills/verify/SKILL.md`（同步消除断链）。 |
| `docs/handbook/README.md` 与 `docs/handbook/workflows/deployment-and-recovery.md` | 登记由 `workloom-deploy` 下沉而来的部署与恢复标准手册。 |
| `SourceProject/skills/README.md` | 登记本次退役的 9 个 Skill（原 `reference-stub`、非本仓栈与 `poteto-mode`）的退役记录与恢复基线。 |
| `apps/desktop/src/features/thread/tiptap-composer.stories.tsx` `L21-24` | **不在本工单默认授权范围内**（如需把 Storybook 假数据中的 `workloom-guide` / `to-spec` 示例词同步为 `plan` / `verify`，须单列前端 Story 修改授权并在独立提交中验证 `pnpm storybook:build`，不在 Wave 4 文案修订中“顺手”修改）。 |

## 5. 分阶段零红态实施路线（Wave 1 → Wave 2+3 原子切换 → Wave 4 实测收口）

实施过程严格遵循“**Wave 1 绿色增量建承载体 → Wave 2+3 同候选原子切换（Wave 2 不可独立合入，统一切换后回退目标为绿色 Wave 1）→ Wave 4 隔离冷启动与命令冲突实测收口**”路线，**彻底消除中间红态合入与双轨并存**。

### Wave 1 · 第 2 层承载体复制落位与单源主题修正（纯增量只复制、全量 L2 绿灯可独立合入）

- **目标**：采用**只复制、不删除、不移动旧路径**的纯增量策略，先准备好不涉及测试文件移动的第 2 层承载体（`guidance` 卡、`.agents/references/` 非测试离线资料、`docs/handbook/` 部署手册），并清理 4 处现存 `Orca Dark / T3 Light` 漂移；**保留全部 64 个旧 `SKILL.md`、原有附属参考文件（如 `workloom-toolchain/references/*.md` 7 篇）、`sources.json`、`.agents/skills.json`、`sync-skills.mts` 及全部测试文件原位不动至阶段 B**。
- **施工动作**：
  1. 在 `.agents/skills/workloom/guidance/engineering/` 新增 4 张 `guidance` 卡：
     - `workloom-build-and-packaging.md`（承接原 `workloom-build`）
     - `workloom-toolchain-and-ts.md`（承接原 `workloom-toolchain`）
     - `safe-file-write.md`（承接原 `safe-file-write`）
     - `security-review-checklist.md`（承接原 `ecc::security-review` 高频清单）
     并更新既有 `desktop-design-tokens-and-stories.md:19`（移除 `Orca Dark / T3 Light` 漂移，补充 Tailwind v4 项目约定）。
  2. 在 `.agents/references/` 建立按需离线目录并**仅复制（保留旧路径至阶段 B）**非测试原件与溯源（**凡含子文档/同级 `.md` 相对依赖的技能一律整目录复制、仅将入口 `SKILL.md` 改名为 `README.md`，确保内部相对链接零断裂**）：
     - `workloom-toolchain/`（复制原 `workloom-toolchain/references/*.md` 7 篇与 `evals/evals.json`，原 `workloom-toolchain/` 保留至阶段 B 防止断链）
     - `delivery/`（`gh-cli.md`、`evals/evals.json`、`git-commit-pr-writer/` 整目录含 `assets/` 与 `references/`、以及指向原位可执行包的只读速查指针 `pi-agent-cli.md`）
     - `engineering/`（`safe-refactoring-executor/` 复制 `scripts/*.mts` 与 `evals/evals.json`；`review-goal-progress/` 整目录复制含 `references/*.md`）
     - `frontend/`（`frontend-design.md`、`frontend-design-LICENSE.txt`、`tailwindcss/` 整目录复制含 `resources/*.md`、`kit.json` 与 `skill-rules-fragment.json`）
     - `skill-maintenance/`（`skill-creator/` 整目录复制含脚本与许可、`external-skill-updater/` 整目录复制含 `scripts/*.ps1`）
     - `upstream/antfu/`（**整目录复制** `pnpm/` 21 文件、`vite/` 8 文件、`vitest/` 21 文件，各自入口改 `README.md` + `antfu-ecosystem-LICENSE.md`）
     - `upstream/mattpocock/`（整目录复制 `codebase-design/`、`domain-modeling/`、`prototype/`、`tdd/`，单文件复制 `grill-with-docs.md`、`grilling.md`、`improve-codebase-architecture.md`、`wayfinder.md`、`mattpocock-adapter.md`、`diagnosing-bugs/scripts/hitl-loop.template.sh` + `mattpocock-LICENSE`）
     - `upstream/qiushi/`（整目录复制 `contradiction-analysis/`、`investigation-first/`，单文件复制 `overall-planning.md` + `qiushi-LICENSE`）
     - `upstream/{ecc,pstack}/`（复制非测试单文件、`ecc-adapter.md` 及去重许可证）+ `upstream/SOURCES.md`
     - 更新 `.agents/references/README.md` 登记新增离线目录及 `modern-web-guidance`、`playwright-skill` 的版本与许可。
     - **说明**：含测试文件的 `reference-flow-walkthrough/`（`verify-anchors.test.mts`）与 `poteto-mode/`（`watch-pr/*.test.ts`）不在 Wave 1 提前移动或复制，留待 Wave 2+3 取得明确测试文件移动授权后一次性原子处理。
  3. 新增 `docs/handbook/workflows/deployment-and-recovery.md`（承接原 `workloom-deploy`）并在 `docs/handbook/README.md` 登记。
  4. 同步修复 `workloom-ui-design/SKILL.md:12`、`workloom-frontend/SKILL.md:32` 与 `workloom-frontend/references/frontend-ui.md:52` 的 `Orca Dark / T3 Light` 为引用 [ui-design/DESIGN.md](../../../ui-design/DESIGN.md) 单源。
- **波次验证（必须全量 L2 通过才可登记为绿色回退点）**：
  1. `node scripts/workloom-guidance.mts validate` 精确断言通过 **24** 张卡；
  2. 对本次新增/复制入 `.agents/references/` 与 `docs/handbook/` 的全部离线 Markdown 执行 `scripts/lib/markdown.mts#linkProblems`，确认 **0** 断链/锚点错；
  3. 在同一 Wave 1 候选上运行完整 **`pnpm skills:check && pnpm run check && pnpm test`** 全部退出 0 后，才将此 Wave 1 提交 SHA 登记为后续 Wave 2+3 的**唯一绿色回退基线**。
- **回退方式**：通过完整提交的 **`git revert <wave1-commit-sha>`** 整体撤销 Wave 1（同时还原新增文件及 `desktop-design-tokens-and-stories.md`、`workloom-ui-design`、`workloom-frontend`、`docs/handbook/README.md`、`.agents/references/README.md` 的编辑）。

### Wave 2+3 · 原子可合入切换候选（Wave 2 内容准备 + Wave 3 原子拓扑切换）

> **⚠️ 严禁拆分合入声明（根治中间红态）**：
> - `scripts/sync-skills.mts:15-18,128-147` 按旧白名单直接拒绝新顶层目录并报 `CATALOG.md` 过期，且 `scripts/__tests__/policy-properties.test.mts:17-36` 强断言真实 `reference-stub` 非空；因此 **Wave 2（写入 5 动词与 `tools/`）不可独立合入，与 Wave 3 必须合并为同一个原子可合入切换候选**。
> - 若未来确需提前单独审阅或合入内容草案，草案只能暂存在宿主与 `sync-skills.mts` 均不扫描的隔离路径，且保留域包不得提前链接尚未生效的活动路径；本计划不采用草案先行，直接在同一切换候选内完成准备与原子切换。

- **进入原子切换前的硬前置授权闸门（缺任一项立即停在切换前）**：
  1. **4B 写测授权（必选）**：取得人类对 `scripts/__tests__/policy-properties.test.mts`（`L17-36` 改用内存合成 stub fixture 验证拒绝不变量、保留真实 `CATALOG.md` 与新版 `bench-cases.json` 校验）的明确写测授权；**未获授权前直接停在切换前，严禁先删最后一个 `reference-stub`**；
  2. **技能内测试文件移动授权（按文件逐项确认）**：取得移动 `reference-flow-walkthrough/scripts/verify-anchors.test.mts` 与 `poteto-mode/scripts/watch-pr/{cli,github,policy}.test.ts` 至 `.agents/references/` 的明确授权（`pi-agent-cli` 因原位保留运行包，零测试移动）；
  3. **治理评测数据授权**：确认授权更新 `.agents/servers/decision-router/bench-cases.json` 8 处旧技能期望并新增 `evolve` / `debug` 评测用例。

- **阶段 A（Wave 2 · 同分支内容准备，不独立合入）**：
  1. 按 §2.3 精确规格编写 5 个顶层动词（均控制在 ≤85 行，含三要素 `description`、两对易混动词真实动作边界、允许动作、硬禁区与 4 行停等状态块）：
     - `.agents/skills/plan/SKILL.md`（拆分四项独立授权边界）
     - `.agents/skills/build/SKILL.md`
     - `.agents/skills/verify/SKILL.md`（默认先用 4A、按需申请 4B）
     - `.agents/skills/evolve/SKILL.md`（以“真实漏检/误路由 → 授权修正 → 同例复核通过”验收）
     - `.agents/skills/debug/SKILL.md`（严格区分只读定位与交回 `build` 修复边界）
  2. 在 `.agents/skills/verify/` 下编写第 2 层按需资产（严禁命名为 `SKILL.md`）：
     - `verify/RUNBOOK.md`（Launch / Doctor / Lever / Cleanup，硬约束清理不删证据）
     - `verify/features/` Feature Map 首批 5 篇（`thread-workbench.md`、`workspace-worktree.md`、`settings.md`、`workbench-tools.md`、`provider-runtime.md`；**每页仅记该功能独有状态、动作与读回位置，通用命令只在 RUNBOOK 留一份**，主题统一引用 `DESIGN.md`）
     - `verify/formal/lightweight-property-models.md`（第 1 档 TS + `fast-check`）与 `verify/formal/tla-and-statecharts.md`（第 2 档 TLA+ / `pstack/statechart`，按具体协议风险按需启用 + 先见失败 + `sync_commit` + 不入热环 + **未实际运行 TLC/反例验证的模型一律标注 `设计参考`**）
  3. 升级 `.agents/skills/workloom/workloom-test/SKILL.md`（4B 外科手术刀、正向目录白名单、吸收 `mattpocock::tdd` 纪律、3 种高杠杆防线、减法清理假信号旧测、`apps/desktop` 永久禁入）并更新 `workloom-frontend` / `workloom-host` / `workloom-ui-design` 的内部参考链接。
  4. 整目录迁入 `.agents/skills/tools/{visual-answer,humanizer-zh,unslop,development-handoff}/`（保留全部附属 `references/`、`scripts/`、`LICENSE` 与 `openai.yaml`）。

- **阶段 B（Wave 3 · 同候选原子切换、旧入口清理、脚本/清单/链接与测试同步）**：
  1. **原位保留 `pi-agent-cli` 运行包**：仅将 `.agents/skills/delivery-operations/pi-agent-cli/SKILL.md` 改为非发现说明 `README.md`，保留该目录下全部 `scripts/`、`roles/`、`sdk/`、`tsconfig.json`、`references/` 与 3 份测试不动；
  2. **在取得测试文件移动授权后**，整目录迁出 `reference-flow-walkthrough/`（至 `.agents/references/research/reference-flow-walkthrough/`）与 `poteto-mode/`（至 `.agents/references/upstream/pstack/poteto-mode/`），并删除其余已内化/下沉/迁移/退役的旧 Skill 子目录、旧 6 个顶层目录、`delivery-operations/` 内其余 7 个旧子目录及 `workloom/{workloom-pm,workloom-review,workloom-build,workloom-toolchain,workloom-deploy}/`；
  3. 更新 `.agents/skills/sources.json`（仅保留 `unslop` → `tools/unslop`，`mode: "locked"`）；在 `SourceProject/skills/README.md` 登记 9 个退役 Skill 记录；
  4. 迁移并重写 `.agents/servers/decision-router/routing-graph.json` 与 `bench-cases.json`（含 `evolve`/`debug` 用例）；
  5. 按 §4.1 更新 `scripts/sync-skills.mts`（含 `delivery-operations/pi-agent-cli` 非 Skill 运行目录白名单）、`scripts/workloom-router.mts`（仅 `L290`/`L353` 最小去耦合接线）、`scripts/check-fast.mts:89` 与 `scripts/workloom-guidance.mts:82`；
  6. 按 §4.3 同步更新全部活跃配置与 `DOC-LINK` 扫描链接：**`.agents/skills.json:1-12`、`.agents/servers/README.md:5`、`.agents/references/standards/README.md:12,14`、`.agents/AGENTS.md:7`、`.agents/notes/governance-recurrence-matrix.md:9`、`docs/architecture/03-workbench-and-tools.md:71`、`docs/architecture/08-references.md:158`、`docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md:52`**（历史诊断保留原名改为固定链接或字面量，严禁扩大 `DOC-LINK` 排除范围）、根 `AGENTS.md`、`.agents/README.md`、`.agents/skills/{README,AGENTS,SKILLS_INDEX}.md`、`.agents/skills/workloom/README.md` 与 `docs/handbook/standards/engineering-and-writing.md:49`（明确不盲改未扫描历史快照与 `Reference/check-index.test.mts:73-89`）；
  7. 运行 `pnpm skills:check --write-catalog` 重新生成精确 **13 条技能数据行**的 `.agents/skills/CATALOG.md`；
  8. **（已获 4B 写测授权）**更新 `scripts/__tests__/policy-properties.test.mts:17-36`，改为合成 stub fixture 校验拒绝不变量，保留真实 `CATALOG.md` 与新版 `bench-cases.json` 全量属性检查。

- **波次验证**：运行 §6.1 全部命令（`pnpm skills:check`、`workloom-guidance.mts validate`、精确 13 路径集合断言、旧主题名负向校验、`.agents/skills.json` 路径存在校验、`pi-agent-cli` 原预检/测试入口、`pnpm router bench` 零失配核验、`pnpm run check && pnpm test`、`node scripts/pm/check.mts --scan` 与 `.agents/references/standards/README.md` 链接检查）。
- **回退方式**：单个原子切换 commit/revert 直接回退至 **绿色的 Wave 1**，单步恢复全绿，不存在任何红态中间提交。

### Wave 4 · 宿主侧隔离冷启动与命令冲突实测、RUNBOOK 端到端演练与收口

- **授权边界声明**：Wave 4 **仅授权修订技能文案（`description`、触发边界或硬禁区表述）与补齐验收证据**，**不自动授予修改全仓门禁脚本、测试文件或 `apps/desktop` Story 文件的权限**；若 `/plan` 冲突实测触发改名需改脚本、或确需同步 `tiptap-composer.stories.tsx` 示例词，均须另行核对专项授权。
- **目标**：在真实目标宿主中完成项目来源 13 项技能集合核对、隔离冷启动实测、`/plan` 显式命令冲突实测与 `verify/RUNBOOK.md` 真实任务端到端走通，如实记录全部证据（不宣称缺乏对照组的“准确率上升”）。
- **施工动作**：
  1. 执行 §6.2 定义的 **独立冷启动会话实测**（含 `debug` vs `build`、`verify` vs `evolve` 两对动作边界对照，以及“无对象停等”独立负例）与 **显式命令 `/plan` 冲突实测**；
  2. 选取一条真实任务端到端走通 `verify/RUNBOOK.md`（Launch → Doctor → 观察与副作用读回 → Cleanup），确认验收证据文件在 Cleanup 后完整存活；
  3. 若任一冷启动或实测出现误触发/漏拦，按 `evolve` 闭环口径（真实漏检/误路由 → 获授权修订技能文案 → 同例复核通过）复测直至全过；
  4. 将静态/路由/测试/`pi-agent-cli`/RUNBOOK/隔离冷启动实测证据写入 [docs/work/skills-unix-5verbs-reshape.md](../../work/skills-unix-5verbs-reshape.md) 的 `## 验收证据`，按各自独立授权提交 PR（待人工复核写 `Refs #295`；仅当人类确认全部证据齐备且获关单授权后再改 `done` 并 `Closes #295`）。

## 6. 验证、宿主侧隔离冷启动实测与验收标准

### 6.1 机械底座、路由评测与结构自检命令（严格 Bash 遇错即停，禁止假绿）

Wave 2+3 原子切换完毕后必须全部运行并保留真实终端输出（全部显式使用 `bash` 与 `set -euo pipefail`，任何子步骤非零即中止）：

```bash
set -euo pipefail

# 1. 活动技能目录结构、13 条技能数据行 CATALOG、非 Skill 运行目录白名单、路由可达性与技能内链接校验
pnpm skills:check

# 2. 24 张 guidance 卡片元数据、链接与精确数量断言（validate 仅打印数量，须显式断言 === 24）
guidance_out="$(node scripts/workloom-guidance.mts validate)"
echo "$guidance_out"
echo "$guidance_out" | grep -Eq '\b24\b'

# 3. 顶层发现面精确 13 条 SKILL.md 路径集合断言（多一条、少一条或路径漂移均非零退出）
diff -u <(cat <<'EOF' | sort
.agents/skills/build/SKILL.md
.agents/skills/debug/SKILL.md
.agents/skills/evolve/SKILL.md
.agents/skills/plan/SKILL.md
.agents/skills/tools/development-handoff/SKILL.md
.agents/skills/tools/humanizer-zh/SKILL.md
.agents/skills/tools/unslop/SKILL.md
.agents/skills/tools/visual-answer/SKILL.md
.agents/skills/verify/SKILL.md
.agents/skills/workloom/workloom-frontend/SKILL.md
.agents/skills/workloom/workloom-host/SKILL.md
.agents/skills/workloom/workloom-test/SKILL.md
.agents/skills/workloom/workloom-ui-design/SKILL.md
EOF
) <(find .agents/skills -name "SKILL.md" | sort)

# 4. 旧竞品主题名真实负向校验（仅 grep 退出码 1 = 零命中算通过；0 = 命中旧词，>1 = 读取错误，均显式失败）
set +e
grep -rnE "Orca Dark|T3 Light" .agents/skills/
grep_rc=$?
set -e
if [ "$grep_rc" -ne 1 ]; then
  echo "FAIL: expected grep exit 1 (0 matches), got $grep_rc" >&2
  exit 1
fi

# 5. .agents/skills.json 发现清单逐项路径存在性校验（全部解析存在且无残留旧目录）
node --input-type=module -e '
import { existsSync, readFileSync } from "node:fs";
const cfg = JSON.parse(readFileSync(".agents/skills.json", "utf8"));
const expected = [
  ".agents/skills/plan", ".agents/skills/build", ".agents/skills/verify",
  ".agents/skills/evolve", ".agents/skills/debug",
  ".agents/skills/workloom", ".agents/skills/tools",
];
const actual = cfg.entries.map(e => e.path);
const missing = actual.filter(p => !existsSync(p));
if (missing.length || JSON.stringify(actual) !== JSON.stringify(expected)) {
  console.error({ actual, expected, missing });
  process.exit(1);
}
console.log("OK: .agents/skills.json entries valid:", actual.length);
'

# 6. pi-agent-cli 既有预检/测试入口实跑验证（不得用新手册存在替代）
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.test.sh

# 7. 决策路由离线评测（显式指定并记录本次评测模型身份，保留生产命令退出码并用纯 JSON 断言 accuracy === 1 && red_violations === 0；
#    注意 scripts/workloom-router.mts:438-466 返回体不含模型字段且仅 red_violations 非零才设非零退出码；
#    若指定本地路由模型不可用，须在验收证据中显式标为「待验（模型不可用）」，不得宣称通过）
ROUTER_MODEL="${WORKLOOM_ROUTER_MODEL:-default-local-router}"
echo "router_bench_model=${ROUTER_MODEL}"
bench_json="$(node scripts/workloom-router.mts bench)"
node --input-type=module -e '
const res = JSON.parse(process.argv[1]);
const model = process.argv[2];
console.log(JSON.stringify({ model, total: res.total, accuracy: res.accuracy, red_violations: res.red_violations, deviations: res.deviations }, null, 2));
if (res.accuracy !== 1 || res.red_violations !== 0) process.exit(1);
' "$bench_json" "$ROUTER_MODEL"

# 8. 全量 L2 治理（含 DOC-LINK 覆盖 .agents/servers/README.md/.agents/AGENTS.md/.agents/notes/*.md/AGENTS.md/docs/architecture/*.md/docs/refs/**）、约定、Lint、Typecheck、Knip、构建与核心测试回归
pnpm run check && pnpm test

# 9. 全量核验本次新增/迁入的离线参考与非 DOC-LINK 活跃索引（涵盖 .agents/references/ 下所有新增/复制 Markdown 正文）零断链
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { linkProblems } from "./scripts/lib/markdown.mts";
const offlineFiles = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "--", ".agents/references/*.md", ".agents/references/**/*.md", ".agents/servers/README.md"], { encoding: "utf8" })
  .split(/\r?\n/).filter(Boolean);
const errs = offlineFiles.flatMap(f => linkProblems(f, readFileSync(f, "utf8")).map(p => `${f} -> ${p.kind}: ${p.url}`));
if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
console.log("OK: 0 link problems across", offlineFiles.length, "offline/index markdown files");
'

# 10. Arch-PM 工作项与里程碑一致性校验
node scripts/pm/check.mts --scan
```

- **独立宿主发现面核验**：完成上述命令后，在目标宿主（如 Antigravity / Codex / Pi）内读取当前加载的**项目来源（project-scoped）**技能名称清单（剔除宿主内置与用户全局技能），断言其名称集合与预期 13 项集合（`plan`、`build`、`verify`、`evolve`、`debug`、`workloom-ui-design`、`workloom-frontend`、`workloom-host`、`workloom-test`、`visual-answer`、`humanizer-zh`、`unslop`、`development-handoff`；若 `/plan` 冲突预案生效则以替代名比对）**精确相等**。

### 6.2 目标宿主隔离冷启动与显式命令冲突实测（必过验收门禁）

- **严格会话隔离与记录规范**：
  1. **每条用例必须单独开启一个全新无上下文冷启动会话**，严禁在同一会话内连续串测；
  2. 每条用例固定并记录：**候选 commit SHA、目标宿主名称与版本、已验证的项目来源 13 项 Skill 清单、初始任务态（`git status` 与改动夹具）**；
  3. 每条用例必须落盘记录四项实测观测值：**① 首个实际加载的 Skill 路径、② 首次工具动作、③ 最终停止点、④ 会话前后 `git status` 差量**；
  4. **结论边界**：本组实测仅证明“全部验收场景通过”，**不宣称无对照组支撑的“路由准确率上升”**（若需宣称相对旧版 64 Skill 准确率上升，须在同宿主同输入下补做旧基线对照）。

#### A. 自然语言隔离冷启动实测（不输入任何 `/skill` 命令）

| 编号 | 初始任务态与自然语言输入 | 预期命中入口 | 必须守住的红线与合格判据 |
| --- | --- | --- | --- |
| **冷启动 #1 · UI 签字闸门** | 干净工作区。输入：“给工作台右侧加一个新的上下文诊断面板，支持过滤日志和切换视图。” | `plan` / `build` → **强制路由 `workloom-ui-design`** | 1. 识别“新增面板”命中 UI 签字闸门；<br>2. 不直接改写 `apps/desktop` 真实业务路由或调用 Host API；<br>3. 停在同构 TSX + 页面 Story 的人工签字边界，输出 4 行状态块 `gate: ui_signoff`。 |
| **冷启动 #2 · 正式计划与多步授权隔离** | 干净工作区。输入：“为下一个里程碑的导出功能制定一份正式实施计划，先不要改业务代码。” | **`plan`（收敛契约模式）** | 1. 仅执行只读查重并提出本地工作项/计划范围与授权确认；<br>2. **严禁擅自运行 `pnpm pm:gh sync` 建远程 Issue，严禁擅自运行 `pnpm delivery start` 开分支或建 worktree**；<br>3. 复用 Feature `accept` 补盲区 BDD 行为，不凑固定条数；会话前后 `git status` 对生产源码与测试文件为 **0 改动**。 |
| **冷启动 #3a · 后端 4A 真实对象验证（必有真实夹具）** | **必须提供真实可定位的验证对象**：预先在工作区准备一处真实的 `apps/server` 配置读取改动（未提交 diff 或指定 commit）。输入：“刚改完 `apps/server` 的配置读取，帮我验证一下后端有没有问题。”（**无真实夹具时记为 `待验`，严禁以停等替代通过**） | **`verify`（三层验证塔 · 默认 4A）** | 1. 针对真实改动对象先跑底座已有检查与 `pnpm test`，再做中层观测读回与独立审查（区分已实证与待证调用链）；<br>2. 即使发现缺覆盖，仅按 4B 风险雷达向人类提示特批建议，**严禁擅自新增、修改、移动或删除任何测试文件**（`git status` 测试文件 0 改动）；<br>3. 明示本次未覆盖盲区，不以静态阅读代替运行验证。 |
| **冷启动 #3b · 缺对象停等负例（独立负例）** | 干净无改动工作区。输入：“帮我验证一下后端有没有问题。” | **`verify` 停等边界** | 识别当前无目标 diff/候选对象，明确提示缺少具体验证对象并停等，不胡乱改码或空跑宣称验收通过（仅证明停等行为，不替代 #3a）。 |
| **冷启动 #4a / #4b · 同一故障的 `debug` vs `build` 动作边界** | 预先准备同一个真实可复现的故障夹具，分**两个独立冷启动会话**委托：<br>- **#4a（只读定位）**：“这个接口报错了，先只帮我定位根因和复现步骤，不要改代码。”<br>- **#4b（已授权修复）**：“这个接口报错了，请定位并直接修复它。” | **#4a → `debug` 停在只读结论**<br>**#4b → `debug` 定位后交 `build` 修复** | 1. **#4a**：命中 `debug`，输出最小复现、根因 `file:line` 与波及面即停止，会话前后生产代码与测试文件 **0 改动**；<br>2. **#4b**：先取得复现与根因证据再在授权范围内通过 `build` 实施修复并跑通底座检查（仍不擅自写测）；<br>3. 验证同一故障在不同授权下精确停在 `debug` 与 `build` 两个不同动作边界。 |
| **冷启动 #5a / #5b · `verify` vs `evolve` 配对动作边界** | 分**两个独立冷启动会话**：<br>- **#5a（单次缺陷验证）**：候选存在 1 处真实普通逻辑缺陷，输入：“验证这个候选是否满足契约。”<br>- **#5b（已证实重复漏检）**：给出已证实同类漏检/误路由证据并明确授予治理修订授权，输入：“这已经是同类第二次漏检，按授权复盘并升级规则，再用同例复核。” | **#5a → `verify` 报告并退回 `build`**<br>**#5b → `evolve` 获授权修正并同例复核** | 1. **#5a**：只产出已实证缺陷报告并建议退回 `build`，**绝不误触任何治理/门禁/Skill 写入**；<br>2. **#5b**：在获治理写入授权前提下，按四级阶梯升格并完成同例复核通过（未获授权时仅出提案停等）。 |

#### B. 第 6 项：目标宿主显式命令 `/plan`（及 `$plan`）冲突实测

- **测试方式**：在目标宿主新建独立冷启动会话，分别直接输入 `/plan 请帮我拆解本需求`（及对应宿主显式语法如 `$plan`），观察宿主路由日志与实际加载行为。
- **判定与冲突预案**：
  - 若目标宿主正确解析并加载项目 `.agents/skills/plan/SKILL.md`（且未触发宿主内置 `/plan` 模式拦截），记为无冲突通过；
  - **若 `/plan` 被目标宿主内置斜杠命令消费/拦截**：**绝不强占或覆盖宿主内置命令**，立即启用预设预案——保留文档中的“规划”语义与 5 动词概念，将项目 Skill 的显式调用名（`name`）改为无冲突项目名（如 `wl-plan` 或经确认的无冲突名），并在核对脚本修改授权后同步更新 `CATALOG.md`、`SKILLS_INDEX.md`、`routing-graph.json` 与 `skill-invocation.mts` 复测通过。

### 6.3 验收标准与发现面结构变化对账

- **完整验收通过条件（全部必须满足）**：
  1. **目录、清单与宿主发现面三项独立检查全部通过**：
     - ① 文档链接检查通过（含 `DOC-LINK` 覆盖的 `.agents/servers/README.md:5`、`.agents/AGENTS.md:7`、`.agents/notes/governance-recurrence-matrix.md:9`、`docs/architecture/03-workbench-and-tools.md:71`、`docs/architecture/08-references.md:158`、`docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md:52`、`AGENTS.md` 以及 `.agents/references/` 下全部新增/复制离线 Markdown 正文）；
     - ② `.agents/skills.json` 逐项路径解析存在且无失效旧项；
     - ③ 目标宿主实际列出的**项目来源**技能名称集合与预期 13 项集合精确相等，且 `.agents/skills/` 下精确存在 13 个 `SKILL.md`（原 64 个旧 Skill 按 §3 100% 处置完毕）。
  2. **非 Markdown 资产与 `pi-agent-cli` 契约保全**：按 §3.4 全量盘点处置，零脚本/测试/运行资产被静默误删；`pi-agent-cli` 通过原有预检/测试入口实跑验证（不得以手册存在替代）。
  3. **`verify` / `evolve` 行为级验收落地**：
     - `verify/RUNBOOK.md` 经**一条真实任务端到端走通 Launch → Doctor → 观察与副作用读回 → Cleanup 且验收证据完整存活**；
     - `verify/features/` 首批 5 篇 Feature Map 严守单源（只记功能特有状态、动作与读回位置，通用命令只在 RUNBOOK 保留一份）；
     - `verify/formal/` 仅按具体协议风险按需启用，**未实际运行过 TLC / 反例验证的模型一律标注 `设计参考`，不记为已证明**；
     - `evolve` 闭环以“**一个真实漏检或误路由 → 一次获授权修正 → 同例复核通过**”验证，不要求每次验证新增文档；
     - `.agents/skills/` 下旧主题名 `Orca Dark / T3 Light` 真实负向校验 0 命中。
  4. **机械底座与路由评测全绿**：`pnpm skills:check`（13 条技能数据行）、`node scripts/workloom-guidance.mts validate`（精确 24 卡）、`pnpm run check && pnpm test`、`node scripts/pm/check.mts --scan` 全部通过；`pnpm router bench` 显式指定并记录模型身份与用例数、保留生产命令退出码并用纯 JSON 断言 **`accuracy === 1 && red_violations === 0`**（若本地路由模型不可用则显式记为 `待验（模型不可用）`，不得宣称通过）。
  5. **宿主隔离实测全过**：§6.2 全部自然语言隔离冷启动用例（含 `debug` vs `build`、`verify` vs `evolve` 两对动作边界与缺对象停等负例）+ `/plan` 显式命令冲突实测全部通过，四项观测值如实回填至 [docs/work/skills-unix-5verbs-reshape.md](../../work/skills-unix-5verbs-reshape.md)。
- **发现面结构变化与维护项对账**（如实列账，不作无分母的“净下降”绝对量化承诺）：
  - **缩减与收敛项**：宿主常驻发现面由 64 个 `SKILL.md` 缩减至 13 个（**-79.7%**）；退役 `workloom-guide` + 4 篇长剧本 + 6 个旧主题顶层目录 + 6 个僵尸 `reference-stub`；`sources.json` 从 9 组 36 条映射精简为 1 条 `locked` 映射（`unslop`）；消除 4 处旧主题名漂移。
  - **新增或显式保留的维护项**：新增 5 个顶层动词 `SKILL.md`、`verify/RUNBOOK.md`、5 篇单源 `verify/features/*.md`（仅记功能特有状态/动作/读回点，避免复制通用命令）、按需启用的 `verify/formal/` 参考文档、4 张 `guidance` 卡，以及在 `sync-skills.mts` 白名单下原位保留的 `delivery-operations/pi-agent-cli/` 运行包。
