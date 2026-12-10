# ADR 0004：可选插件在 Host 启动时装配

日期：2026-11-18。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
状态：按用户要求补充的目标架构，尚未实现。

## 决定与范围

UI/UX 工作台、研发工作台和项目管理是可选插件。核心普通对话不依赖这些插件。
启停配置在 Host 重启后生效。装配与生命周期由[工作台专题](../architecture/03-workbench-and-tools.md)维护；各工作台在启动装配期向极薄多 Agent 协作底座注册默认 `Crew` 与工具包的边界经 [ADR 0020](0020-workbench-step-orchestrator-and-interaction-boundaries.md) 增补。
本决定细化 [ADR 0002](0002-optional-flow-and-document-source.md) 的 D2、D3，不改变显式选择流程与核心权限所有权。
本决定限定 [ADR 0001](0001-native-workbench-boundaries.md) 的 D5 中 GitHub 的适用范围：本仓和首版集成采用 GitHub；产品按项目选择工作项来源。唯一权威来源及其余条款不变。
[项目管理专题](../architecture/05-project-management.md)维护来源和数据归属。Backlog.md 不作为首版接入条件。

## 原因、代价与重议条件

硬编码 GitHub 或强制研发流程会阻断有不同管理系统的项目。
只隐藏界面入口不能撤销 Host 能力。运行中热替换会增加活动运行、资源清理与历史引用的协调成本。
采用启动装配与显式扩展点。配置变更需要重启 Host，但无需维持两套插件状态同时运行。
只有重启成本成为实测运维障碍，才评估热切换。只有存在真实的第三方分发需求，才评估外部插件协议与隔离。
