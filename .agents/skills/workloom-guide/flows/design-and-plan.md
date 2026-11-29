# 流 1（方案设计）与流 2（计划拆分与可视化）

> 本剧本供 [workloom-guide](../SKILL.md) 按需加载。选中目标 Skill 后，**必须先读取其 `SKILL.md` 原文再执行**。
> 使用所有 `mattpocock::*` 技能前先读 [Matt Pocock Workloom 适配](../../thinking-and-planning/mattpocock-adapter.md)。

---

## 流 1：方案设计（摸底 → 头脑风暴 → 骨架完善 → 细节定稿）

### 1.1 现状摸底（上下文清楚时可直接跳过）
- **查本仓实现与分层落点** → [pstack::how](../../architecture-and-engineering/how/SKILL.md)
- **证据薄弱、避免凭印象拍脑袋** → [qiushi::investigation-first](../../thinking-and-planning/investigation-first/SKILL.md)
- **查外部一手文档 / API** → [mattpocock::research](../../thinking-and-planning/research/SKILL.md)（查外部仓库先遵守 `Reference/AGENTS.md`）
- **追踪 `Reference/` 源码链路并落档** → [architecture::reference-flow-walkthrough](../../architecture-and-engineering/reference-flow-walkthrough/SKILL.md)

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

**原型验证（按需）**：追问仍无法区分方案时，只选一个待决问题。用最小可观察验证区分备选，优先运行已有入口。需新建原型时，先核对 Issue 覆盖范围与写入授权。把证据和取舍带回设计讨论，获授权后再更新原设计。原型证据不计作生产验收。

### 1.3 骨架完善（类型、模块边界、数据与界面形状）
- **主流程**：[pstack::architect](../../architecture-and-engineering/architect/SKILL.md)（先定类型、签名与模块骨架，再填实现）
- **正交叠加（按需 0~2 个）**：
  - 深模块与接缝词汇 → [mattpocock::codebase-design](../../architecture-and-engineering/codebase-design/SKILL.md)
  - 领域概念复核 → [mattpocock::domain-modeling](../../thinking-and-planning/domain-modeling/SKILL.md)
  - REST 接口 / 数据迁移 → [ecc::api-design](../../architecture-and-engineering/api-design/SKILL.md) / [ecc::database-migrations](../../architecture-and-engineering/database-migrations/SKILL.md)
  - 设计稿与视觉探索 → [open-pencil](../../frontend-and-design/open-pencil/SKILL.md) / [frontend-design](../../frontend-and-design/frontend-design/SKILL.md)
  - 架构/状态机/数据流图解 → [visual-answer](../../thinking-and-planning/visual-answer/SKILL.md)

### 1.4 填充细节与定稿挑刺

获建单与落盘授权后，绑定 Issue → `pnpm delivery start` → 按[宿主能力映射](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)进入工作树，再写 ADR、PLAN.md 或 proposal.md。
- **收敛讨论为结构化方案**：[mattpocock::to-spec](../../thinking-and-planning/to-spec/SKILL.md)
  - 跨会话的大需求若路线仍不明，先收敛下方的[阻塞决策清单](#阻塞决策清单)，暂不定规格。
  - 讨论稿在对话确认；获得授权落盘时，按 Workloom 规范落到 `docs/work-items/issue-N/proposal.md` 或 [开发实施计划目录](../../../../docs/dev-plan/README.md)（`docs/dev-plan/active/YYYY-MM-DD-issue-N-<topic>/PLAN.md`）。
- **高风险或有争议方案对抗挑刺**（可选；需派发授权）：[pstack::interrogate](../../quality-and-rigor/interrogate/SKILL.md)

---

## 流 2：计划拆分与可视化（拆票 → 依赖图 → 上下文切换）

### 阻塞决策清单

跨会话的大需求若路线未明，先列出会改变后续方向的未决问题，每次解决一个。默认在对话交付清单，获写入授权后再更新原 `proposal.md`。路线明确后才进入 `to-spec` 或 `to-tickets`，不把猜测写成依赖边。

### 2.1 垂直切片拆票与依赖边

常规垂直切片优先独立建 Issue，挂体验 Milestone、对应的 `track:foundation` 或 `track:flow` 及 `close_policy`。不把 Story 堆进长期计划；仅宽重构、复杂迁移或跨面治理建短命 `PLAN.md`。

突发扩展按影响分流：A · 阻塞 Bug 获授权即开同里程碑小单；B · 独立基建或重构开 `track:foundation` Task，按授权合完即关；C · 非阻塞延伸项入 [TODOS.md](../../../../TODOS.md)，不扩容老单。仅在主仓 `milestone/<id>` 集成或收口时运行 `pnpm progress:sync`。
- **主流程**：[mattpocock::to-tickets](../../thinking-and-planning/to-tickets/SKILL.md)（拆为可独立验收的垂直切片，显式声明阻塞依赖）
- **Workloom 门禁**：
  - 默认**先在对话呈现拆分建议**；
  - 取得建单授权后，经 [github-issue-first-delivery](../../delivery-operations/github-issue-first-delivery/SKILL.md) 与 [gh](../../delivery-operations/gh/SKILL.md) 建单/挂父子关系；
  - 获计划写入授权后，按 [docs/dev-plan/README.md](../../../../docs/dev-plan/README.md) 落盘，不与 Issue 维护两套状态。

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

选会话方式不改变交付物或授权。进入实现时走 [流 3](execute-and-review.md)。

## 2.4 多后台子 Agent 并行切片（Mode B）

只派发文件零交集且 `blockedBy: None` 的切片。主仓统一更新 `PROGRESS.md` 与计划索引。以当前 `milestone/<id>` 为起点，按[宿主能力映射](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)绑定独立工作树，不嵌套创建 checkout；纯 CLI 才用 `.worktrees/`。各工作区先保存未提交的 `PLAN.md`，经人工审定并授权后实施。
