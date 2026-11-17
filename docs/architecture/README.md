# Workloom 目标架构

**前后端分离，一个 Host 承担原生研发协调，专业工作台按需装配能力。**
个人版先完成跨工作台研发路径，局域网版共享对象，多 Agent 隔离执行。

本文是总览，专题是各模块的唯一架构正文。
本目录描述目标设计，不代表产品已经实现或技术组合已经联调。
当前状态、待决项与验收见 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
重要取舍见 [ADR 0001](../decisions/0001-native-workbench-boundaries.md)。

## 先读总览，再读所需专题

| 专题 | 回答的问题 |
| --- | --- |
| [技术栈与构建边界](technology-stack.md) | 前后端如何独立构建，使用哪些候选组件，版本如何约束 |
| [原生研发核心与 Provider](runtime-and-providers.md) | rd-harness 如何转化，任务与执行器如何分工，失败如何恢复 |
| [工作台、插件与工具](workbench-and-tools.md) | 双布局如何共享对话，设计、文档、终端与浏览器如何接入 |
| [协作、评论与审计](collaboration.md) | 局域网、多 Agent、Yjs、批准和沟通如何留下可追溯记录 |
| [项目管理](project-management.md) | GitHub、Backlog.md、Workloom 分别拥有哪些数据 |
| [代码图谱](code-intelligence.md) | Graphify 如何提供源码关系，如何处理过期与权限 |
| [知识与记忆](knowledge-memory.md) | 如何维护已有知识，比较五类参考，并逐步增强检索 |
| [参考采纳索引](references.md) | 各参考项目用于哪里，哪些能力不引入 |

UI 行为与视觉规则继续由 [当前设计](../../ui-design/features/workbench/README.md)维护。
架构不复制尺寸和 tokens，也不修改已接受的设计原件。

## 用三张图阅读架构

[打开图示总览](diagrams/index.html)。三张图都描述目标设计。

| 图示 | 阅读重点 | 所属正文 |
| --- | --- | --- |
| [研发流程图](diagrams/delivery-flow.svg) | 三种路由、授权、失败恢复与验收 | [原生研发核心](runtime-and-providers.md) |
| [协作泳道图](diagrams/collaboration-swimlane.svg) | 人、Host、Agent、工具之间的版本化交接 | [协作与审计](collaboration.md) |
| [架构堆叠图](diagrams/stack.html) | 前端、Host、原生核心、能力端口与持久化 | 本文下节 |

可编辑源、PNG 和重建方法见[图示目录](diagrams/README.md)。

## 系统边界与架构堆叠

![Workloom 目标架构：双布局前端、Host 接入、原生核心、能力端口与持久化](diagrams/stack.png)

[交互式架构图](diagrams/stack.html) · [深色预览](diagrams/stack-dark.png) · [可编辑源及导出方法](diagrams/README.md)

图中 PROPOSED 表示目标设计；分层不等于五组微服务。

| 层 | 职责 | 边界 |
| --- | --- | --- |
| 双布局前端 | 导航、持续对话、工具成果、资源配置 | 不持有 Provider 密钥，不直接执行 Shell |
| Host 接入 | 身份、版本化命令、订阅、文件与协作房间 | 每次有副作用的操作在服务端校验 |
| 原生研发核心 | 任务、阶段、决定、授权、成果与验收 | 不把模型回答当作批准或完成事实 |
| 能力端口 | Agent Provider、编辑器、浏览器、项目与检索集成 | 可替换实现，不替换核心权限和审计 |
| 持久化 | 业务状态、长期印记、成果版本、代码与索引 | 原始证据和批准不是可丢弃缓存 |

外部系统包括模型服务、GitHub、项目仓库与受控执行机器。
Workloom 调用 Agent Provider，不代理正常模型流量。
执行器按照自己的配置调用模型服务。

## 一条任务如何穿过系统

1. 用户选择项目与工作台。
2. Agent 提议任务路由和交付范围。
3. Host 核对任务合同与执行权限。
4. 工作台装配当前回合所需能力。
5. Provider 在绑定环境中执行。
6. Host 保存成果版本与实际结果。
7. 审查者按验收条款确认成果。
8. 知识维护服务处理获准的新增材料。

讨论、开发、验收和发布各自保留授权边界。
前端断开不终止 Run；重连按游标恢复显示。
结果未知的外部写入先对账，不从超时推断失败后再次执行。

## 关键约束

- rd-harness 转化为原生方法和程序规则，不依赖旧工程路径运行。
- 一个任务关联多条对话；worktree 是可选执行环境。
- 工作台切换保留对话；新 Skill 从下一回合生效。
- Agent 运行结束、任务完成、人工验收和发布分别记录。
- GitHub 是 Issue 主来源；本地计划不复制其合同。
- Graphify 是代码图谱方向；groma.md 只作阅读参考。
- Magpie 只参考记忆，不引入模型网关或 Proxy。
- 个人记忆默认私有，不自动转为团队共享。
- Yjs 合并草稿，不承担身份认证、批准或业务状态裁决。

## 质量优先级与部署演进

优先保护可恢复执行、准确状态、权限和成果版本。
随后保证单人安装简单、工作台连续使用和可替换接入。
不为尚未出现的多 Host 需求提前建设微服务。

| 阶段 | 目标形态 | 决定升级的证据 |
| --- | --- | --- |
| 技术试点 | 单 Host、双布局、Codex/Pi、真实编辑器 | 选区修改、保存、切换对话和重连可用 |
| 个人可用 | 本机 Web、SQLite、原生任务、GitHub、基本知识维护 | 一次真实迭代从讨论推进到验收 |
| 局域网 | 多浏览器连接单 Host，加入成员权限与共享编辑 | 双账号并发、撤权和备份恢复通过 |
| 多 Agent / 多执行机 | 独立 Actor、Run、预算、工作目录与消息 | 旧租约拒写、交接可追溯、共享资源不冲突 |

详细运行条件见[协作与审计](collaboration.md)。
PostgreSQL 只在写并发、可用性或多 Host 需求出现后评估。

## 实施前仍需解决的事项

具体包组合需要锁定并联调。
编辑器关闭页面后的生命周期需要验证。
Backlog.md 首版范围需要确认；mem0 需要与全文检索基线比较。
这些事项的当前进度和负责人留在 Issue，不在架构正文维护第二套状态。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md)和[生命周期](../handbook/standards/document-lifecycle.md)。
