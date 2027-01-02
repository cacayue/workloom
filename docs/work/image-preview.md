---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/898
---

# [Desktop] 图片预览与发送展示统一

## 验收标准

- [ ] [方案](../plans/2027-01-02-image-preview/PLAN.md)所列图片完整显示、同名图发送及恢复、外链授权和文件操作通过。

## 执行步骤（Tasks）

- [x] 同构 Story 人工签字，迁移正式入口并撤旧。
- [ ] 独立操作验收。

## 验收证据

2027-01-02 · 用户已签字（含超宽图分列移除版本）。Workbench/Attachments 的 Single、Narrow、Markdown 与 Design-Only/Launch Admission 的 AttachmentTransition 可审查。Chrome 中检查明暗、中英文、320px 混排和模拟发送、键盘移除还焦、大图 Esc 还焦与外链重新确认（请求拦截）。初见混排文本卡被拉高，改为顶端对齐后复验。check:fast 通过。

正式入口：两处输入、发送受理、排队、历史与正文共用图片展示；旧记录无引用时按名称显示。UI 偏离：队列复用紧凑图，纯图不画空正文。首次类型检查发现工作台漏传还焦回调及数量可能为空，已补齐。check:fast、tokens:check、git diff --check 通过。

隔离 Host（365e68ab8 工作树差量，实例 4cb31c5b，35/35 迁移）与 Vite 代理一致。Chrome 真实页面：同名双图移除第一张，刷新草稿，剩余图从队列 154×112 到历史 440×320，上传标识尾段一致。首次纯图下方出现空条，修复后刷新纯图与图文共两图、一个正文，模型均回复。大图 880×640，Esc 还焦。亮色 320px 窗口图片 187×136，页面宽 320。拦截一次上传后重试成功，移除不影响历史。

独立只读环境不能创建浏览器临时目录，仅完成截图复核。待可用独立浏览器补操作；未知回执和发送失败恢复未实测。个人预览目录 .local/visual-answer/attachments/，正式验收证据待归档。
