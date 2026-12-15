---
template: doc
theme: paper
title: Workloom 架构阅读目录
subtitle: 文档 00–10 · 图 01–03 · 目标设计
---
先读本机对话与 Git 分支协作，再看后续的多人设计。

本页展示目标架构。多驱动独立执行和只读委派已有基础。M1.7 目标是通用委派，M1.8 支持预设起步、成员复用与工作底稿，M1.9 支持主子线程换执行者、恢复与接管。M1.9 后满足完成条件再进行 A2 人工终审。项目按需选用审查方法和工具。

画像驱动接入、Token 效率与新分期尚未绘入原图。
Composer、源码/Diff 与文档预览的职责拆分，以及两层知识和规则 Diff 也待同步。
图 01 保留旧的工作台入口。新入口是 Thread 内的阶段动作；项目管理改为左侧派发、右侧处理决策与验收。
画布通过设计交接包衔接开发侧 Storybook 与 DesignLinter，原图不代表首版必选依赖。

项目绑定、本次采用记录、候选与检查证据也尚未绘入。
工作区与预览候选分开；证据适用性变化不改写历史结果。

请结合[正文路线图](../README.md#分阶段交付路线图m1m4)与[图示待更新项](README.md#待更新项)阅读。

## A 从本机运行到多人协作

| 优先级 | 编号 | 文档 |
| --- | --- | --- |
| 从这里开始 | 00 | [架构总览](../README.md) |
| 先跑通本机 | 01 | [技术栈与构建边界](../01-technology-stack.md) |
| 先跑通本机 | 02 | [运行核心、可选研发流程与 Provider](../02-runtime-and-providers.md) |
| 先跑通本机 | 03 | [工作台、插件与工具呈现](../03-workbench-and-tools.md) |
| 完善个人版 | 07 | [Agent 知识库、双链、属性与记忆](../07-knowledge-memory.md) |
| 完善个人版 | 05 | [项目管理与本地迭代](../05-project-management.md) |
| 完善个人版 | 09 | [多 Agent 协作编排底座](../09-orchestrator.md) · [委派与执行](../09-delegation.md) · [协作与成果](../09-collaboration.md) · [M1.7–M1.9 协作验收矩阵](../09-subagent-matrix.md) · [编排器分期](../09-orchestrator.md#分阶段落地路线) |
| 按需增强 | 06 | [代码图谱与影响分析](../06-code-intelligence.md) |
| 按需增强 | 10 | [UI 设计画布与设计交接管道](../10-ui-design-canvas.md) |
| 最后做协作 | 04 | [局域网、多 Agent、评论与审计](../04-collaboration.md) |

[参考采纳索引](../08-references.md)按需查阅，不属于实施阶段。

[图 04–06 · 知识架构、资料维护与生命周期](knowledge.html)

[图 01 · 研发流程](delivery-flow.svg) · [图 02 · 协作泳道](collaboration-swimlane.svg) · [图 03 · 架构堆叠](stack.html)

## B 图 01 · 默认执行，研发按需

![图 01 · 普通对话直接执行；工作台内选择轻量后端、轻量 UI 或标准开发](delivery-flow.png)

Bug 修复和独立验证不进入开发流程。
轻量 Dev 包含测试、修复、必要审查和文档同步。
实际权限与运行恢复适用于所有模式，不额外创建阶段批准。

[放大 SVG](delivery-flow.svg) · [PNG](delivery-flow.png) · [Mermaid 源](delivery-flow.mmd) · [流程正文](../02-runtime-and-providers.md)

## C 图 02 · 正文唯一，索引派生

![图 02 · 用户提出目标，Agent 修改已有正文，Host 保存文件并刷新反向导航](collaboration-swimlane.png)

Markdown 保存当前正文，Git 保存提交历史。
反向链接由正向引用派生，不维护第二份关系清单。
知识维护不引入审批流程；删除文档仅做操作确认。
缓存自动更新、随时重建；属性与标签提供主题筛选。

[放大 SVG](collaboration-swimlane.svg) · [PNG](collaboration-swimlane.png) · [Mermaid 源](collaboration-swimlane.mmd) · [协作正文](../04-collaboration.md)

## D 图 03 · 架构堆叠：一个核心，可替换能力

![图 03 · 五层目标架构：双布局前端、Host 接入、运行核心与可选流程、能力端口与持久化](stack.png)

分层不等于微服务，Agent Provider 不等于模型网关。
当前命令与快照走 oRPC HTTP；线程列表与单线程事件分别订阅 `/api/threads/stream` 和 `/api/threads/:threadId/stream`。WebSocket 留给后续终端与多人协作。
文档与记忆服务所有模式，派生索引可重建。

[架构 HTML](stack.html) · [深色 PNG](stack-dark.png) · [可编辑源](stack-draft.html) · [架构总览](../README.md)

[源文件与更新方法](README.md) · [本轮验证](../../plans/archive/legacy-work-items/issue-23/verification.md) · [原图验证](../../plans/archive/legacy-work-items/issue-4/verification.md)

```html
<style>
.am-panel-id, .am-toc { display: none; }
.am-doc-layout { grid-template-columns: minmax(0, 1fr); }
.am-md img { width: 100%; max-width: 100%; max-height: none; }
</style>
```
