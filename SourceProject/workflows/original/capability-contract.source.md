# Capability Contract

## Capability Skill 选择规则

1. 以 `.agents/skills/SKILLS_INDEX.md` 的当前 ref 为候选真值。
2. 每个阶段在本阶段计划中为每项 Capability 声明 `requirement`、`activateWhen`、`preflight`、`fallback`、`attemptLimit` 和 `onExhausted`。
3. `required` 表示该 Capability 对适用路径必需；Capability 在流程到达 `activateWhen` 时完成 preflight 后延迟激活。
4. 每次尝试先写入聚焦结果引用，再激活下一项 Capability；成功、失败、fallback 与耗尽状态均进入 stage result/checkpoint。
5. Human owner 可在调用阶段 Skill 时追加明确 Skill ref，追加项使用 `requirement: user-requested` 并补齐同一组故障字段。
6. Codex Root 负责阶段协调、集成与最终验收；前端实现按 [Frontend Execution](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/frontend-execution.md) 选择 Pi 与 OpenAI `gpt-6.1-sol`，由持续原生 Worker 管理有界外部执行。其他能力遵循阶段职责及当前任务的显式选择。
7. `onExhausted` 由阶段本地状态机处理，输出 `BLOCKED`、明确恢复条件和推荐 Skill；套件不引入通用工作流 runtime。
8. `mattpocock::*` 作为受控补充 Capability：PM 由 Human owner 显式调用，Develop 与 Accept 仅在阶段表的 `activateWhen` 成立后调用。
9. 补充 Capability 只能消费已授权的 `planRef`、`testGovernanceRef` 与 `approvedScope`；它的输出写入 `Capability Results.resultRef`，阶段 Skill 保持结果裁决与下一阶段路由权。

## Explicit Request Contract

`user-requested` Capability 只在 Human owner 明确声明当前 Initiative、Issue、Skill ref、目的、操作、输入 refs 与预期输出 refs 后激活。缺少声明时记录 `NOT_APPLICABLE`，保持默认 Capability 路径继续执行。涉及写入时，request 只表达使用意图，写授权仍由对应 Capability 的独立 authorization 裁决。

## Attempt Accounting

For frontend implementation, apply the recovery and escalation rules in [Frontend Execution](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/frontend-execution.md). Record a repair in the existing attempt/recovery evidence; a stage transition or reviewer finding does not reset its retry history. Capability failure returns to Root for a scoped decision before changing executor or model. Keep a triggered independent review separate from implementation recovery.

- `observedAttempt` 记录实际发生的调用或路由拒绝。
- `consumedAttempt` 只统计通过 preflight、符合已选 execution mode 且进入 Capability 工作负载的调用。
- `WRONG_AGENT_ROUTE`、`EXECUTION_POLICY_VIOLATION` 与 preflight rejection 记录 `consumedAttempt: false`；阶段使用合法默认路线继续执行。
- 合法路线进入工作负载后的执行、保存或导出失败记录 `consumedAttempt: true`，并按 `attemptLimit` 与 `onExhausted` 裁决。
- focused result 至少记录 `executionMode`、`route`、`faultClass`、`observedAttempt`、`consumedAttempt`、`attemptsRemaining` 与 `recovery`。
