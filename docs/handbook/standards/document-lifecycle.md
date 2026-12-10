# 文档生命周期

## 讨论

讨论默认留在对话。未立项的外部长讨论或脑暴导出按[参考区规范](../../refs/README.md)收纳到 `docs/refs/YYYY-MM-DD-<topic-slug>/`，经 MECE 提炼后供预研与架构背景引用，原始导出留于专题内 `raw/` 只读溯源，不作现行规范。

按 [ADR 0021](../../decisions/0021-arch-driven-local-pm.md)，交付合同保存在 `docs/work/<slug>.md`。Issue 使用 `## 验收标准`、`## 执行步骤（Tasks）`、`## 验收证据` 三个二级标题。Task 不单建文件；需要设计或分析附件时引用原件，不另记任务状态。迁移前已立项的复杂工作仍从原 PLAN.md 接手，见[接入任务](../workflows/issue-driven-development.md#接入任务)。

批准记录区分候选与已接受提交，写明 commit、文件路径、接受范围、保留问题及下一步。方案批准不自动授予实现或发布权限。

## 里程碑与工作项

里程碑文件保存价值目标及 Feature；Feature 引用架构章节，不把完成率写入架构正文。当前里程碑实机验收、复盘并冻结后，团队用实际反馈做一次头脑风暴，再锁定下一里程碑；其余只保留草案。

Issue 验收退回时从 `verifying` 回到 `open`；验收标准满足并记录证据后标为 `done`，文件始终留在原路径。模式 B 只将确定性的 `ROADMAP.md` 快照纳入 Git；日常进度由 `pnpm pm:status` 和 `docs/progress.base` 实时读取。GitHub 镜像与 PR 关联方式见[提交与回写](../workflows/issue-driven-development.md#提交与回写)。

## 提炼到正式正文

接受后逐项更新唯一维护源：业务规则到 product，模块和数据流到 architecture，重要理由与代价到 decisions，页面交互到 ui-design，实施步骤留在工作项，复杂方案链接原[开发计划](../../plans/README.md)。优先更新已有正文。

检查正式正文是否保留原约束、例外、未决项和批准范围。未决问题留 Issue，不变成已确认规则。分别标注已批准目标和当前实现。实际实现验证后再更新现状。

迁移旧账本时，历史 `docs/plans/archive/` 原地只读封存；新工作项不使用计划包的归档命令。外部预研已采纳时更新相应 `docs/refs/` 专题的 `status` 与 `adopted_by`。外部源码导读归 Reference/catalog/。

## 决定与经验

ADR 写结论、范围、原因、实际备选、代价、重议条件和批准引用。理由改变时新增修订并指明 amends/supersedes 的精确条款，保留旧身份。普通修复无需 ADR。

产品工程经验进入 docs/lessons，Agent 工具经验进入 .agents/notes。记录现象、适用版本、证据支持的原因、有效与失败方案、验证和恢复。原始日志留证据位置。经验升级为规则时更新所属规范并引用，避免双写。

## UI 当前一套

工作台使用[离线评审包](../../../ui-design/README.md)预览真实组件或明确标注的 Design-Only 视图，以 `pnpm ui:inspect` 核验指定 Story。每套设计保留一个可编辑原件和一个可查看的入口。原件可直接浏览时，README 直接链接原件，不另存预览。交互要求随设计规范维护；更换原型时同步入口和引用，将历史验证记录固定到当时的提交。历史由 Git 保存，不建立 candidate/approved 或版本副本目录。

Issue 拥有设计状态，批准绑定准确 commit 和路径。影响设计或交互的新稿重新进入评审；原批准仍仅适用于原提交。纯导出修正记录关联依据。开发消费 Issue 指定的已批准版本，不能把最新稿自动视为已批准。
