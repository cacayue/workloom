---
milestone: M1.5
feature: foundation
arch:
  - docs/decisions/0021-arch-driven-local-pm.md#一个项目事实只写一处
status: verifying
ref: https://github.com/cacayue/workloom/issues/281
---

# [Docs][Foundation] 补充 workloom-pm 与 workloom-guide 里程碑重塑、远期裁减与技术债归类指引

## 验收标准

- [x] `workloom-pm/SKILL.md` 明确“近细远粗”原则、里程碑中途重塑、裁减预编远期占位与技术债归类步骤，以及 `pnpm pm:roadmap` 和故事板引用同步校验要求。
- [x] `workloom-guide/flows/side-flows.md` 旁路 B 入口覆盖里程碑重塑、远期裁减与技术债归类路由，且全仓 `pnpm run check && pnpm test` 通过。

## 执行步骤（Tasks）

- [x] 在 `.agents/skills/workloom/workloom-pm/SKILL.md` 补充里程碑重塑、裁减远期与技术债归类操作段。
- [x] 在 `.agents/skills/workloom-guide/flows/side-flows.md` 旁路 B 补齐对应路由说明。
- [x] 在独立 worktree 运行 `pnpm run check && pnpm test`，推送并提交 PR。

## 验收证据

- 独立 worktree `chore/issue-281-pm-milestone-reshape-guidance`（基线 `origin/milestone/m1.5` `e004a454`）执行 `pnpm run check && pnpm test` 全绿：`gov all`（64 SKILL.md、20 张指引卡、9 个剧本 0 错误）、`lint`（0 errors）、`check:knip`、`typecheck`、`build`、`storybook:build` 及 `vitest run`（29 test files / 245 tests passed）。
