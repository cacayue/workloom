---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/735
---

# [Fix] 对话去重并区分请求模型与实际执行模型

## 验收标准

- [ ] 正文内联引用不重复展示，旧消息无对应引用时保留提示。对话、运行和成员详情不再逐项展示技能采用回执。
- [ ] 结构化技能后接中文不误报，手输技能和驱动证据仍记录。成员实际目标未确认时不冒充已执行。

## 执行步骤（Tasks）

1. 修正技能扫描边界和对话展示，保留协议、调用记录和风险提醒。
2. 验证并提交里程碑 PR。

## 验收证据

pnpm run check 六项通过，pnpm test 43 个文件、436 项通过。回执函数复核：结构化 plan、build 紧接中文时不产生拼接名称，手输中文技能和驱动确认的 build 均保留。待独立真实 Host 验收。
