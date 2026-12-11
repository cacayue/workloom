---
milestone: M1.5
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/291
---

# 放行 .agents 非 skills 目录在里程碑分支直接提交

## 验收标准

- [ ] 将 `scripts/flow-context.mts` 中 `RISKY_FILE_RE` 的 `\.agents\/` 收窄为 `\.agents\/skills\/`，仅对 `.agents/skills/` 强制要求切片 PR
- [ ] `.agents/` 下其他目录（如 `.agents/mcp/`、`.agents/notes/`、`.agents/policies/` 等）可在 `milestone/*` 分支直接提交
- [ ] `pnpm run check:fast` 与 `vitest run --project scripts` 全部通过

## 执行步骤（Tasks）

- [ ] 调整 `scripts/flow-context.mts` 的 `RISKY_FILE_RE` 正则
- [ ] 运行 `pnpm run check:fast` 验证治理检查、lint、knip、typecheck 与脚本测试
- [ ] 通过切片分支提交并待合并

## 验收证据
