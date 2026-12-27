---
template: doc
theme: paper
title: Workloom 架构阅读目录与核心图示
subtitle: 文档 00–11 · 六组同步核心图（当前实现与目标架构）
---
本页聚合 Workloom 现行架构文档与同步导出的六组核心图示。每张图均标明「当前实现（As-Is）」或「目标架构（Target / Later）」，以所属专题正文为唯一维护源，进度以 [ROADMAP.md](../../../ROADMAP.md) 与 `pnpm pm:status` 为准。

早期历史图（原图 01、02 与 04–06）已退出默认入口。原件保留于 [图示维护说明 · 历史图存档](README.md#历史图存档保留证据退出默认入口)，用于证据追溯。

## A 按专题查阅架构正文

| 编号 | 专题正文 | 阶段边界 |
| --- | --- | --- |
| 00 | [架构总览](../README.md) · [现行代码领域地图](../codebase-domain-map.md) | 场景导航、不变量与现行组合根 |
| 01 | [技术栈与构建边界](../01-technology-stack.md) | 选型理由、现行栈与未来路径 |
| 02 | [运行核心与 Provider](../02-runtime-and-providers.md) | 执行者切换、原生会话与恢复 |
| 03 | [工作台、插件与工具呈现](../03-workbench-and-tools.md) | 实页、样稿、规划与快捷键边界 |
| 04 | [协作、写入并发与审计](../04-collaboration.md) | 现行写互斥 vs 未来受控通道 |
| 05 | [项目管理与本地迭代](../05-project-management.md) | 仓内 `pnpm pm:gh`、M1.8 派发与 Later PM |
| 06 | [代码图谱与影响分析](../06-code-intelligence.md) | 开发期 CodeGraph 与 Later 产品能力分开 |
| 07 | [知识库与记忆](../07-knowledge-memory.md) | 限定文档索引、项目经验、工作台与 Dream（M1.11 草案） |
| 08 | [参考采纳索引](../08-references.md) | 上游方法原件与本地选择分开 |
| 09 | [编排总览](../09-orchestrator.md) · [委派与执行](../09-delegation.md) · [协作与成果](../09-collaboration.md) · [子代理验收矩阵](../09-subagent-matrix.md) | 内置委派与续接；旧接管仅供追溯 |
| 10 | [UI 设计画布与设计交接](../10-ui-design-canvas.md) | Later Canvas-Collab、冻结交接与人工签字 |
| 11 | [对话执行可观测性](../11-observability.md) · [事实目录](../11-facts.md) | 查询与原成员定位已接线，缺口按原工作项核对 |

## B 图 1 · 当前实现与目标架构

### 当前实现架构（As-Is · 含 M1.8 已接线能力）

开发 CLI 走回环 HTTP。仅含客户端的 Linux deb 候选提供[独立只读连接](../01-technology-stack.md#本机客户端接入)。

![当前实现：桌面、开发 CLI 与含客户端的 Linux deb 分别访问本机 Host](current-architecture.png)

[放大 SVG](current-architecture.svg) · [PNG](current-architecture.png) · [Mermaid 源](current-architecture.mmd) · [代码领域地图](../codebase-domain-map.md)

### 目标架构堆叠（Target · 分期演进全景）

![目标架构堆叠图：前端工作台、Host 接入、运行与编排、能力端口与持久化](stack.png)

[交互式 HTML](stack.html) · [深色 PNG](stack-dark.png) · [可编辑源](stack-draft.html) · [架构总览](../README.md)

## C 图 2 · 输入受理、执行与中断恢复

![输入受理、排队插话、Run/Attempt 派发、断线补读与重启恢复](runtime-execution-recovery.png)

[放大 SVG](runtime-execution-recovery.svg) · [PNG](runtime-execution-recovery.png) · [Mermaid 源](runtime-execution-recovery.mmd) · [运行正文](../02-runtime-and-providers.md#发送原生回合与中断恢复)

## D 图 3 · 成员委派与回执核对

![成员委派时序：动态目标、原键查账、普通提问与审批分流、单库 CAS 取消与同父 Run 消费](member-delegation.png)

[放大 SVG](member-delegation.svg) · [PNG](member-delegation.png) · [Mermaid 源](member-delegation.mmd) · [委派正文](../09-delegation.md) · [协作正文](../09-collaboration.md)

## E 图 4 · 工作区并发与写入隔离

![工作区并发隔离：现行单活跃写 Run 互斥与独立 Worktree，对比未来 Host 受控写入通道](workspace-concurrency.png)

[放大 SVG](workspace-concurrency.svg) · [PNG](workspace-concurrency.png) · [Mermaid 源](workspace-concurrency.mmd) · [协作与并发正文](../04-collaboration.md)

## F 图 5 · 项目记忆与最佳实践闭环

![用户与前台 Agent 可直接提案，Dream 也可补漏提案。独立验证和后续复用分开核对。](context-and-knowledge.png)

[放大 SVG](context-and-knowledge.svg) · [PNG](context-and-knowledge.png) · [Mermaid 源](context-and-knowledge.mmd) · [知识正文](../07-knowledge-memory.md)

## G 图 6 · 设计交接三段式管道与人工签字

![设计交接管道：design-studio、单次冻结 design-handoff 交接包、开发侧转换与同构 Story 人工签字/4A 验收](design-handoff-pipeline.png)

[放大 SVG](design-handoff-pipeline.svg) · [PNG](design-handoff-pipeline.png) · [Mermaid 源](design-handoff-pipeline.mmd) · [画布与交接正文](../10-ui-design-canvas.md#三段式管道)

[图示维护方法与历史图存档](README.md)

```html
<style>
.am-panel-id, .am-toc { display: none; }
.am-doc-layout { grid-template-columns: minmax(0, 1fr); }
.am-md img { width: 100%; max-width: 100%; max-height: none; }
</style>
```
