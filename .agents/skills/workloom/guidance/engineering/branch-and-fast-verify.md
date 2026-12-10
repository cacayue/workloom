---
id: branch-and-fast-verify
domain: engineering
baseline: Workloom / Node 24 / Git Hooks
triggers: flow 分支 轨道 check:fast pre-commit pre-push commit-msg worktree PROGRESS rebase
enforced_by: flow-context.mts .githooks C21
---
# 按分支选择验证轨道

## ❌ 禁止
main、dev 禁止直提；pre-push 拦截直推这两个目标分支，请走 PR 合入。主工作区禁止切切片分支；切片分支禁止使用 `t3/*` 等宿主前缀或无单号命名。切片不得暂存 PROGRESS.md、docs/plans/README.md，或未同步修改 docs/roadmap.json 时的 ROADMAP.md。不要用 --no-verify 绕过钩子。

## ✅ 现代做法
改动前运行 pnpm flow。主仓禁切切片；用 `pnpm delivery start --issue <N> --slug <slug>` 取得独立工作树，分支遵循 `<type>/issue-<N>-<slug>`。迭代时运行 pnpm run check:fast，提 PR 前运行 pnpm run check && pnpm test。切片落后最新里程碑基线需要更新时，优先使用 `git rebase origin/milestone/<id>` + `git push --force-with-lease`，避免 `git merge` 将基线 `PROGRESS.md`/`ROADMAP.md` 混入切片提交触发钩子拦截。

用 `pnpm flow --json` 区分级联类型检查与测试目标：desktop 不设自动化断言套件，仍需类型检查。仅清单中有 Vitest test 脚本且有相关源码变更的包进入 `testTargets`；治理脚本变更另跑 scripts 项目。PR 全量 `check` 含 Storybook 构建。

单独排查治理诊断时运行 `node scripts/gov.mts all --no-cache` 全量重算；省略 `--no-cache` 时复用本工作树的检查结果。

## 例外边界
milestone/* 可直提单应用小修；共享包、数据库迁移、依赖、工程配置或跨包改动走切片 PR。
纯收口仅含 PROGRESS.md、ROADMAP.md、docs/roadmap-state.json 和 docs/plans/**，check:fast 只跑 conventions。里程碑主仓用 `pnpm run plan:archive <issue> [pr]` 归档计划并同步进度。

## A→B→C 验证与字典指针
查看 pnpm flow 与 git diff --cached --name-status → 按提示切分支、撤回违规暂存或修正主题 → 重新提交。
钩子未触发时检查 git config core.hooksPath 与钩子可执行位。参见[离线规范](../../../../references/standards/README.md)。
