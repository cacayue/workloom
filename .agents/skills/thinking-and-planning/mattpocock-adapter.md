# Matt Pocock Skills · Workloom 适配

讨论默认留在对话。普通切片只用 Issue；复杂任务获授权后，按 [任务工作包规范](../../../docs/plans/README.md) 在 `docs/plans/active/YYYY-MM-DD-issue-N-<topic>/` 落盘，直接套用模板起稿：`PLAN.md`（执行切片与验收，[模板](../../../docs/plans/_templates/PLAN.md)）为唯一入口，按需拆出 `options.md`（方案对比，[模板](../../../docs/plans/_templates/options.md)）、`design.md`（架构/接口设计，[模板](../../../docs/plans/_templates/design.md)）、`analysis.md`（原理/现状/代码解析，[模板](../../../docs/plans/_templates/analysis.md)）。外部源码导读归 `Reference/catalog/`；拍板后提炼正式正文，合入后整包归档。

- 术语引用 [产品文档](../../../docs/product/README.md) 或拥有该术语的架构正文。没有专用词汇表时更新所属正文，不另造词汇副本。
- 跨任务的架构选择记录于 [架构决定](../../../docs/decisions/README.md)；局部任务选择留原 Issue。已确认决定按原范围使用。
- 查当前实现时引用实际文件、调用链和验证。建议说明可选项、适用条件和验证动作；缺证据写明缺项，不猜状态。
- 诊断和验收优先复用已有检查或复现入口。按[测试编写边界](../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)，测试文件默认只读；运行已有测试不授予写权。只有任务合同或用户本轮明确授权，才采用 TDD 或新增、修改、删除测试文件。
- 讨论默认不写文件。需持久化时，沿 [文档生命周期](../../../docs/handbook/standards/document-lifecycle.md) 和当前 Issue 授权写回现行来源。使用宿主实际允许的执行方式；方法本身不授权委派。

## Wayfinding 与 Prototype 适配

Workloom 不运行上游 `/setup-matt-pocock-skills` 覆盖根文档；使用 `mattpocock::wayfinder` 与 `mattpocock::prototype` 时以本节为准：

### 1. GitHub `Wayfinding operations`

复用 [gh](../delivery-operations/gh/SKILL.md) 原生能力操作本仓 GitHub Issue：

- **Map**：单张父 Issue，仅挂 `wayfinder:map` 标签（`gh issue create --label wayfinder:map`），正文维护 `Destination` / `Notes` / `Decisions so far` / `Not yet specified` / `Out of scope`。
- **Child ticket**：作为地图的子 Issue（`gh issue create --parent <map>` 或 `gh issue edit <map> --add-sub-issue <child>`），仅挂 `wayfinder:grilling`、`wayfinder:research`、`wayfinder:prototype`、`wayfinder:task` 之一。**严禁**为地图或决策票挂 `track:foundation`、`track:flow`、`state:*` 或开发 Milestone，避免 `pnpm progress:sync` 将决策票计入交付进度。
- **Blocking**：使用原生依赖边（`gh issue create --blocked-by <n>` 或 `gh issue edit <child> --add-blocked-by <blocker>`）；未阻塞判定以开放 blocker 数为 0 为准（`gh issue view <n> --json blockedBy --jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`）。
- **Frontier & Claim**：列出地图下开放、无未关 blocker、无 assignee 的子 Issue，按地图顺序取首个；开工前先认领（`gh issue edit <n> --add-assignee @me`）。
- **Resolve**：`gh issue comment <n> --body "<answer>"` → `gh issue close <n>` → 向地图 `Decisions so far` 追加一行结论摘要与链接（正文中始终用标题引用，不用裸 `#N`）。

### 2. 授权边界与反越权硬约束

- **建单、关单与派发须授权**：Chart 阶段先在对话交付地图与首批决策票草案，获建单授权后再创建；关闭决策票与并发派发 `research` 子 Agent / 外部 CLI 分别需明确授权。
- **多 Agent / 多 CLI 并行调研护栏**：仅对地图前沿上互不阻塞的 `wayfinder:research` 票提议并行查证，严禁并行 `wayfinder:grilling` 拍板。派发前先呈报子问题分工、统一代码基线与宿主可用入口；各并行任务统一返回「结论 + 证据/代码位置 + 未验证项」，由持图主 Agent 汇总并集中决策。
- **禁止推 `research/*` 或 `prototype/*` 丢弃型远端分支**：`wayfinder:research` 结论直接作为 resolution comment 写回对应 Issue（长文或附件经授权落盘到 `对应任务工作包`）；`prototype` 原型写入前须确认 Issue 范围与写入授权，不自动推送远端分支，原型证据不计作生产验收。
- **锁死 `Plan, don't do`**：禁止在地图 `## Notes` 中覆盖“只做决策不做实现”的默认规则；`wayfinder:task` 仅限解除决策阻塞的准备工作（如开通接口、导出样例数据），严禁借此编写产品代码。地图清空后，按[现行计划规范](../../../docs/plans/README.md)收敛规格，获建单授权后用 [github-issue-first-delivery](../delivery-operations/github-issue-first-delivery/SKILL.md) 拆票，再按 Track B（`pnpm delivery start` 独立 worktree）进入流 3 实现。

## 只读架构体检

使用 improve-codebase-architecture 时，以[术语表](../../../docs/product/glossary.md)替代上游 GLOSSARY.md，从[现行 ADR](../../../docs/decisions/README.md)核对已有取舍。沿调用链检查：删去候选边界后，哪条规则会散回几个调用方？变化原因不同的相似代码分别保留。

在当前会话只读分析，不自动派子代理、写临时 HTML 或打开浏览器。默认在对话中列出候选、源码位置、变更原因和建议。只有任务明确指定报告文件时才写报告；不随报告修改实现、术语或 ADR。
