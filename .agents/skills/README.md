# Workloom 本地技能库

## 从任务选入口

- **自动导引总入口**：从 [workloom-guide](workloom-guide/SKILL.md) 按设计、拆票、实现、审查或验证的当前任务选路。默认只跑已有验证；写测试须由任务合同或用户本轮明确授权。
- **Workloom 开发**：从 [Workloom 技能目录](workloom/README.md) 选择工程工具链、UI 设计、前端接线、Host、测试、构建或部署入口。项目规则优先于上游方法。
- **Issue、worktree 与 Git**：从 [交付操作](delivery-operations/README.md) 选择入口。流程正文见 [Issue 驱动开发](../../docs/handbook/workflows/issue-driven-development.md)。
- **其他方法**：从 [任务与来源索引](SKILLS_INDEX.md) 找入口，再按任务读取 [活动目录](CATALOG.md) 中的 `SKILL.md`。

## 活动技能与参考的边界

活动目录登记 Workloom 随仓维护的技能。厂商专项、旧仓执行链和低频套件不随仓加载；需要时从明确来源按需使用。[软件工程参考库](../../SourceProject/skills/README.md) 保存旧流程的阅读副本，不注册技能。

活动技能由 1 个根目录自动导引入口（`workloom-guide`）与七个主题目录组织；维护后运行 `pnpm skills:check`。外部来源和固定版本见 [同步清单](sources.json)。

维护时遵循 [Agent 资产规则](../AGENTS.md)，同步两份索引并核对引用。目录登记、宿主发现和实际调用是三种证据。用户级技能和插件由宿主管理。
