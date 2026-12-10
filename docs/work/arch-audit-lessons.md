---
milestone: M1.5
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/284
---

# 按主题沉淀架构重构审计经验（工程避坑与复用指南）

## 验收标准

- [ ] 将基线 `milestone/m1.5`（`7fbc5121`）的架构重构与重复模块审计结论，按正交工程主题拆分沉淀至 `docs/lessons/engineering/`，每篇明确区分已证实原因与未测量推断，并附源码定位、Git 证据、零破坏重构与验收方案及后续自检清单
- [ ] 更新 `docs/lessons/README.md` 的主题索引与速查表，方便后续开发与评审快速判断是否出现同类问题
- [ ] 在独立 worktree 分支完成文档编写并通过 `pnpm run check:fast`（含 `check:conventions` 链接与 PM 校验）

## 执行步骤（Tasks）

- [ ] 同步本地工作项到 GitHub 并基于 `milestone/m1.5` 创建隔离 worktree
- [ ] 编写 `docs/lessons/engineering/sse-stream-decoding-and-recovery.md`（SSE 帧解码、坏帧恢复与双流边界）
- [ ] 编写 `docs/lessons/engineering/sqlite-batch-projections-and-settings-io.md`（SQLite 列表查询放大与设置响应 I/O 耦合）
- [ ] 编写 `docs/lessons/engineering/git-env-worktree-parsing-and-state-boundaries.md`（Git 环境基线、Worktree 解析与反过度设计边界）
- [ ] 更新 `docs/lessons/README.md` 主题导航并在 worktree 运行 `pnpm run check:fast` 验证

## 验收证据
