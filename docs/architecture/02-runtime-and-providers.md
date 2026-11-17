# 02 原生研发核心与 Agent Provider

目标架构；尚未实现。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
[返回总览](README.md)。

## 领域对象与身份

```text
Workspace | 个人版也有稳定身份与权限边界
  Project | 一个业务项目，可关联多个仓库
    WorkItem | 目标、依赖、验收条件
      Thread | 多条独立对话，共享成果引用
        Run / Attempt | Provider、原生会话、执行记录
      Artifact / Revision | 文档、设计、代码候选与证据
      ReviewThread / Decision / Approval | 评论、决定与版本确认
Environment | 执行机器及其路径、凭据和进程
  Checkout / Worktree | Run 可选绑定，不强迫讨论先建 worktree
```

项目树、最近、待处理只是相同 Thread 的不同查询。
任务完成度来自交付单元与验收条件，不来自对话数量。
WorkItem 保存外部引用、批准快照和交付关系。
外部业务状态按[项目管理](05-project-management.md)的来源读取。
Workloom 的执行阶段不覆盖 GitHub Issue 状态。

## rd-harness 原生化

rd-harness 的价值不只是 Skill 文本。它已经区分路由、合同、授权和证据。
原生化应保留这些含义，再替换宿主路径和脚本入口。

| 现有能力 | 转化后的原生能力 | 由谁负责 |
|---|---|---|
| verification / LIGHT / STANDARD 路由 | IntentRouter + DeliveryMode | Agent 提议；程序校验适用条件 |
| PM / UI / Contract | 问题、决定、设计版本、交付合同 | 专业 Skill 产出；人确认规则 |
| Main Flow / Plan / Units | 目标、依赖与交付单元 | 薄任务协调层持久保存 |
| Review 与执行许可 | Approval + ScopeGrant | 后端验证版本、主体和范围 |
| Develop / Capability Contract | RunSpec + CapabilitySnapshot | 执行器执行；工具层约束资源 |
| Stage Result / Evidence | StageResult + EvidenceRef | 程序检查完整性；验收者判断结果 |
| Checkpoint / Decision 日志 | 审计事件 + 当前状态 | 后端负责恢复和追溯 |
| Release | 独立授权动作 | 不从开发成功自动推导 |

原生版本继续保留直接验证入口。小修复走 LIGHT，不强迫进入完整规划。
STANDARD 保留 PM、UI、Contract、Plan、Review、Develop、Accept 的按需路由。
Release 仍需单独授权。

### 研发流程图

![图 01 · 目标研发流程：三种路由汇入授权检查，执行结果进入恢复、对账或验收](diagrams/delivery-flow.png)

[放大 SVG](diagrams/delivery-flow.svg) · [Mermaid 源](diagrams/delivery-flow.mmd) · [三图总览](diagrams/index.html)

Agent 提议路由，Host 校验适用条件。
直接验证不授予修复权限；STANDARD 各阶段按需进入。
图中的确认只检查当前范围要求的确认，不增加全流程前置条件。
汇合处展示执行前检查；准备阶段的工具动作仍须逐项校验权限。
正常返回表示执行有确定结果，不表示检查通过或任务已验收。
失败或停止后保存成果与检查点，恢复前重新校验授权。
副作用结果未知时先对账；未查明时保持未知，不盲目重做。
验收不通过时记录缺口，获准后再进入路由。
验收通过不自动发布，也不自动关闭 GitHub Issue。
虚线表示有条件的后续动作，不是必经阶段。

## 三层分工

**Skill** 提供分析方法、提示模板与检查清单。
**程序核心** 保存依赖、版本与权限，拒绝不合法的状态更新。
**Provider** 负责模型调用与执行回合，不拥有业务验收权。

例如：“设计已确认”不能只靠 Agent 写一句话。
后端必须找到对应设计 Revision、批准主体和批准范围。
新版本不覆盖旧批准；新版本需要新的判断。

## Agent 接入不需要模型网关

- **Agent Provider**：Codex、Pi、DSH、ACP Agent。拥有执行回合和原生会话。
- **Model Provider**：执行器使用的模型 API。提供推理，不负责项目任务。

模型配置沿用执行器支持的接入方式。Workloom 不增加统一模型网关。
Magpie 仅作为记忆参考；记忆通过运行事件、工具和上下文装配接入。
首版建议接通当前使用的 Codex 与 Pi，再用一个 ACP Agent 验证通用接入。
DSH 后续通过其 SDK/协议适配，不把整套 DSH 运行循环装进协调层。

## 能力协商

适配器报告：启动、停止、恢复、图片、工具、审批、计划、分叉和回滚能力。
界面只开放真实支持的动作。拒绝权限必须能传到执行器。
切换 Provider 保留任务与成果，但创建新的原生会话。
跨 Provider 交接使用已确认决定、当前任务和成果引用。
不声称迁移私有推理或内部执行状态。

[ACP](https://agentclientprotocol.com/protocol/overview) 负责 Client 与 Agent 通信。
MCP 负责 Agent 与工具通信。二者都不替代多 Agent 任务协调。
Workloom 的任务、审查和消息服务保存协作事实。
这些是领域边界，实际 API 路径在实施时定义。

## 执行与恢复契约

客户端提交命令，Host 校验主体、资源、版本与授权。
Host 持久保存执行意图，执行器回传真实结果。
业务状态与副作用的事务边界见[协作与审计](04-collaboration.md)。

| 对象 | 必须区分的状态或含义 |
| --- | --- |
| WorkItem | 已规划、执行中、待验收、已验收；不得由 Run 结束直接置为已验收 |
| Run / Attempt | 执行、等待授权、停止、失败与结果未知；重试有独立 Attempt |
| Approval | 主体、范围、成果版本和撤销状态；不是无限期执行许可 |
| ScopeGrant | 动作、资源、期限与预算；业务规则确认不扩大工具权限 |
| EvidenceRef | 来源、候选版本、检查范围和结果；缺失证据不记为通过 |

这些是语义要求，不是已经冻结的状态枚举或数据库表。
重连读取快照和事件游标，不重新启动已存在的 Run。
已完成动作复用其结果；结果未知的副作用先对账。
停止请求传递到 Provider，并记录是否真正停止。
不支持中断时明确显示限制，不能提前标记停止成功。
撤销授权后不得以自动恢复为由重新执行。

Provider 能力通过同一组契约测试验证。
测试覆盖启动、拒绝权限、停止、掉线重连和结果未知。
不支持的能力返回明确状态，不静默改用另一执行器。
