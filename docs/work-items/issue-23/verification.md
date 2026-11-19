# 知识与编辑器架构验证

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)。基线：`e593b8939705c1f0cede4d1eeae2a6c9197871f4`；范围见[计划](plan.md)。前轮记录由 Git 保存。

## 内容与来源

- 01/03 拆分 Composer、源码/Diff、文档预览；Tiptap/ProseMirror 只管对话输入，CodeMirror 6 或 Monaco 二选一。首版不做知识正文富文本往返、LSP、IntelliSense 或插件市场。
- 07 区分项目 Git 知识与本机/个人仓库全局经验；来源及召回权限隔离，经验支持 Bootstrap，不覆盖项目业务规则。
- 规则保存即生效，Diff 随任务验收材料展示；没有验收流程不强制建卡，采集失败显式提示。回滚仅逆向修改选定范围，保护后续工作与未提交基线，文件删除仍一次确认。
- 05 接入同一规则 Diff 契约；README M2 明确三栏和知识层次，M3 消费验收材料，不反向阻断 M2 的保存/召回。
- 对照 ADR 0003、目录职责及直接引用：未引入审批状态或正文副本库；不改变活动 Skill 与历史 ADR。
- T3 固定提交的 ComposerPromptEditorTiptap.tsx 与 ChatMarkdown.tsx 已读，确认输入/展示职责；Orca 官方编辑器说明已读。“不做 LSP/IDE”为 Workloom 范围选择，不夸大上游限制。链接见 [08 编辑器参考](../../architecture/08-references.md#编辑器职责参考)。

## 文档与呈现检查

执行 `python3 .local/issue-23/check_knowledge_docs.py`，对比基线检查所有公理与 Non-Goals 原文、目标标签、内部链接/锚点、围栏。输出保存在 `.local/issue-23/knowledge-check-docs.txt`。
检查通过：17 份文件、334 个本地链接/锚点、117 行公理与 Non-Goals 原文；`git diff --check` 通过。
人工通读变更段与引用，检查默认路径、任务归属、保存时序、回滚冲突与两层知识范围。
图示 index/knowledge 阅读页重新生成，均为 0 STE 警告。图形本身未重绘，新增分工与知识流程见[待更新项](../../architecture/diagrams/README.md#待更新项)。

两份阅读页在 Chrome 1280 × 1100 截图中检查新增说明与导航，文字无裁切；截图检查后归入 `.local/issue-23/knowledge-index.png` 与 `knowledge-page.png`。此项不代表原图重绘或产品交互验收。

## 未运行与后续

未运行产品构建、Composer 交互、编辑器兼容、规则 Diff 采集/回滚或跨项目召回隔离测试；未安装或锁定新包版本。
正文保持目标架构，验收场景不是产品通过证据。实施 owner 按 03/07 验证，UI/图示 owner 在相应任务同步原件与导出物。
本轮仅本地提交并回写 Issue，不推送、合并、发布或关闭 Issue。
