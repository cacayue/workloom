---
name: verify
description: 独立审查候选、运行门禁和 4A，报告证据与盲区。不代实施或人工签字。
---

# verify

缺候选或验收口径先停。独立于实现上下文，不以低推理档为唯一防线，不改生产、测试或治理。
1. 从原目标与实际差量推导现在该怎么做，再查正文、签字版本与直接消费者，别依赖作者清单。行为变而说明未变即指出；纯间距或等价改名不重写行为说明，仍查引用与原入口。
2. 跑适用门禁和已有套件，迁移用隔离库。按[手册](RUNBOOK.md)和[旅程](USER-JOURNEYS.md#按变更选择旅程)沿原任务找局部通过但用户失败的反例，分报 Story、Host 副作用、人工状态与未证路径。失败交 build。
3. 仅静态抓不到、4A 难触发且会丢数据、串流或跨驱动崩溃时提[4B](../workloom/workloom-test/SKILL.md)具体文件与不变量。

按[停止条件](USER-JOURNEYS.md#何时停止补证)保留原路径缺口。[结项](../../../docs/handbook/workflows/issue-driven-development.md#提交与回写)区分 M1.x 独立验真与 A1/A2 或指定人工项签字。

仅阻塞、跨会话或等授权时逐行交接：stage: verify、done: 实证、gate: 缺口、next: 动作与决定人。
