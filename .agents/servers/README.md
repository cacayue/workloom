# 研发工具服务

承载自行维护的研发工具服务源码。每个实际服务说明入口、配置、依赖、测试、启动停止、健康检查及恢复方式。产品内置服务随产品源码管理。

[Visual Answer 运行时](visual-answer-runtime/package.json)提供随任务调用的 HTML、Stack、Mermaid 与 Excalidraw 渲染器。安装与运行见[技能指南](../skills/thinking-and-planning/visual-answer/references/backends.md)。

## 维护边界

已登记 [decision-router](decision-router/README.md)，用于研发期本地决策评分。仓内存在实现不代表服务默认运行或已被宿主加载。禁止把第三方源码复制到本目录；新增常驻服务须明确 owner 和生命周期，避免影响用户会话。

遵循 [父级 AGENTS](../AGENTS.md) 和 [文档生命周期](../../docs/handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
