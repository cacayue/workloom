# ToB 单人/小团队交付工厂架构收敛

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)，延续已关闭的 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
输入：`issue-5-local-runtime` / `0530dc8587a81bd8b41da6152ab44f544937e6db`，起始工作树干净。
授权：文档修改、检查、本地提交与 Issue 回写；不推送、发布或关闭 Issue。

## 逐文件修改计划

| 文件 | 所在章节 | 具体改动 |
| --- | --- | --- |
| [总览](../../architecture/README.md) | 开篇、质量优先级、M1–M4 | 确立 ToB 1–3 人定位；区分 Host 与项目技术栈；定义 Token 效率口径；M2 加画像，M4 聚焦批注验收，M5 改为条件评估 |
| [01](../../architecture/01-technology-stack.md) | 技术表、前端技术栈、协作编辑 | 保留 Effect/FTS5 边界；首版 Markdown 源码、预览/Diff/反链；OpenPencil 以 Agent 生成和人类批注为主 |
| [02](../../architecture/02-runtime-and-providers.md) | 决策卡片、能力协商、实施验收 | 复用卡片与证据门禁；补可选成本路由、隐私/能力/预算约束和真实用量记录 |
| [03](../../architecture/03-workbench-and-tools.md) | Bootstrap、文档面板、设计、测试验收 | 画像→经验匹配→确认落地三步；明确无模型扫描、计划确认与 Host 重启边界；补人工验收记录 |
| [04](../../architecture/04-collaboration.md) | 个人→局域网、评论与验收 | 单 Host 本地操作者加 Git 分支协作；不声称支持多人在线鉴权；排除 Awareness/复杂角色/Hub/Runner |
| [05](../../architecture/05-project-management.md) | Checklist、全局入口、验收 | 保留 Thread 小步清单；聚焦待我决策/待我验收，投影既有对象而非第二任务库 |
| [06](../../architecture/06-code-intelligence.md) | 图谱接入、知识衔接、验收 | Host 先 FTS5 + AST 筛选；限定无模型图谱路径，不把静态线索当业务结论 |
| [07](../../architecture/07-knowledge-memory.md) | 经验、增量读取、文档交互、验收 | 复用个人/团队 Skill 与检查清单；少量上下文与来源按需展开；不共享私人记忆或引入维护审批 |

## 直接消费者与保留边界

保留五条公理与全部既有 Non-Goals 原文。
检查 08、目录职责、ADR 与 Workloom Skill 引用；只改确有语义冲突的直接消费者。
更新图示说明及两份阅读页的待更新提示，不重绘图形，不改 UI 原件。
Bootstrap 确认限定项目接入方案，后续普通知识维护不重复确认；插件配置仍在 Host 重启后生效。
不改产品源码、测试、配置或依赖版本；前轮任务记录由 Git 保留。

## 验证与交付

1. 按新基线检查公理、Non-Goals、内部链接、锚点及目标标签。
2. 通读修改段与直接引用，核对首版、后续阶段和 0 Token 口径。
3. 生成阅读页并检查新增文字实际呈现，记录未运行的产品验证。
4. 本地语义提交，回写 Issue 并回读。
