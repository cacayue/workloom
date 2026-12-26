---
milestone: M1.10
feature: bugfix
status: verifying
---

# 移除新建对话页的项目运行计数

## 验收标准

- [ ] 项目有运行中的线程时，新对话标题下不显示计数，仍可切换到自由对话。

## 执行步骤（Tasks）

- [x] 本地工作项 #2026122671：移除草稿页统计、展示和专用 Story，保留工作台其他状态提示。

## 验收证据

tokens:check、check:fast 通过。DraftHeroCentered 实看无计数，点击切换后显示自由对话标题和返回项目入口。待在真实 Host 有运行线程时复核。
