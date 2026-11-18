# 02 运行核心、可选研发流程与 Agent Provider

目标架构；尚未实现。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
[返回总览](README.md)。

## 默认直接执行，工作台按需启用

普通对话直接使用 Agent Provider。知识提供相关 Skill 推荐，不自动创建研发阶段。
Bug 修复、独立验证、解释和调查留在普通模式。
用户明确选择研发工作台后，才选择轻量或标准开发流程。
切换布局、查看文档或打开工具不等于启动流程。

默认不添加阶段合同、设计批准或验收表单。
项目已有规则、文件权限、凭据保护和危险动作确认继续生效。
只授权验证时不执行修复；请求修复时不要求另走开发流程。
真实缺项影响当前动作时才请求用户决定。

## 领域对象与身份

```text
Workspace / Project | 身份、仓库与项目范围
  Thread | 独立对话；可直接关联 Issue，或按需关联 WorkItem
    Run / Attempt | Provider、原生会话、实际执行与恢复
  WorkItem | 按需记录独立工作或实施拆分；不复制已有 Issue 的合同
  DevelopmentFlow | 按显式选择启动；可围绕 Issue 或 WorkItem 组织阶段
Environment / Checkout | 执行机器、路径与工作副本
DocumentRef | 仓库、checkout、路径；历史引用另带 commit
Artifact / EvidenceRef | 设计成果、运行产物与检查结果
ReviewThread / Decision | 按需保存评论和实际决定
```

项目树、最近和待处理是同一组对象的不同视图。
普通 Thread 不要求绑定 Issue 或创建 WorkItem。项目规则要求绑定 Issue 时，按项目规则执行。
已有 GitHub Issue 时，Thread 可以直接关联该 Issue，不要求另建同义 WorkItem。
一个 Issue 可以关联多个 Thread。重试或新开 Thread 不创建新的 Issue。
目标、验收条件和关闭状态以 Issue 为准，来源见[项目管理](05-project-management.md)。
worktree 是可选执行环境；并行写代码时按所有权隔离。
Markdown 当前正文和 Git 历史不再包装成文档 Revision 系统。
设计协作快照与运行证据仍按其资源类型保留。

## 研发工作台中的开发流程

| 选择 | 阶段 | 适用边界 |
| --- | --- | --- |
| 轻量后端 | PM → Plan → Dev | 不改变 UI 的有界业务调整 |
| 轻量 UI | PM → UI → Plan → Dev | 包含交互的小功能迭代；可同时修改后端 |
| 标准开发 | PM / UI / Contract / Plan / Review / Develop / Accept | 沿用现有按需阶段，处理复杂依赖与大型交付 |

PM 明确目标、范围、业务规则和验收条件。
UI 补充受影响页面、交互和状态，不重做无关设计。
Plan 明确修改范围、依赖和验证动作。
Dev 包含实施、测试、必要审查、失败修复和相关文档同步。
轻量流程不另建 Contract、Review、Accept 阶段。
阶段有完成条件，不等于每阶段都需要人工点击批准。
已有输入足够时继续执行；真实业务分歧才停下询问。

普通修复与独立验证不是开发流程的模式。
Dev 的检查失败由 Dev 原地修复，不退出工作台重新路由。
纯后端任务出现 UI 变化时重新确认范围，并切换到轻量 UI。
轻量任务出现重大跨模块依赖或迁移风险时，提出标准流程建议。
未经用户选择，不静默升级流程或生成整套阶段文档。
Release 不是上述流程的自动后继，发布仍遵循实际授权。

### 研发流程图

![图 01 · 默认直接执行；显式进入研发工作台后选择轻量后端、轻量 UI 或标准开发](diagrams/delivery-flow.png)

[放大 SVG](diagrams/delivery-flow.svg) · [Mermaid 源](diagrams/delivery-flow.mmd) · [三图总览](diagrams/index.html)

图中的 Dev 表示实施与验证闭环。检查失败留在该阶段处理。
所有模式共享运行恢复机制，不共享强制研发合同。
返回结果不等于检查通过，也不自动发布或关闭 Issue。

## Skill、工作台与核心的分工

| 层 | 职责 | 不承担的职责 |
| --- | --- | --- |
| Skill | 调试、验证、文档维护和专业方法 | 不强制启动阶段，不扩大工具权限 |
| 研发工作台 | 用户选择的阶段、输入、产出与进度 | 不接管普通对话，不要求每任务形成整套材料 |
| 运行核心 | Thread、Run、Provider、资源权限和恢复 | 不将所有任务转换为研发状态机 |
| 文档与记忆 | 当前正文、来源引用、检索与增量整理 | 不形成第二份规则或额外审批链 |

本地 rd-harness 的 PM 等 Skill 依赖共享合同和固定模板。
轻量工作台不能直接调用这些重型入口再隐藏阶段按钮。
实施时复用目标、范围、设计、计划与检查方法，隔离标准流程的前置合同。
标准工作台保留既有阶段能力，不依赖旧工程路径运行。
本次仅确定架构边界，不修改现有活动 Skill。

## Agent 接入不需要模型网关

Agent Provider 包括 Codex、Pi、DSH 和 ACP Agent，负责执行回合与原生会话。
Model Provider 是执行器调用的模型 API，不负责任务验收。
模型配置沿用执行器的接入方式，Workloom 不增加模型网关或 Proxy。
Magpie 仅作记忆参考。

首版接通 Codex 与 Pi，再以一个 ACP Agent 验证通用接入。
DSH 后续通过 SDK 或协议适配，不嵌入另一套宿主运行循环。
[ACP](https://agentclientprotocol.com/protocol/overview) 负责 Client 与 Agent 通信；MCP 负责 Agent 与工具通信。
二者均不替代 Workloom 的运行所有权和实际协作记录。

## 能力协商

适配器报告启动、停止、恢复、图片、工具、审批、计划、分叉和回滚能力。
界面只开放真实支持的动作。拒绝权限必须能传到执行器。
切换 Provider 保留任务和成果引用，但创建新的原生会话。
交接使用当前目标、相关文档和实际结果，不声称迁移私有推理。

## 执行与恢复契约

Host 按动作检查主体、资源、项目规则和 Provider 权限。
检查不是统一的人工审批步骤；权限已足够时直接执行。
Host 保存执行意图，执行器返回真实结果。
事务与外部副作用边界见[协作专题](04-collaboration.md)。

| 对象 | 必须保留的含义 |
| --- | --- |
| Run / Attempt | 记录受理、执行、等待授权、停止、失败与结果未知；区分 Provider 回合结束和必要后处理结束 |
| Issue | 记录交付目标、验收条件和关闭状态；Run 结束不自动验收或关闭 Issue |
| WorkItem / DevelopmentFlow | 按需记录本地工作或阶段的完成条件；不替代关联 Issue 的验收条件 |
| 权限与决定 | 只记录实际需要的主体、范围和撤销状态，不由文档版本推导权限 |
| DocumentRef | 当前工作区文件或准确历史 commit/path；未提交内容不冒充 HEAD |
| EvidenceRef | 来源、代码候选、检查范围和实际结果；未执行不得记为通过 |

重连读取现有 Run，不重新启动已存在的任务。
失败或停止后保留成果和检查点，恢复须在有效权限内进行。
未知外部写入先对账，不从超时推断失败后重做。
停止请求传到 Provider；不支持中断时明确显示限制。
撤权后不自动续跑，不静默切换到另一执行器绕过拒绝。

## 实施验收场景

1. 在普通对话修复 Bug，确认未创建研发阶段。
2. 进入研发工作台，分别运行两种轻量路径。
3. 在 Dev 制造检查失败，确认在原阶段修复。
4. 选择标准流程，核对既有阶段输入与产出。
5. 拒绝工具权限，核对 Provider 未执行对应动作。
6. 停止并重连 Run，核对恢复与未知结果处理。
7. 从已有 Issue 开启 Thread，确认未创建重复 WorkItem。
8. 完成已关联 Issue 的 Run，确认未自动验收、发布或关闭 Issue。

上述场景是产品实施要求，不是本次文档检查结果。
