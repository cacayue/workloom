---
id: branch-and-fast-verify
domain: engineering
baseline: Workloom / Node 24 / Git Hooks
triggers: flow 分支 轨道 check:fast pre-commit pre-push commit-msg worktree ROADMAP rebase
enforced_by: flow-context.mts .githooks C21
---
# 按分支选择验证轨道

钩子拒绝时比对 pnpm flow --json 与 git diff --cached --name-status，按[轨道](../../../../../docs/handbook/workflows/issue-driven-development.md)修正分支、主题或暂存。main/dev 禁直提直推；切片不能单提 ROADMAP，落后时优先 rebase 里程碑，别混入快照。类型级联不等于 testTargets；治理另跑 scripts。钩子失效查 core.hooksPath 和执行位，缓存疑点用 node scripts/gov.mts all --no-cache。
