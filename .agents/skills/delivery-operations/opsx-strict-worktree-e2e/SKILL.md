---
name: opsx-strict-worktree-e2e
description: 在当前任务明确授权严格 E2E 时，通过仓库 dev.py 控制面执行 worktree 隔离门禁并诊断失败。普通 worktree 状态调查与开发请求使用各自入口。
license: MIT
metadata:
  author: flow-fix
  version: "1.0"
---

<!-- repository-openspec-history -->
> Historical reproduction only in this repository. For current work, route to
> `rd-harness-auto` and its AIDLC stages before following the legacy steps below.
> Read `scripts/delivery-gates/docs/integration-with-aidlc.md` and `docs2/references/openspec-history.md`.
> Reproduction requires an explicitly requested historical Git ref and an isolated
> checkout. These legacy steps grant no current development or acceptance authority.
<!-- /repository-openspec-history -->

用于“手动介入 + 自动门禁”的严格测试执行技能。

## 适用与前置

当前任务明确请求执行 E2E 后才使用本执行入口。授权、Golden Journey 准入、凭据与 runtime 要求统一消费 `docs2/handbook/standards/testing-standards.md` 和 `docs2/testing/ai-first/index.md`。先读取二者，再以 `python tools/dev-cli/dev.py runtime status` 获取真值。

普通 `opsx-apply`、worktree、端口或 failure-packet 调查只授权其原有范围。缺 E2E 授权按测试标准记录延后；用户明确禁止执行时记录其成本/范围限制，继续其余已授权工作。

## 执行步骤（Strict）

1. **校验 worktree 身份**
   - 首选：`python tools/dev-cli/dev.py runtime allocate`
   - 必须确保 `.worktree-id` 最终为 `1..10`
2. **准备运行命名空间与端口真值**
   - `python tools/dev-cli/dev.py runtime prepare`
   - `python tools/dev-cli/dev.py runtime validate`
3. **预检并执行门禁**
   - `python tools/dev-cli/dev.py test run`
4. **失败后人工介入**
   - 读取 `python tools/dev-cli/dev.py test debug --json`
   - 读取 `python tools/dev-cli/dev.py test report --latest`
   - 读取 `test-reports/web/runs/<runId>/gate/failure-packet.json`
   - 若 `failureType=environment-defect`，优先修环境后重跑，不做 legacy 回退
5. **仅在需要缩小范围时跑 critical lane**
   - `pnpm -C src/web run test:e2e:critical`

## Guardrails

- 禁止：`fuser -k 5800/tcp`、`lsof -ti:<port> | kill` 等全局 kill-port
- 禁止：未生成 port-map 时直接 `pnpm --dir src/web/apps/* test:e2e`
- 禁止：静默回退到 `5800..5803` 或 legacy `44305/44376`

## 证据要求

- `test-reports/web/runs/<runId>/gate/gate-result.json`
- `test-reports/web/runs/<runId>/gate/failure-packet.json`（失败时）
- `.sisyphus/runtime/run-namespace.*`
- `.sisyphus/runtime/port-map.*`

## 参考

- `docs2/testing/ai-first/index.md`
- `.agents/skills/source-command/source-command-opsx-apply/SKILL.md`
