---
template: doc
theme: paper
title: Workloom 知识管理与记忆
subtitle: 图 04–06 · 目标设计，尚未实现
---
当前正文唯一，保存后立即可读。Git 保存提交历史，不另建文档版本库。
旧片段和旧摘要退出默认召回；历史只在明确追溯时读取。

Host 先用 FTS5 与 AST 筛选，再向 Agent 提供相关来源。
本地确定性处理不调用模型；Agent 分析另计 Token。

项目知识与全局经验库的隔离、规则变更 Diff 随任务验收尚未绘入原图。
保存触发索引刷新，业务效力由决定与适用范围判定。Diff 与回滚不引入文档审批。

Provider 持有原生会话历史，Host 持有绑定与执行记录。新边界见[正文内嵌图](../07-knowledge-memory.md#系统组成与三方所有权边界)，下列为历史图。
规则、实施位置、检查证据与反例经验的关联尚未绘入。
历史证据保留当时范围，不自动支持当前候选。

具体边界见[知识正文](../07-knowledge-memory.md#决策漂移与来源联动)与[图示待更新项](README.md#待更新项)。

## A 唯一正文与阅读入口

[知识与记忆专题](../07-knowledge-memory.md)维护完整架构、资料分类、维护规则与验收。
[架构总览](../README.md) · [图 01–03](index.html) · [本轮验证](../../plans/archive/legacy-plans/archive/legacy-work-items/issue-23/verification.md) · [原图验证](../../plans/archive/legacy-plans/archive/legacy-work-items/issue-4/verification.md)

Agent 组合搜索、原文、引用、代码关系与运行读取能力，不新增知识调度器。
当前内容使用选定 checkout，包括已保存的未提交修改。
索引落后时直接读取原文件，不返回旧规则冒充当前。
已读取旧规则的会话，下次依赖该来源时必须重读。

## B 图 04 · 一个 Host，组合小能力

![图 04 · 知识系统架构](knowledge-architecture.png)

正文、运行证据、私人记忆与派生索引各有维护边界。
权限过滤先于片段、计数与关系展开。

[放大 SVG](knowledge-architecture.svg) · [PNG](knowledge-architecture.png) · [Mermaid 源](knowledge-architecture.mmd)

## C 图 05 · 按变化维护，不复制整套资料

![图 05 · 项目资料维护流程](knowledge-maintenance.png)

先查已有主题，有变化才更新。程序维护结构，Agent 整理含义。
保存不等待 Git 提交；冲突需重新合并，索引失败不撤回正文。

[放大 SVG](knowledge-maintenance.svg) · [PNG](knowledge-maintenance.png) · [Mermaid 源](knowledge-maintenance.mmd)

## D 图 06 · 正文生命周期，不是审批队列

![图 06 · 当前正文生命周期](knowledge-lifecycle.png)

图中是文件操作过程，不是审批状态字段。
删除仅做一次明确确认；未提交内容须另行保全。
旧正文退出当前资料树，历史从 Git 显式读取。

[放大 SVG](knowledge-lifecycle.svg) · [PNG](knowledge-lifecycle.png) · [Mermaid 源](knowledge-lifecycle.mmd)

[图示维护方法](README.md) · [完整生命周期与防污染约束](../07-knowledge-memory.md)

```html
<style>
.am-panel-id, .am-toc { display: none; }
.am-doc-layout { grid-template-columns: minmax(0, 1fr); }
.am-md img { width: 100%; max-width: 100%; max-height: none; }
</style>
```
