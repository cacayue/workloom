---
template: doc
theme: paper
title: Workloom 架构图示
subtitle: 流程、责任与分层 · 目标设计
---
三张图分别说明任务怎么走、责任如何交接、系统怎样分层。
本页描述目标设计，产品能力尚未实现。

## A 研发流程：先授权，再执行

![三种路由汇入授权检查；失败保留检查点；未知结果先对账；验收与发布分开](delivery-flow.png)

直接验证、LIGHT 和 STANDARD 使用不同准备范围。
正常返回不等于验收通过，验收通过不自动关闭 Issue。

[放大 SVG](delivery-flow.svg) · [PNG](delivery-flow.png) · [Mermaid 源](delivery-flow.mmd) · [流程正文](../runtime-and-providers.md)

## B 协作泳道：版本化交接

![四条责任泳道：人确认，Host 校验并留痕，Agent 实施，工具保存版本与证据](collaboration-swimlane.png)

规则批准、设计确认和执行授权分别记录。
证据绑定代码候选，有权审查者决定验收与评论处置。
泳道展示顺序交接，异常恢复见流程图。

[放大 SVG](collaboration-swimlane.svg) · [PNG](collaboration-swimlane.png) · [Mermaid 源](collaboration-swimlane.mmd) · [协作正文](../collaboration.md)

## C 架构堆叠：一个核心，可替换能力

![五层目标架构：双布局前端、Host 接入、原生研发核心、能力端口与持久化](stack.png)

分层不等于微服务，Agent Provider 不等于模型网关。
Yjs 合并草稿，业务服务裁决权限、批准和任务状态。

[架构 HTML](stack.html) · [深色 PNG](stack-dark.png) · [可编辑源](stack-draft.html) · [架构总览](../README.md)

[源文件与更新方法](README.md) · [验证记录](../../work-items/issue-4/verification.md)

```html
<style>
.am-md img { width: 100%; max-width: 100%; max-height: none; }
</style>
```
