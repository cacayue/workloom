# 目标架构边界与路线图优化

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)，延续已关闭的 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
输入：`issue-5-local-runtime` / `4b939173be962380a55829a82e84da1f032f53b8`，起始工作树干净。
授权：文档修改、文档检查、本地提交与 Issue 评论；不推送、发布或关闭 Issue。

## 逐文件修改计划

行号对应输入基线；以节名定位修改后的正文。

| 文件 | 原行 / 节 | 修改点 |
| --- | --- | --- |
| [01](../../architecture/01-technology-stack.md) | 8–29 技术表；50 TypeScript；85 协作选型 | 限定 Effect；补单人 OpenPencil 与 iframe 退路；新增中文 FTS5 方案与短词验证 |
| [02](../../architecture/02-runtime-and-providers.md) | 38 开发流程；95 执行契约；120 验收 | 增加决策卡片契约与 Dev 证据门禁；补拒绝、失效证据和失败修复场景 |
| [03](../../architecture/03-workbench-and-tools.md) | 25 模块；60 工具；81 设计；93 验收 | 补测试验收视图与 Bootstrap；分开单人编辑和后续协作 |
| [04](../../architecture/04-collaboration.md) | 9 数据机制；26 个人→局域网；122 验收 | 明确单人字段预留与不实现项；多人机制及验收标明后续阶段 |
| [05](../../architecture/05-project-management.md) | 6 工作项来源；36 验收 | 增加 Thread Checklist、持久恢复与外部合同边界 |
| [06](../../architecture/06-code-intelligence.md) | 10 知识衔接；21 验收 | 定义规则与实现并列偏差及来源、新鲜度、人工决策路径 |
| [07](../../architecture/07-knowledge-memory.md) | 76 唯一来源；126 索引；209 交互；217 验收 | 连接偏差视图与中文索引方案；保留知识维护零审批 |
| [总览](../../architecture/README.md) | 34 图示；102 部署演进 | 替换为 M1–M4 交付路线、验收与 Dogfooding；映射现有 Issue，M5 后置 |

## 直接消费者与保留边界

同步参考索引 08 的 OpenPencil 接入阶段，以及图示 README 和阅读页的待更新说明。
图 01、03、04–05 的新增细节标记待更新；不重绘既有图形，不修改 UI 原件。
保留 INV-01 至 INV-05 与全部既有 Non-Goals。保留旧 ADR 身份，不新增知识审批或全局 Dev 门禁。
检查目录职责与 Workloom Skill 引用；不改产品调用方、测试、夹具、配置、导出或包版本。

## 验证与交付

1. 对比基线，确认公理与既有 Non-Goals 完整保留。
2. 检查架构目录内部链接、锚点、代码围栏及受影响引用方。
3. 通读变更，核对目标状态、授权边界与里程碑验收。
4. 生成阅读页并检查实际渲染，记录图示待更新与未运行的产品验证。
5. 本地提交本次文档，回写 Issue 并回读。
