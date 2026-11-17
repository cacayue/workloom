---
template: doc
theme: paper
title: Workloom 架构阅读目录
subtitle: 文档 00–08 · 图 01–03 · 目标设计
---
按编号阅读总览与专题，按图号定位流程、泳道和分层。
本页描述目标设计，产品能力尚未实现。

## A 文档 00–08 · 阅读顺序

| 编号 | 文档 |
| --- | --- |
| 00 | [架构总览](../README.md) |
| 01 | [技术栈与构建边界](../01-technology-stack.md) |
| 02 | [原生研发核心与 Agent Provider](../02-runtime-and-providers.md) |
| 03 | [工作台、插件与工具呈现](../03-workbench-and-tools.md) |
| 04 | [局域网、多 Agent、评论与审计](../04-collaboration.md) |
| 05 | [项目管理与本地迭代](../05-project-management.md) |
| 06 | [代码图谱与影响分析](../06-code-intelligence.md) |
| 07 | [知识维护与跨 Agent 记忆](../07-knowledge-memory.md) |
| 08 | [参考采纳索引](../08-references.md) |

[图 01 · 研发流程](delivery-flow.svg) · [图 02 · 协作泳道](collaboration-swimlane.svg) · [图 03 · 架构堆叠](stack.html)

## B 图 01 · 研发流程：先授权，再执行

![图 01 · 三种路由汇入授权检查；失败保留检查点；未知结果先对账；验收与发布分开](delivery-flow.png)

直接验证、LIGHT 和 STANDARD 使用不同准备范围。
正常返回不等于验收通过，验收通过不自动关闭 Issue。

[放大 SVG](delivery-flow.svg) · [PNG](delivery-flow.png) · [Mermaid 源](delivery-flow.mmd) · [流程正文](../02-runtime-and-providers.md)

## C 图 02 · 协作泳道：版本化交接

![图 02 · 四条责任泳道：人确认，Host 校验并留痕，Agent 实施，工具保存版本与证据](collaboration-swimlane.png)

规则批准、设计确认和执行授权分别记录。
证据绑定代码候选，有权审查者决定验收与评论处置。
泳道展示顺序交接，异常恢复见流程图。

[放大 SVG](collaboration-swimlane.svg) · [PNG](collaboration-swimlane.png) · [Mermaid 源](collaboration-swimlane.mmd) · [协作正文](../04-collaboration.md)

## D 图 03 · 架构堆叠：一个核心，可替换能力

![图 03 · 五层目标架构：双布局前端、Host 接入、原生研发核心、能力端口与持久化](stack.png)

分层不等于微服务，Agent Provider 不等于模型网关。
Yjs 合并草稿，业务服务裁决权限、批准和任务状态。

[架构 HTML](stack.html) · [深色 PNG](stack-dark.png) · [可编辑源](stack-draft.html) · [架构总览](../README.md)

[源文件与更新方法](README.md) · [验证记录](../../work-items/issue-4/verification.md)

```html
<style>
.am-panel-id, .am-toc { display: none; }
.am-doc-layout { grid-template-columns: minmax(0, 1fr); }
.am-md img { width: 100%; max-width: 100%; max-height: none; }
</style>
```
