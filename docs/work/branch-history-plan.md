---
milestone: M1.11
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/864
---

# [Docs] 会话分叉核心重构规划 · 本地编号 2026123101

[方案 B](../plans/2026-12-31-branch-history/PLAN.md) 定义原生分叉后如何查看、续聊、再分叉和恢复。只交付设计；不扩展跨驱动移交，不改变 [#819](sidebar-conversation-fork.md) 与 [#685](fork-recovery.md) 的验收状态。

## 验收标准

- [x] 审查后改为单行回源，明确不可访问、旧协议与撤旧顺序。
- [x] 从第 5 轮分叉，续聊、重开再分叉，分别核对回源定位与原生上下文；保留截止后标记误入及重发反例。

## 执行步骤（Tasks）

- [x] 在[计划索引](../plans/README.md#当前计划)登记方案和 S1–S4 交付顺序。
- [x] 说明 Host、桌面及原生接续的职责与验收边界。

## 验收证据

2026-12-31 · [独立验收](../plans/2026-12-31-branch-history/PLAN.md#独立验收)列出首次真实续聊、重开和中断恢复的读回要求。P4 已停收。实施已绑定[工作项](branch-history.md)，产品结果不在本单签收。
