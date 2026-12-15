# Workloom

**以专业工作台推进软件研发的个人 Agent 助手。**

A skill-powered workspace for software design and delivery.

Workloom 希望减少使用编码 Agent 前的准备工作。
任务按需进入专业工作台，装配对应技能、工具与成果视图。
同一个任务可以跨工作台推进，并在中断后继续。

> 本机运行时底座与统一对话工作台（`apps/server`、`apps/desktop`、`packages/contracts`、`packages/provider-core`）已进入分阶段迭代。各领域与体验里程碑交付状态见 [全局路线图](ROADMAP.md)；当前进度用 `pnpm pm:status` 查看。

## 产品方向

- **项目管理工作台**：组织目标、迭代、任务与依赖。
- **业务设计工作台**：讨论需求，用图示呈现方案并记录确认结果。
- **UI/UX 工作台**：查看设计稿、批注与交接成果。
- **开发工作台**：调用编码 Agent，执行实现、检查与变更审查。
- **共享记忆**：保存跨任务可复用的决策与项目知识。

以上是规划能力，不代表已实现功能。

## 工作方式

Skill 定义专业方法，工作台提供对应界面。
默认对话直接执行，知识按任务推荐 Skill。
显式进入研发工作台后，才选择轻量或标准开发流程。
从[用户问题](docs/README.md#按任务查找)找产品说明、设计与工程依据。项目文档维护当前正文，Git 保存历史。

- 默认装配一组能力，减少手工启动和连接步骤。
- 通过插件替换工具，不绑定单一项目管理后端。
- 标准工作台按需借鉴 [RD Harness 方法](SourceProject/skills/rd-harness-auto.source.md)，不加载旧仓工作流。
- [默认 Host](apps/server/src/host-program.ts) 已接入 Codex、Pi 和 Antigravity；能否运行取决于[本机实例与所选模型](docs/product/README.md#登录与用量)。

## 阅读入口

Linux x64 桌面候选：在仓库根运行 `pnpm desktop:package` 生成 deb 和 AppImage。[安装、数据迁入与离线恢复](apps/desktop/README.md)。

| 入口 | 内容 |
| --- | --- |
| [全局路线图](ROADMAP.md) | 当前、候选和已交付的产品里程碑与范围边界 |
| [本地工作项](docs/work/) | 运行 `pnpm pm:status` 查看当前进度、待验收项和漂移提示 |
| [项目文档](docs/README.md) | 正式知识与任务材料导航 |
| [目标架构](docs/architecture/README.md) | 总览、技术栈、运行、协作与知识专题 |
| [UI 设计](ui-design/README.md) | 当前设计原件、预览和交互 |
| [Agent 能力](.agents/README.md) | 技能、接入与维护边界 |
| [执行证据](artifacts/README.md) | 运行证据与安全保留规则 |
| [工作区规则](AGENTS.md) | 输出约定、资料边界与维护规则 |
| [参考项目索引](Reference/README.md) | Agent、设计、记忆和工程工具的分类索引 |
| [参考项目说明](Reference/catalog/) | 可随仓库保存的项目摘要 |
| [软件工程参考库](SourceProject/README.md) | 提炼的流程、规范、工具与案例 |

`Design/` 保留只读设计参考；当前产品设计使用 `ui-design/`。[活动技能库](.agents/skills/README.md) 提供 Workloom 开发、交付和通用方法入口。
仓库包含活动技能库、设计参考文档与精选工程参考库。
这些资料和技能不等同于已发布的产品能力。

## 本地资料与 Git

本地第三方源码、原始工程快照、依赖和私有资料由 `.gitignore` 排除。
克隆仓库不会自动获得被忽略的源码和本机配置。
按参考索引查看来源，不要将本地参考项目整体加入提交。

本地目录可以继续使用 `MyAgent`，无需与 GitHub 仓库名一致。
GitHub 仓库名称使用 `workloom`。

## 检查参考目录

在仓库根目录执行：

```bash
node Reference/check-index.mts --catalog
```

此命令检查参考目录，不验证 Workloom 产品功能。

## 许可与来源

第三方资料保留其原有许可与来源约束。
本项目尚未选定统一开源许可证。

## 开始开发

除符合条件的直修外，开发先绑定[本地工作项](docs/work/)，按[交付流程](docs/handbook/workflows/issue-driven-development.md)核对授权。进度和验收以本地记录为准，GitHub Issue 是单向镜像。

阅读 [开发流程](docs/handbook/workflows/issue-driven-development.md)、[目录职责](docs/handbook/repository-layout.md) 和 [文档生命周期](docs/handbook/standards/document-lifecycle.md)。应用与共享包源码分别位于 `apps/` 与 `packages/`（职责与边界见 [应用目录](apps/AGENTS.md) 与 [共享包职责](packages/AGENTS.md)）。
