# UI/UX 默认预览与点选批注架构

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)，延续已关闭的 #4。
输入：`issue-5-local-runtime` / `3525e6bb29587e9e82f97b372064e0d297dcbdc9`。
保留既有 `ui-design/Gemini/` 未提交资料；本轮只改文档并本地提交、回写 Issue，不推送。

## 五份正文的修改位置

| 文件 | 章节与改动 |
| --- | --- |
| 01 | 技术表、专用视图、协作选型：HTML/真实页面加 DOM Inspector 默认；OpenPencil 可选 |
| 03 | 工具契约、设计边界、验收：预览隔离与选区消息桥；上下文进入对话草稿；可选矢量插件独立分节 |
| 04 | 数据机制、并发、评论：源码/Git 真相；DOM 与组件路径、版本、截图锚定；失效不漂移 |
| 08 | 设计参考：OpenPencil 限定按需用途；补 Orca Design Mode 官方交互依据 |
| README | 协作边界与 M4：默认预览点选与验收；矢量画布列按需扩展 |

## 保留与检查

保留 ThreadStore 双布局、五条公理与全部既有 Non-Goals。
不改产品代码、已接受 UI 原件或包版本。
同步图示待更新提示，检查内部链接、验收场景与目标状态。


同步 diagrams/README.md、index.md 与派生 HTML 的待更新提示；原图与 UI 原件不重绘。
保留旧 ADR 身份，检查目录职责与 Workloom Skill 引用，不新增运行依赖。
验证内部链接、目标状态和全部公理/Non-Goals，检查阅读页实际呈现；产品能力留实施 Issue 验证。
