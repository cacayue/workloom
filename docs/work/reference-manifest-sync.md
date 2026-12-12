---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/01-technology-stack.md#首版统一使用-typescript
status: done
ref: https://github.com/cacayue/workloom/issues/142
---

# 以 TypeScript 和 JSON 清单管理 Reference 一键更新

## 验收标准

- [x] 只读预览不改源码；更新能克隆缺失仓库、快进已有仓库、补登记，遇冲突保留现场。
- [x] 重复执行无差异，手写导读和共享 worktree 源码不被覆盖；沿用离线索引检查，不增加运行依赖。

## 执行步骤（Tasks）

- [x] 以 Node 24 原生 TypeScript 和 `Reference/projects.json` 提供 `pnpm reference check/update`。
- [x] 在受控参考仓库核对预览、克隆、快进、补登记、冲突和幂等，不推送第三方仓库。

## 验收证据

- 清单从 M1.5 当前索引重建：9 组、109 项；索引逐字一致，现有 catalog 不变。
- `node Reference/check-index.mts --catalog`、`pnpm reference check` 和 `pnpm reference update --dry-run --offline` 检查离线索引与只读预览。
- 隔离 Git 仓库验证克隆、快进、补登记、重复运行、手写导读保留，以及脏目录、状态读取失败和不匹配或无法识别的 origin 阻断更新。不对共享仓库实跑更新。
- 交付合入：[PR #300](https://github.com/cacayue/workloom/pull/300)（`3dfa28e6`）已合入 `milestone/m1.5`。
