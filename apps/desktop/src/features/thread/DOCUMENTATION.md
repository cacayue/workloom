---
owner: apps/desktop/src/features/thread
last_verified_at: 2026-12-02
recheck_when: draft-store.ts、conversation-state.ts、api.ts 或 ADR 0014 变更
---

## 职责与非职责

线程页面显示草稿、已受理消息、原生历史与实时事件。它不裁决执行权限，也不决定 Run 的最终状态。

## 拥有的状态与唯一写入入口

[useDraftStore](draft-store.ts) 用 localStorage 保存草稿、输入和模型偏好。编辑走 editDraft；首发走 promoteDraft。预留的 threadId 不是 Host 已建线程的证据。

## 依赖方向与外部契约

[threads](api.ts) 调用共享 oRPC 契约。[useConversationRead](conversation-state.ts) 读回 Host 快照和变更；[useThreadStream](use-thread-stream.ts) 消费实时快照。工作台在上层组合页面。

## 不能破坏的约束

启动结果未知时保留冻结的请求，重试沿用 commandId。只有受理回执与原请求匹配才移除草稿。取消请求不等于执行已结束，最终状态以 Host 读回为准，见 [ADR 0014](../../../../../docs/decisions/0014-lazy-thread-launch-draft-reuse-and-settle.md)。
