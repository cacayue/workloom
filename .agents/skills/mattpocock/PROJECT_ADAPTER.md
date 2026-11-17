# Matt Pocock Skills Project Adapter

本文件定义 `mattpocock::*` 在当前项目中的资料读取与写入位置。它覆盖上游技能的默认 `CONTEXT.md`、`CONTEXT-MAP.md` 与 `docs/adr/` 目录约定。

## 事实主权映射

| 资料 | 读取与写入位置 | 使用方式 |
| --- | --- | --- |
| 项目术语 | `docs2/product/glossary.md` | 读取既有术语；经明确澄清的稳定术语按现有表格结构写入。 |
| 长期架构决策 | `.agents/notes/decisions/` | 新决定与实质修订按 `.agents/notes/README.md` 落位；历史决定与批准保留 `docs/02-decisions/`。 |
| Initiative 阶段决定 | `.gos/rd/initiatives/<initiative-id>/decisions.jsonl` | 使用 RD Harness 的受控 decisionType、decisionKey 与 supersedes 规则。 |
| 阶段结果与恢复信息 | `.gos/rd/initiatives/<initiative-id>/` 下的 Stage Result 与 Checkpoint | 记录当前 Change 的输入、证据、阻塞和恢复入口。 |
| Change 规格与任务 | `.gos/rd/aidlc-docs/manifest.json` | 沿 manifest 的 Initiative refs 与 `planRef` 恢复活动规划；OpenSpec 原输入保留归档。 |

## 使用规则

1. 先读 `docs2/doc-map.yml`，再读取匹配的 `source_of_truth: true` 文档。
2. 术语、长期 ADR、Initiative 决定和 Change 资料分别写入上表的位置。
3. `CONTEXT.md`、`CONTEXT-MAP.md` 与 `docs/adr/` 不是当前项目的写入位置。
4. 新增或调整 `.agents/notes/decisions/` 内容时，遵循根 `AGENTS.md` 和 `docs2/AGENTS.md` 的路由、索引与验证要求。
5. 缺少 `initiative-id`、`planRef` 或相关事实来源时，保留 `NEEDS_CONTEXT` 或 `BLOCKED`，并输出缺失项与恢复入口。

## 技术取证与决定边界

RD 讨论开始前，从 `.gos/rd/initiatives/<initiative-id>/` 读取当前 `decisions.active.json` 及其在 `decisions.jsonl` 的原始决定，按 decisionKey、supersedes、outcome 与适用 scope 核对确认；存在 `SESSION-ENTRY.md` 时先用它导航。业务稿件中的状态行可能是历史快照，不能替代当前接受或授权记录。只回读决定，不因讨论改写投影、扩展批准范围或写入模拟批准。

在 `mattpocock::*` 与 RD Harness 之间传递讨论结果时，按以下类别归档：

| 类别 | 事实来源与责任 | 结果载体 |
| --- | --- | --- |
| `CODE_FACT` | Agent 从源码、配置、生成资产、测试或阶段工件读取。记录文件、符号或标题、真实调用链、命令和观察结果。 | `sourceRefs` / `factRefs` |
| `ENGINEERING_CHOICE` | grilling 中由 Agent 基于既有模式提出选项、推荐与影响，Human 确认最终方案及实质工程选择。已确认方案内的实施细节由授权执行阶段处理。 | `choiceRefs` 与原确认引用 / Stage Result |
| `BUSINESS_OR_ARCHITECTURE_DECISION` | Human owner 通过现有受控 `decisionType` 裁决业务规则、领域归属、安全、权限、租户或重大架构。 | `.gos/rd/initiatives/<initiative-id>/decisions.jsonl` 与 `decisionRefs` |

复用前先核对已有人工确认的前提和结果；新证据改变其中一项时，只重新讨论受影响的选择。推荐、摘要和未回复均不构成人工确认。

缺少类别对应的来源时返回 `NEEDS_CONTEXT` 或 `BLOCKED`。技术建议必须同时带文件/符号与调用链、适用规范/版本、复用与最小改动、可观察结果与验证命令。摘要用于导航，事实以引用的源工件为准。

提问前沿输入引用查当前有效确认；旧草稿的 PENDING、代码尚未实现和新会话均不代表业务规则或所有权待定。已有决定直接引用，只有新证据改变前提或目标时才重开并说明变化。

## RD Harness 调用关系

```text
rd-harness-pm (user-requested)
  -> mattpocock::grill-with-docs
       -> mattpocock::grilling + mattpocock::domain-modeling
       -> Handbook glossary / Decisions / RD Initiative facts

rd-harness-develop-change (conditional)
  -> mattpocock::tdd / mattpocock::diagnosing-bugs
       -> explicit task or project TDD requirement / approvedScope / Capability result refs

rd-harness-accept-change (conditional)
  -> mattpocock::code-review
       -> review trigger / repo standards / final diff
```

实际消费边界：

- `rd-harness-auto/SKILL.md#Technical discussion and delegation` 负责问题分类、Root/Scout/Worker/Reviewer 责任和范围变化路由。
- `rd-harness-pm/SKILL.md#Discussion evidence boundary` 负责 PM 输入中的事实、工程选择、业务/架构决定及其 refs。
- `mattpocock::grill-with-docs` 先读取本适配层，再组合 `mattpocock::grilling` 与 `mattpocock::domain-modeling`；前者收集事实与决定前沿，后者只在术语或持久化决定形成时写入对应源。
- `Stage Result` 保存当前阶段责任、证据和下一技能；`Execution Checkpoint` 保存 WIP、范围变化和恢复首读。二者与 Git、`.gos` 决策和计划 refs 一起构成交接导航。

每次调用输出 `conclusion`、`evidenceAnchors`、`impact`、`unknowns`、`verification` 和 `nextAction`。短查询由 Root/当前技能直接处理；跨目录只读调查交给 Scout；实施由单一 Worker 连续负责；独立 Reviewer 在 [共享触发条件](../rd-harness-auto/references/task-coordination.md#independent-review-trigger) 成立时于 Worker 完成后核验。共享文件、浏览器与外部执行保持单一负责人。
