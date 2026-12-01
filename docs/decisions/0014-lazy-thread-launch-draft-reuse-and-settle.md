# ADR 0014：线程延迟持久化、草稿复用、收尾时间戳与通用对话目录隔离

日期：2026-12-01。所属任务：[Issue #62](https://github.com/cacayue/workloom/issues/62)（[PR #66](https://github.com/cacayue/workloom/pull/66)）· [Issue #63](https://github.com/cacayue/workloom/issues/63)（[PR #69](https://github.com/cacayue/workloom/pull/69)）。
状态：已接受并已合入（均已合入 `milestone/m1.3` 并验收归档，见 [#62 计划](../dev-plan/archive/2026-11-29-issue-62-thread-settle/PLAN.md) 与 [#63 计划](../dev-plan/archive/2026-11-29-issue-63-draft-thread-launch/PLAN.md)）。

本决定**修订（Amends）**[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md) 与 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) 中关于线程表状态列、空线程建单路由与通用对话执行目录的初始约定，不改变物理双 SQLite 库边界与 oRPC/Zod 单源协议原则。

## 决定与范围

1. **以单一正交时间戳 `settled_at` 替代 `threads.status` 枚举（#62）**
   - `threads` 表删除未接通写入的 `status` 列与检查约束，新增可空列 `settled_at TEXT NULL`（`NULL` = 活跃，`NOT NULL` = 已收尾 ISO-8601 UTC 时间戳）；`projects.status` 属于项目生命周期，保持不变。
   - 跨端契约 [thread.ts](../../packages/contracts/src/runtime/thread.ts) 与 [thread-contract.ts](../../packages/contracts/src/runtime/thread-contract.ts) 暴露 `settledAt: IsoDateTime | null`，提供 `POST /api/threads/{threadId}/settle`、`POST /api/threads/{threadId}/unsettle` 与 `GET /api/threads?settled=true|false`；对已收尾线程继续发送消息时自动唤醒（置 `settled_at = NULL`）并支持空闲 Provider 会话回收。

2. **新建对话延迟持久化与原子发射协议 `threads.launch`（#63）**
   - 移除 `threadsContract.create`（`POST /api/threads`），新增原子接口 `threadsContract.launch`（`POST /api/threads/launch`），在同一短事务内校验幂等回执 `(scope, commandId)`、校验项目/Worktree 绑定并原子写入 `threads`、首个 `runs`、`commandReceipts`、`outboxDispatches` 及同步事件；同时收紧 `threads.title NOT NULL`（自动由首行推导，兜底「新对话」）。
   - 桌面端由 [draft-store.ts](../../apps/desktop/src/features/thread/draft-store.ts)（Zustand + `localStorage` 键 `workloom:draft-sessions:v1`）唯一持有未发送草稿，按 `scopeKey = projectId ? "project:" + projectId : "__general__"` 复用空草稿、保留有内容草稿，避免点击「新建对话」即向 SQLite 写入空壳线程。
   - 标签页区分 `draft:<id>` 与 `thread:<id>`，首发受理后通过 `promoteTab` 原位替换标签与历史记录并保持会话壳稳定；若传输中断导致结果未知，通过 `pendingCommandId` 与冻结载荷按幂等回执安全认领，绝不凭同名或孤立 ID 猜测认领。

3. **通用对话目录物理隔离至 `<stateDir>/scratch`（#63）**
   - 通用对话在契约上保持 `projectId: null, worktreeId: null`，不创建虚拟「无项目」占位记录污染项目表。
   - [provider-host.ts](../../apps/server/src/providers/provider-host.ts) 准备并核验独立、非 Git（含祖先目录）且禁止越出边界的 `<stateDir>/scratch`，冻结写入 `firstContext.policy.cwd`；目录不满足安全条件时直接拒绝通用发射，严禁回退到 `process.cwd()` 或宿主仓库目录。

## 真实备选对比

| 维度 | 备选 A：保留 `POST /api/threads` 空线程建单 + `threads.status` 枚举 | 选定方案（ADR 0014） |
| --- | --- | --- |
| 数据库清洁度 | 每次点“新建对话”即落空壳行，产生大量无内容脏线程 | 纯本地草稿，仅首发成功才原子落库，且 `title NOT NULL` |
| 生命周期扩展性 | `status` 枚举难以正交表达收尾/置顶/延后等组合状态 | `settled_at` 单一正交时间戳，未来可按列独立扩展 |
| 通用对话安全性 | 回退 `process.cwd()` 容易误改 Workloom 自身或宿主工作区 | 强制隔离至非 Git `<stateDir>/scratch`，不合法即拒绝 |

## 原因、代价与重议条件

- **原因**：高频新建/切换对话是工作台核心路径，同步写库不仅引入首屏延迟、制造空壳线程，还导致草稿与持久化状态耦合；同时，通用对话若无显式非 Git 沙箱目录极易误操作宿主仓库。
- **代价**：
  - 桌面端需维护草稿晋升状态机（`beginPromotion` / `rollbackPromotion` / `finalizePromotion` / `reconcilePromotedDrafts`）与本地存储持久化；
  - 通用对话目录隔离不等于操作系统级沙箱，仍受权限策略裁决约束。
- **重议条件**：
  - 若未来需要跨设备实时同步未发送草稿，需单独评估云端草稿同步协议，而不恢复空壳 `threads` 建单；
  - 若需要为不同通用对话提供彼此完全隔离的临时工作目录，可将 `<stateDir>/scratch` 细化为按 `threadId` 分子目录并在线程清理时回收。
