---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/549
---

# [UI] 预设与 Crew 选择器重构

## 验收标准

- [x] 空库可新建，多选插入或另存，Crew 中新建预设返回保留草稿并选中。

## 执行步骤（Tasks）

- [x] 同构 Story 双主题、窄屏评审通过后，接入正式工作台。

## 验收证据

候选 v1（c543b16a 工作树），入口 workbench-executionpresets--presets-modal-open 与 workbench-executionpresets--empty-picker。组件在 apps/desktop/src/components/workbench/execution-team-dialog.tsx，离线包 apps/desktop/storybook-static。

- 快检、tokens:check、Storybook 构建通过。双主题 1440×900、400×900 选择器未横溢。axe-core 扫描列表、空库、新建预设和另存 Crew 的 dialog 无违规。
- Story 实测插入两条预设引用、另存研发双审（2 个预设）、空库新建审校组合后跨页创建架构审校并返回（名称保留，已选 1 项），目录失败重试回空态。
- v1 退回：返回、标题与两处折叠不合适。

候选 v2：workbench-executionpresets--preset-create-flow。图标返回、标题居中、配置直接编辑、高级选项单行展开。快检和构建通过，深色 656×270 滚动、展开和返回已实测。待人工评审。

v2 高级选项退回：搜索与候选混排。v3 同 Story 改为独立搜索勾选，统一职责和提示词输入。快检、令牌和构建通过；深色 790×275 实测按职责搜索、Esc、选择文件、手输移除路径、保存重开读回 Skill、提示词和文件。展开搜索时 dialog 的 axe 扫描无违规。待人工评审 v3。

## v3 采用与工作台接线

用户确认「可以，接入正式工作台」。采用 v3 的 execution-team-dialog.tsx、execution-preset-editor.tsx、crew-modal.tsx 与 crew-editor-view.tsx。UI 偏离：无。移除试验开关，资料搜索使用当前项目及工作树的 Host 查询，独立于消息框的文件搜索。

- tokens:check、check:fast、desktop build、storybook:build 通过。preset-create-flow 双主题 1440×900、400×900 无横溢或控制台错误，四个主要弹窗 axe 无违规。
- 隔离 Host 实测：空库新建预设，按 repository-layout 查询并保存资料，重开编辑器读回；另存架构组并插入 @架构组。浅色 400px 下键盘多选，消息框读回两个预设引用。
- Crew 内新建预设，返回读回联合审校及两个已选项。首次按精确文本定位嵌套成员超时；复核以名称框与选中复选框为准。
- 本地接线已验证，待跨工作树集成。

## 320px 项目名溢出修复

原反例：320×640 下执行预设、已存 Crew 的长项目名撑出卡片，列表可用宽度 292px，滚动宽度分别为 328px 和 304px。仅两处项目徽章启用单行省略并以 title 保留全名。相同 Host 项目复验：两列表滚动宽度均为 292px，卡片均为 250px；400×900 下列表仍为 366px，均无横向溢出。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

v3 已签。首次空目录无模型不能保存；使用真实 Codex 模型目录后空库连续嵌套新建两位成员，名称保留且依次选中。键盘多选插入成功，首次另存误在助手页，返回表单后 320px 另存成功。重启恢复两预设、两 Crew，另一项目为空。
