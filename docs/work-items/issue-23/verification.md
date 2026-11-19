# UI/UX 默认预览与点选批注验证

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)。输入基线：`3525e6bb29587e9e82f97b372064e0d297dcbdc9`。
范围见[计划](plan.md)；前轮记录由 Git 保存。

## 内容检查

- README、01、03、04、08 将 HTML/真实前端预览与 DOM Inspector 作为默认目标；保留共享 ThreadStore 和下方完整对话。
- 上下文带版本、DOM/可用组件路径、样式和截图；点选进入草稿，不触发业务点击或自动 Run。受限页面显式退为截图批注。
- 文件/Git 源码为真相，URL 不充当快照；失效或多匹配锚点不漂移。OpenPencil 的 pageId/nodeId 锚点保留。
- OpenPencil 仅按需安装启用；默认路径不依赖 Vue SDK、collab 或 Yjs。矢量插件保留原有 Non-Goals、单写者和保存失败边界。
- M4 与验收场景同步；视觉对比可使用基准页面快照，不强制设计稿。未锁定新版本，未宣称产品已实现或已节省固定比例 Token。
- Orca 交互依据见 [官方 Design Mode](https://orca.dev/docs/browser/design-mode)，2026-11-19 查阅；仅采纳交互，不移植运行时。
- 检查 02、05–07、目录职责、历史 ADR 与 Workloom Skill 引用；未发现需修改的产品调用方或活动 Skill。UI 原件及图形原生源保持原版本，差异明确列为待同步。

## 静态与阅读页检查

执行 `python3 .local/issue-23/check_dom_docs.py`，对照输入基线检查 INV-01–05、全部既有 Non-Goals（含表格）、目标标签、围栏、本地链接与锚点；输出留在 `.local/issue-23/dom-check-docs.txt`。
检查通过：17 份文件、326 个本地链接/锚点；117 行公理与既有 Non-Goals 原文保留。
人工对照五份正文、默认/可选路径与原约束，未发现矛盾。
`git diff --check` 通过。

图示 index.html 重新生成，0 STE 警告。Chrome 1280 × 1100 截图实际检查新增默认路径提示、导航及现有图片加载，无文字裁切。
截图经目视检查归入 `.local/issue-23/dom-index.png`，不作为产品 Inspector 已实现的证据。
图形未重绘；图 03 的默认依赖差异见[待更新项](../../architecture/diagrams/README.md#待更新项)。

## 未运行与后续

本轮没有产品实现，未运行产品构建、CSP/消息桥攻击用例、DOM Inspector、Playwright 业务流程或 OpenPencil 格式联调；未实测 Token 节省。
实施 owner 按 03/04 的场景验证默认路径及可选插件；UI/图示 owner 在对应任务中同步原件与导出物。
仅本地提交并回写 Issue，不推送、合并、发布或关闭 Issue。
