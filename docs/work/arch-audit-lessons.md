---
milestone: M1.5
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/284
---

# 按主题沉淀架构重构审计经验（工程避坑与复用指南）

## 验收标准

- [x] 将基线 `milestone/m1.5`（`7fbc5121`）的架构重构与重复模块审计结论，按正交工程主题拆分沉淀至 `docs/lessons/engineering/`，每篇明确区分已证实原因与未测量推断，并附源码定位、Git 证据、零破坏重构与验收方案及后续自检清单
- [x] 更新 `docs/lessons/README.md` 的主题索引与速查表，方便后续开发与评审快速判断是否出现同类问题
- [x] 在独立 worktree 分支完成文档编写并通过 `pnpm run check:fast`（含 `check:conventions` 链接与 PM 校验）

## 执行步骤（Tasks）

- [x] 同步本地工作项到 GitHub 并基于 `milestone/m1.5` 创建隔离 worktree
- [x] 编写 `docs/lessons/engineering/sse-stream-decoding-and-recovery.md`（SSE 帧解码、坏帧恢复与双流边界）
- [x] 编写 `docs/lessons/engineering/sqlite-batch-projections-and-settings-io.md`（SQLite 列表查询放大与设置响应 I/O 耦合）
- [x] 编写 `docs/lessons/engineering/git-env-worktree-parsing-and-state-boundaries.md`（Git 环境基线、Worktree 解析与反过度设计边界）
- [x] 编写 `docs/lessons/engineering/runtime-concurrency-cancellation-and-steer-fallback.md`（并发插话退回、取消状态机与进程清理容错）
- [x] 编写 `docs/lessons/engineering/multi-driver-capability-and-registry-boundaries.md`（M1.6 多驱动能力单源、工作区模型解析与差量更新）
- [x] 编写 `docs/lessons/engineering/desktop-stream-ownership-and-long-transcript-perf.md`（桌面流式所有权、草稿逃生舱与长对话渲染）
- [x] 编写 `docs/lessons/engineering/loopback-csrf-workspace-guard-and-sqlite-evolution.md`（回环 CSRF、渲染外泄、路径守卫与 SQLite 演进）
- [x] 编写 `docs/lessons/engineering/codex-protocol-timeout-transcript-and-probe.md`（Codex 协议超时、回放保真与探测降级）
- [x] 编写 `docs/lessons/engineering/desktop-inspector-find-and-settings-lifecycle.md`（检查器、页内查找与设置面板生命周期隔离）
- [x] 合入 D5 Worktree 生命周期与 D9 本地 PM/同步韧性条目至 `git-env-worktree-parsing-and-state-boundaries.md`
- [x] 更新 `docs/lessons/README.md` 主题导航并在 worktree 运行 `pnpm run check:fast` 验证

## 验收证据

- 交付合入：提交 `3a6a1d1c` 已在 `docs/lessons/engineering/` 沉淀 9 篇专题经验文档并更新 `docs/lessons/README.md`，经 `b15bfb64` 合入 `milestone/m1.5`。
- 门禁核验：`pnpm run check:fast` 与 `pnpm pm:scan | pnpm pm:check` 通过（0 错误）。
