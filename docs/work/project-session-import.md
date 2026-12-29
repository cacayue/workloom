---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/745
---

# 项目会话导入入口优化

项目右键保留四项，项目管理下并列项目设置和导入本地会话。先在同构 Story 签字，再接正式入口和 Host。不改原生会话，不向当前对话追加外部历史。

## 验收标准

- [ ] 两级菜单键盘可用，设置可达，导入可搜索、筛选、多选并排除已导入项。
- [ ] 仅发现所选项目记录，每条独立导入，失败可重试，批次可恢复、撤销。
- [ ] 正文移除常驻入口，仅缺口可补齐，保留旧批次管理。

下一步：桌面 Story 人工签字，接线后独立验收并合回 M1.10。

## 执行步骤（Tasks）

- [ ] 制作两级菜单和选择窗口，核验窄屏与键盘操作，人工确认版本。
- [ ] 接入项目会话发现和批次管理，验证隔离、去重及旧记录恢复。

## 验收证据

基线 80ac1896，待 Story 评审和实际 Host 验证。

桌面 v1 · Workbench/ProjectSessionImport · workbench-projectsessionimport--project-menu。Chrome 在 Story 中验证右键两级菜单、键盘进入弹窗、360px 长标题、已导入禁选、多选后按来源和标题过滤只提交可见项。示例数据仅在 Story 内变化。用户已批准 91825ff3 的桌面 v1；真实发现、写入、恢复和旧入口迁移尚未接入。
