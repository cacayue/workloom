# 跨模块提案

仅收录需要独立评审或跨任务协作的提案。普通讨论使用原任务 `docs/work-items/issue-N/proposal.md`。每篇提案关联 Issue，描述问题、约束、方案、取舍和未决项。

## 格式要求

- **路径与命名**：扁平存放于 `docs/rfcs/YYYY-MM-DD-<topic>.md`，不设 `active/` 或 `archive/` 子目录，确保 ADR、Issue、PR 评论与 `PLAN.md` 的相对链接长期稳定。
- **YAML Frontmatter（平铺单行，兼容脚本与 [progress.base](../progress.base)）**：
  ```yaml
  ---
  type: rfc
  created_at: YYYY-MM-DD
  updated_at: YYYY-MM-DD
  status: draft          # draft | accepted | implementing | handed-off | superseded | rejected
  issue: 161             # 主关联 Issue 编号（正整数）
  related_issues: []     # 跨任务关联 Issue，无则 []
  milestone: M1.3        # 体验里程碑或 Governance
  adrs: []               # 提炼出的 ADR 编号，未产生则 []
  plans: []              # 关联的 dev-plan 相对路径，无则 []
  prs: []                # 批准、落盘或移交相关 PR 编号
  ---
  ```
- **状态机**：`draft`（草案，禁作实现依据）→ `accepted`（已批准待立单）→ `implementing`（分阶段实施中）→ `handed-off`（已提炼到正式正文，本件收敛为移交索引）；终止态另含 `superseded` / `rejected`。
- **正文最小骨架**：标题下方以引用块写明所属任务、现状与移交去向，正文依次涵盖：1. 问题与背景；2. 约束与非目标；3. 备选方案与取舍；4. 建议方案与模块边界；5. 未决项与风险；6. 移交与实施追踪（批准后维护）。

## 评审中草案（draft）

## 已批准实施中（accepted / implementing）

- [#161 Workloom 测试与验证架构](2026-12-01-testing-and-verification-architecture.md) · `implementing` · [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)

## 已移交与历史（handed-off / superseded / rejected）

## 维护边界

批准后按内容提炼到产品、架构或 ADR；原 RFC 保留移交索引与历史提交引用，并同步更新 Frontmatter 的 `status`、`updated_at` 与本页分区。未接受的提案（`draft` / `rejected`）不得作为实现或活动 `PLAN.md` 的依据。

遵循 [父级 AGENTS](../AGENTS.md) 和 [文档生命周期](../handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
