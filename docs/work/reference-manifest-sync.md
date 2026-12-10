---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/01-technology-stack.md#首版统一使用-typescript
status: open
ref: https://github.com/cacayue/workloom/issues/142
---

# 以 TypeScript 和 JSON 清单管理 Reference 一键更新

## 验收标准

- [ ] 只读预览不改源码；更新能克隆缺失仓库、快进已有仓库、补登记，遇冲突保留现场。
- [ ] 重复执行无差异，手写导读和共享 worktree 源码不被覆盖；沿用离线索引检查，不增加运行依赖。

## 执行步骤（Tasks）

- [ ] 以 Node 24 原生 TypeScript 和 `Reference/projects.json` 提供 `pnpm reference check/update`。
- [ ] 在受控参考仓库核对预览、克隆、快进、补登记、冲突和幂等，不推送第三方仓库。

## 验收证据
