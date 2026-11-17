# 00 Workloom 目标架构

**前后端分离，一个 Host 承担运行协调，研发流程显式启用。**
默认对话直接执行，Skill 按需推荐。局域网版共享对象，多 Agent 隔离执行。

本文是总览，专题是各模块的唯一架构正文。
本目录描述目标设计，不代表产品已经实现或技术组合已经联调。
当前状态、待决项与验收见 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
重要取舍见 [运行边界 ADR 0002](../decisions/0002-optional-flow-and-document-source.md)与[知识库修订 ADR 0003](../decisions/0003-agent-knowledge-without-approval.md)。

## 先读总览，再读所需专题

| 编号 | 专题 | 回答的问题 |
| --- | --- | --- |
| 01 | [技术栈与构建边界](01-technology-stack.md) | 前后端如何独立构建，使用哪些候选组件，版本如何约束 |
| 02 | [运行核心与可选研发流程](02-runtime-and-providers.md) | 默认执行与工作台如何分开，轻量流程如何结束，失败如何恢复 |
| 03 | [工作台、插件与工具](03-workbench-and-tools.md) | 双布局如何共享对话，设计、文档、终端与浏览器如何接入 |
| 04 | [协作、评论与审计](04-collaboration.md) | 局域网、多 Agent、Yjs、决定和沟通如何留下可追溯记录 |
| 05 | [项目管理](05-project-management.md) | GitHub、Backlog.md、Workloom 分别拥有哪些数据 |
| 06 | [代码图谱](06-code-intelligence.md) | Graphify 如何提供源码关系，如何处理过期与权限 |
| 07 | [知识与记忆](07-knowledge-memory.md) | 知识能力组合、资料生命周期与旧内容停止召回 |
| 08 | [参考采纳索引](08-references.md) | 各参考项目用于哪里，哪些能力不引入 |

UI 行为与视觉规则继续由 [当前设计](../../ui-design/features/workbench/README.md)维护。
架构不复制尺寸和 tokens，也不修改已接受的设计原件。
本轮新增流程选择和文档反链交互属于目标要求，尚未回写 UI 原件。

## 用三张图阅读架构

[打开图示总览](diagrams/index.html)。三张图都描述目标设计。

| 图示 | 阅读重点 | 所属正文 |
| --- | --- | --- |
| [图 01 · 研发流程图](diagrams/delivery-flow.svg) | 默认直接执行；工作台内选择轻量后端、轻量 UI 或标准开发 | [运行核心](02-runtime-and-providers.md) |
| [图 02 · 协作泳道图](diagrams/collaboration-swimlane.svg) | 人、Host、Agent、文件之间的增量维护与索引交接 | [协作与审计](04-collaboration.md) |
| [图 03 · 架构堆叠图](diagrams/stack.html) | 前端、Host、原生核心、能力端口与持久化 | 本文下节 |

可编辑源、PNG 和重建方法见[图示目录](diagrams/README.md)。

知识专题另提供[图 04–06：知识架构、维护流程与生命周期](diagrams/knowledge.html)。
正文保存即用，历史只显式追溯；旧片段与摘要停止默认召回。

## 系统边界与架构堆叠

![图 03 · Workloom 目标架构：双布局前端、Host 接入、原生核心、能力端口与持久化](diagrams/stack.png)

[交互式架构图](diagrams/stack.html) · [深色预览](diagrams/stack-dark.png) · [可编辑源及导出方法](diagrams/README.md)

图中 PROPOSED 表示目标设计；分层不等于五组微服务。

| 层 | 职责 | 边界 |
| --- | --- | --- |
| 双布局前端 | 导航、持续对话、工具成果、资源配置 | 不持有 Provider 密钥，不直接执行 Shell |
| Host 接入 | 身份、版本化命令、订阅、文件与协作房间 | 每次有副作用的操作在服务端校验 |
| 运行核心与可选流程 | 对话、运行、恢复；工作台内的开发阶段 | 不强迫普通任务创建阶段合同 |
| 能力端口 | Agent Provider、编辑器、浏览器、项目与检索集成 | 可替换实现，不替换核心权限和审计 |
| 持久化 | Markdown、Git、运行记录与派生索引 | 评论、原始证据和私人记忆不是缓存 |

外部系统包括模型服务、GitHub、项目仓库与受控执行机器。
Workloom 调用 Agent Provider，不代理正常模型流量。
执行器按照自己的配置调用模型服务。

## 一条任务如何穿过系统

1. 用户在项目中发起对话。
2. Agent 按任务读取知识并推荐 Skill。
3. Host 检查实际动作所需权限。
4. Provider 在绑定环境中执行。
5. Host 保存实际结果与恢复信息。
6. 有知识变化时更新相关正文。
7. 程序刷新链接与搜索索引。

只有用户选择研发工作台后，才创建开发流程。
轻量后端使用 PM → Plan → Dev。轻量 UI 使用 PM → UI → Plan → Dev。
标准流程沿用现有按需阶段。具体完成条件见专题 02。

讨论、开发、验收和发布各自保留授权边界。
前端断开不终止 Run；重连按游标恢复显示。
结果未知的外部写入先对账，不从超时推断失败后再次执行。

## 关键约束

- rd-harness 的标准方法仅在所选工作台启用，不成为普通对话门禁。
- 一个任务可关联多条对话；普通对话不强迫建任务，worktree 按需绑定。
- 工作台切换保留对话；新 Skill 从下一回合生效。
- Agent 运行结束、任务完成、人工验收和发布分别记录。
- GitHub 是 Issue 主来源；本地计划不复制其合同。
- Graphify 是代码图谱方向；groma.md 只作阅读参考。
- Magpie 只参考记忆，不引入模型网关或 Proxy。
- 个人记忆默认私有，不自动转为团队共享。
- Markdown 当前正文唯一；Git 保存历史，双链、属性和标签索引可重建。
- 知识库不设计审批流程；文档删除仅做操作确认，缓存自动清理重建。
- Yjs 用于设计及后续协作，不与 Markdown 建立两份可写真相。

## 质量优先级与部署演进

优先保护可恢复执行、准确状态、权限和文件内容。
随后保证单人安装简单、工作台连续使用和可替换接入。
不为尚未出现的多 Host 需求提前建设微服务。

| 阶段 | 目标形态 | 决定升级的证据 |
| --- | --- | --- |
| 技术试点 | 单 Host、双布局、Codex/Pi、真实编辑器 | 选区修改、保存、切换对话和重连可用 |
| 个人可用 | 本机 Web、SQLite、原生任务、GitHub、基本知识维护 | 普通任务无阶段门禁；所选轻量迭代可完成 |
| 局域网 | 多浏览器连接单 Host，加入成员权限与共享编辑 | 双账号并发、撤权和备份恢复通过 |
| 多 Agent / 多执行机 | 独立 Actor、Run、预算、工作目录与消息 | 旧租约拒写、交接可追溯、共享资源不冲突 |

详细运行条件见[协作与审计](04-collaboration.md)。
PostgreSQL 只在写并发、可用性或多 Host 需求出现后评估。

## 实施前仍需解决的事项

具体包组合需要锁定并联调。
编辑器关闭页面后的生命周期需要验证。
Backlog.md 首版范围需要确认。
Markdown 无损编辑、中文检索、反链与并行写入需要试点。
语义检索仅在全文基线出现缺口后评估 memsearch 或 mem0。
这些事项的当前进度和负责人留在 Issue，不在架构正文维护第二套状态。

文档维护遵循 [父级规则](../AGENTS.md)、[局部规则](AGENTS.md)和[生命周期](../handbook/standards/document-lifecycle.md)。
