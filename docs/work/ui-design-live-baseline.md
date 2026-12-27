---
milestone: M1.10
feature: foundation
status: verifying
arch:
  - ui-design/DESIGN.md#1-设计原则
ref: https://github.com/cacayue/workloom/issues/663
---

# [治理] UI 改版以正式界面的实际表现为基线

排版复盘发现，旧正文实际已是 15px / 24px；仅看样式推断会误判问题。接入后，旧规则仍会把二级标题压回正文大小。改版应先在正式界面确认问题，再用 Story 比较候选。仅更新设计技能，不改产品或门禁。

## 验收标准

- [x] 改版先从正式界面找能推翻优化判断的反例，以实际渲染和交互为基线。
- [x] 同数据、同窗口、同主题比较前后；无法复现的状态标明模拟，不当作现状证据。
- [x] 保留草图、同构 Story、人工签字与正式接线的既有边界。

## 执行步骤（Tasks）

- [x] 在设计技能的默认内容决策段补充基线规则，保留后续签字和接线要求。

## 验收证据

规则见 [workloom-ui-design](../../.agents/skills/workloom/workloom-ui-design/SKILL.md#决定默认显示什么)。实际采用效果在下一次适用改版中观察。
