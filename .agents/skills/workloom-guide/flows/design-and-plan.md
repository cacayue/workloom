# 流 1（方案设计）与流 2（计划拆分与可视化）
> 本剧本供 [workloom-guide](../SKILL.md) 按需加载。选中目标 Skill 后，**必须先读取其 `SKILL.md` 原文再执行**。
> 使用所有 `mattpocock::*` 技能前先读 [Matt Pocock Workloom 适配](../../thinking-and-planning/mattpocock-adapter.md)。

## 流 1：方案设计（摸底 → 头脑风暴 → 骨架完善 → 细节定稿）

### 1.1 现状摸底（上下文清楚时可直接跳过）
- **查本仓实现与分层落点** → [pstack::how](../../architecture-and-engineering/how/SKILL.md)
- 查历史决策理由，提示 [pstack::why](../../architecture-and-engineering/why/SKILL.md)；审视现有边界，提示 [mattpocock::improve-codebase-architecture](../../architecture-and-engineering/improve-codebase-architecture/SKILL.md) 做只读体检。
- **证据薄弱、避免凭印象拍脑袋** → [qiushi::investigation-first](../../thinking-and-planning/investigation-first/SKILL.md)
- **查外部一手文档 / API** → [mattpocock::research](../../thinking-and-planning/research/SKILL.md)（查外部仓库先遵守 `Reference/AGENTS.md`）
- **追踪 `Reference/` 源码链路并落档** → [architecture::reference-flow-walkthrough](../../architecture-and-engineering/reference-flow-walkthrough/SKILL.md)

**多 Agent / 多 CLI 并行分析判断（自动评估、授权后派发）**：
- **与 `wayfinder` 正交判定**：是否开决策地图看“是否跨会话且前一步答案会改变后续方向”；是否提议并行分析看“是否存在 2+ 条互不阻塞的只读证据链（如跨前端/Host/协议同步取证），或高风险方案需要不同模型/CLI 交叉核验”。单次闭环的独立复核直接走并行分析，不强套 `wayfinder`；处于 `wayfinder` 地图中时，仅对前沿上互不阻塞的 `wayfinder:research` 票提议并行调研。
- **自动判断 ≠ 自动派发**：命中并行条件时，先在当前回复给出紧凑的**派发草案**（子问题分工、统一代码基线、建议视角及宿主可用执行入口、统一返回格式：`结论 + 证据/代码位置 + 未验证项`），明确等待派发授权后再执行。
- **集中决策护栏**：只对只读查证、源码追踪或独立挑刺提议并行；严禁并行需要人拍板的 `grilling` 决策，避免重复追问或结论打架。主 Agent 始终负责回收证据、核对冲突并集中与用户拍板。具体执行入口按当前宿主实时能力落位（原生子 Agent、T3 `delegate_task` 或已配置外部 CLI），规则不写死特定 CLI。

### 1.2 初步头脑风暴与边界收敛
- **多目标互相牵制、找不到主要矛盾**（先破局再细聊）：
  - 拆矛盾、抓主矛盾 → [qiushi::contradiction-analysis](../../thinking-and-planning/contradiction-analysis/SKILL.md)
  - 多目标权衡定底线 → [qiushi::overall-planning](../../thinking-and-planning/overall-planning/SKILL.md)
- **逐轮拷问收敛设计树 + 同步硬化领域语言**（主力入口）：
  - 主流程：[mattpocock::grill-with-docs](../../thinking-and-planning/grill-with-docs/SKILL.md)
  - 底层追问引擎：[mattpocock::grilling](../../thinking-and-planning/grilling/SKILL.md)（按设计树前沿分轮提问、每题附推荐答案、事实自查、决策留人）
  - 领域概念与边界纪律：[mattpocock::domain-modeling](../../thinking-and-planning/domain-modeling/SKILL.md)
    - 术语统一落 [docs/product/glossary.md](../../../../docs/product/glossary.md) 或所属架构正文；
    - 跨任务 ADR 严格满足三条件（难逆转 + 脱离上下文意外 + 真实取舍）后落 [docs/decisions/](../../../../docs/decisions/README.md)；
    - 讨论阶段默认不落盘，写入前先确认 Issue 授权。
- **跨流回环**：在拆票或编码阶段若发现隐藏分支未拍板，随时回环到 `grill-with-docs` 收敛后再继续。

**原型验证（按需）**：追问仍无法区分方案（如状态机手感、UI 交互形态）时，只选一个待决问题，可调用 [mattpocock::prototype](../../thinking-and-planning/prototype/SKILL.md) 制作最小丢弃型原型验证，优先运行已有入口。需新建原型文件时，先核对 Issue 覆盖范围与写入授权，不自动推送丢弃分支。把证据和取舍带回设计讨论，获授权后再更新原设计。原型证据不计作生产验收。

### 1.3 骨架完善（类型、模块边界、数据与界面形状）
- 涉及旧路径退役、重复归属、回退清理或持久化边界时，先运行 `pnpm guidance retrieve retirement-and-fallback-boundaries,data-destruction-guard` 做只读分级。读卡不授予破坏性操作权限。
- 涉及跨进程通信、异步队列或事件流、多执行器路由、重试幂等、大载荷传输或长程人工审批编排时，先运行 `pnpm guidance retrieve integration-pattern-selection`。
- **二选一，不叠跑**：定类型与签名选 [pstack::architect](../../architecture-and-engineering/architect/SKILL.md)；分析深模块与接缝选 [mattpocock::codebase-design](../../architecture-and-engineering/codebase-design/SKILL.md)。
- **正交叠加（按需 0~2 个）**：
  - 领域概念复核 → [mattpocock::domain-modeling](../../thinking-and-planning/domain-modeling/SKILL.md)
  - REST 接口 / 数据迁移 → [ecc::api-design](../../architecture-and-engineering/api-design/SKILL.md) / [ecc::database-migrations](../../architecture-and-engineering/database-migrations/SKILL.md)
  - 视觉方向未定 → 按 [ADR 0005](../../../../docs/decisions/0005-code-as-canvas.md) 用一次性草图区分方案，不作为签字稿。
  - 架构/状态机/数据流图解 → [visual-answer](../../thinking-and-planning/visual-answer/SKILL.md)

### 1.4 填充细节与定稿挑刺
获建单与落盘授权后，绑定 Issue → `pnpm delivery start` → 按[宿主能力映射](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)进入工作树，再写 ADR 或任务工作包（`PLAN.md` 及按需伴随文档）。
- 写 ADR 前查活跃 worktree 与未合入分支，避免撞号；修订旧 ADR 时补双向反链。按需运行 `pnpm guidance retrieve truth-sync-and-adr-hygiene`，同步核对 `docs/product/glossary.md` 与受影响架构正文。
- **收敛讨论为结构化方案**：[mattpocock::to-spec](../../thinking-and-planning/to-spec/SKILL.md)
  - 跨会话的大需求若路线仍不明，先收敛下方的[阻塞决策清单与跨会话探索（Wayfinder）](#阻塞决策清单与跨会话探索wayfinder)，暂不定规格。
  - 讨论默认留在对话。普通切片只用 Issue；复杂任务获授权后，按 [docs/plans/README.md](../../../../docs/plans/README.md) 在 `docs/plans/active/YYYY-MM-DD-issue-N-<topic>/` 落盘，直接从模板复制起稿：
    - `PLAN.md`（必选，[模板](../../../../docs/plans/_templates/PLAN.md)）：目标、执行切片、验证与验收；
    - `options.md`（按需，[模板](../../../../docs/plans/_templates/options.md)）：方案对比、权衡矩阵与取舍结论；
    - `design.md`（按需，[模板](../../../../docs/plans/_templates/design.md)）：架构边界、接口契约、数据流与状态机；
    - `analysis.md`（按需，[模板](../../../../docs/plans/_templates/analysis.md)）：现状摸底、原理分析与代码解析。
    - 外部源码导读归 `Reference/catalog/`；拍板后提炼回正式架构/ADR 正文，合入后整包归档至 `docs/plans/archive/`。
- **高风险或有争议方案对抗挑刺**（可选；需派发授权）：[pstack::interrogate](../../quality-and-rigor/interrogate/SKILL.md)

### 前端新功能：从 Plan 交给 UI

流 1 交付业务规格与状态矩阵，说明每个状态的入口、可用操作与预期结果。新页面、新面板、复杂弹窗或布局重构由 [workloom-ui-design](../../workloom/workloom-ui-design/SKILL.md) 生成同构 TSX 与页面 Story。等人类在离线包或 Storybook 审查签字后，再由 [流 3 · Dev](execute-and-review.md) 接线。仅改既有文案、间距且不改变结构、交互或状态时，可跳过 UI 直接进 Dev。

## 流 2：计划拆分与可视化（拆票 → 依赖图 → 上下文切换）

### 阻塞决策清单与跨会话探索（Wayfinder）

跨会话的大需求若路线未明，按规模二选一，路线明确后才进入 `to-spec` 或 `to-tickets`，不把猜测写成依赖边：

- **轻量清单（默认）**：先列出会改变后续方向的未决问题，每次解决一个；默认在对话交付清单，获写入授权后再更新对应任务工作包（如 `PLAN.md` / `options.md`）。
- **跨会话决策地图**：用户要推进设计、预计一次会话谈不完，且前一个未决问题的答案会改变后续选择时，Guide 直接选用 [mattpocock::wayfinder](../../thinking-and-planning/wayfinder/SKILL.md)，无需用户再次点名。先读技能原文和 [Workloom 适配](../../thinking-and-planning/mattpocock-adapter.md#wayfinding-与-prototype-适配)，在对话中确认目标、梳理依赖、给出地图草案。用户只是问路时只推荐，不开图。写文件、建单、认领、回写、关单或派发仍须相应授权；地图清空后转回 `to-spec` → `to-tickets`。

### 2.1 垂直切片拆票与依赖边

常规垂直切片优先独立建 Issue，挂体验 Milestone、对应的 `track:foundation` 或 `track:flow` 及 `close_policy`。不把 Story 堆进长期计划；仅宽重构、复杂迁移或跨面治理建短命 `PLAN.md`。

突发扩展按影响分流：A · 阻塞 Bug 获授权即开同里程碑小单；B · 独立基建或重构开 `track:foundation` Task，按授权合完即关；C · 非阻塞延伸项入 [TODOS.md](../../../../TODOS.md)，不扩容老单。仅在主仓 `milestone/<id>` 集成或收口时运行 `pnpm progress:sync`。
- **主流程**：[mattpocock::to-tickets](../../thinking-and-planning/to-tickets/SKILL.md)（拆为可独立验收的垂直切片，显式声明阻塞依赖）
- **Workloom 门禁**：
  - 默认**先在对话呈现拆分建议**；
  - 取得建单授权后，经 [github-issue-first-delivery](../../delivery-operations/github-issue-first-delivery/SKILL.md) 与 [gh](../../delivery-operations/gh/SKILL.md) 建单/挂父子关系；
  - 切片涉及删旧路径、schema/迁移或持久化清理时，运行 `pnpm guidance retrieve retirement-and-fallback-boundaries,data-destruction-guard`，逐项注明所属类别和撤旧条件；此步仅作规划；
  - 获计划写入授权后，按 [docs/plans/README.md](../../../../docs/plans/README.md) 落盘，不与 Issue 维护两套状态。

### 2.2 呈现可视化（推荐同轮叠加或紧接执行）
- **表达挂件**：[visual-answer](../../thinking-and-planning/visual-answer/SKILL.md)
- 输出清晰的 **任务依赖 DAG / 并行窗口 / 里程碑与风险图**（HTML 交互图或 Mermaid），让每张票的先后关系与验收口径一眼可读。

### 2.3 阶段边界决策树

先确认下一步已获授权，再按顺序选第一个适用分支：

1. **依赖本轮原始推理，且上下文放得下**：留在当前会话。
2. **下一项完整交付自足，与旧上下文无关**：换干净会话。
3. **换人、换目录或换宿主**：复用 [development-handoff](../../delivery-operations/development-handoff/SKILL.md)，交代范围、坐标和证据。
4. **独立的窄子任务**：仅在允许派发时分出，否则不派发。
5. **同一任务仍需部分上下文，但空间不足**：按下一阶段目标做 `/compact`，保留已定决策、例外和证据位置。

选会话方式不改变交付物或授权。进入实现时走 [流 3](execute-and-review.md)；前端新功能先取得 UI 签字。

## 2.4 多后台子 Agent 并行切片（Mode B）

只派发文件零交集且 `blockedBy: None` 的切片。主仓统一更新 `PROGRESS.md` 与计划索引。以当前 `milestone/<id>` 为起点，按[宿主能力映射](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)绑定独立工作树，不嵌套创建 checkout；纯 CLI 才用 `.worktrees/`。各工作区先保存未提交的 `PLAN.md`，经人工审定并授权后实施。
