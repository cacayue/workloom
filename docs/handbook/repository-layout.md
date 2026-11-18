# 目录职责

一个事实只有一个现行正文。分类目录已建立维护入口；具体主题、功能和服务随首份真实内容建立，不生成空目录或虚构实现。

| 位置 | 职责 |
| --- | --- |
| README.md / AGENTS.md | 人的导航 / Agent 执行规则 |
| docs/product/ | 产品目标、稳定业务规则、使用说明 |
| docs/architecture/ | 当前架构、模块、接口与数据流；目标架构明确标注 |
| docs/decisions/ | 重要技术取舍、理由、后果、批准和替代关系 |
| docs/rfcs/ | 跨模块、需独立评审的提案；普通讨论留原任务 |
| docs/lessons/ | 产品、开发、测试和发布经验 |
| docs/handbook/ | 已采用的流程和规范 |
| docs/work-items/issue-N/ | 当前讨论稿、详细计划、评审与验证说明 |
| ui-design/system/ | 共享视觉约定和设计资产 |
| ui-design/features/功能名/ | 当前一套设计原件、预览、交互说明 |
| .agents/skills/ | 当前活动技能 |
| .agents/notes/ | Agent 工具、技能和宿主操作经验 |
| .agents/policies/ | 有明确消费者的机器策略 |
| .agents/mcp/ | 无密钥接入模板、工具清单和说明 |
| .agents/servers/ | 自维护的研发工具服务源码 |
| artifacts/issue-N/run/ | 执行日志、截图、测试结果；按敏感性和体积选择 Git 或受控外部存储 |
| Design/（可选） | 若本地存在，作只读设计研究资料；现行设计维护在 ui-design/ |
| [Reference/](../../Reference/AGENTS.md) | 按领域登记第三方项目；只维护索引、catalog 和校验工具 |
| [SourceProject/](../../SourceProject/AGENTS.md) | 工程参考库；原项目指令不自动启用 |

源码、组件、tokens 和测试由未来选定的产品技术栈决定，源码维护实现真值。Workloom 用户的运行数据与记忆属于产品数据存储，不进入 .agents/notes。

[根 AGENTS.md](../../AGENTS.md) 维护全仓约束和任务路由。文档、UI、Agent 资产、证据和参考子域只补局部规则。仅当子域（含未来产品源码目录 `apps/`、`packages/`）存在独立强约束且有真实资产时，才新增局部 `AGENTS.md`；子目录不得复制父级规则。
