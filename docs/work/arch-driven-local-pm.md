---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/05-project-management.md#本地台账与执行记录各有真相
status: open
ref: https://github.com/cacayue/workloom/issues/276
---

# [Refactor][Foundation] 从根因重构架构文档驱动的本地项目管理与旧账本迁移体系（Arch-PM）

## 验收标准

- [ ] 离线可从里程碑和工作项得到确定性视图；检查能指出断链、架构漂移和缺少验收证据的完成记录。
- [ ] 所有消费者切换后退役旧账本，单向同步不重复建单、不覆盖评论、不提前关闭待验收项；全仓检查与已有测试通过。

## 执行步骤（Tasks）

- [x] 确定四层模型、滚动规划与单向镜像边界。
- [ ] 迁移历史数据；实现 scan、check、view、new，切换故事板、门禁与进度视图。
- [ ] 归档滞留计划并退役旧入口；接入可选 GitHub 同步与里程碑工作流。

## 验收证据

[ADR 0021](../decisions/0021-arch-driven-local-pm.md) 已接受；各切片的交付条件见[实施计划](../plans/active/2026-12-10-issue-276-arch-driven-local-pm/PLAN.md#验收与坐标)。
