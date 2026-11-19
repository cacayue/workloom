# 行动收件箱架构验证

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)。基线：`e2d58ac7056a1509b3ec0799811294c110dd0e61`；范围见[计划](plan.md)。前轮记录由 Git 保存。

## 内容与一致性检查

- 05 明确本地 Markdown 默认可用、外部合同可选；未取消本仓 GitHub Issue-first。仅借鉴 Backlog.md，不新增安装依赖。
- 本地台账与 Thread Checklist 分开持有各自内容；文件条目不镜像到另一份可写清单。执行状态由 Host 持有，不宣称 Git 是跨 Host 调度锁。
- Queue/Blocked/Review 表示行动类别，不替代 Run 状态；批量决策逐项校验，危险动作仍使用原授权契约。
- 人类验收、台账勾选和外部关闭分离；缺失/失败证据及候选变化不伪装通过。普通对话不强制进入研发流程。
- 02、03、04、README 统一行动收件箱术语与链接；旧“待我决策与待我验收”锚点保留。M3 包含本地台账、GitHub 可选适配与三态入口。
- 对照 ADR 0004、目录职责、既有插件 Non-Goals：文件能力默认可用，聚合视图与外部集成按需启用，停用后原记录仍可访问。活动 Skill 与历史 ADR 无需改动。
- 全部正文仍为目标架构；未新增版本锁定或产品代码。UI 原件未修改，行动收件箱属于待同步目标交互。

## 检查方法

执行 `python3 .local/issue-23/check_inbox_docs.py`，检查本地链接/锚点、围栏、目标标签与基线公理/Non-Goals 原文；输出留在 `.local/issue-23/inbox-check-docs.txt`。
检查通过：17 份文件、328 个本地链接/锚点；117 行公理与 Non-Goals 原文保留，`git diff --check` 通过。
人工通读 05 与相关改动，核对来源、权限、派发去重、离线与插件关闭行为。
图示阅读页重新生成，0 STE 警告；新增提示说明原图未反映本地台账及行动收件箱，差异见[待更新项](../../architecture/diagrams/README.md#待更新项)。

Chrome 1280 × 1100 截图目视检查新增提示与导航，无文字裁切；截图归入 `.local/issue-23/inbox-index.png`。此次仅检查阅读页，不代表原图或产品界面已更新。

## 未运行与后续

未运行产品构建、Markdown 任务解析、派发去重、离线 Provider、批量权限或业务验收测试；正文场景是后续要求，不是运行通过证据。
实施 owner 按 05 场景验证；UI/图示 owner 在对应任务同步原件和导出物。本轮不推送、合并、发布或关闭 Issue。
