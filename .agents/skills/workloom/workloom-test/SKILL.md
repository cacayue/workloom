---
name: workloom-test
description: 仅在核心包或治理脚本的确定性边界获明确写测授权时，交付 Vitest 用例、协议回放及独立验收证据。
---

# Workloom 测试与验收

仅在当前任务合同或用户本轮明确授权编写、补全或修改测试时启用。技能本身不授予写测试权限，见[测试编写边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)。

动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve deterministic-tests`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

从[工程工具链的命令入口](../../../references/workloom-toolchain/references/checks.md)确认当前工作区脚本。技术方向见[技术栈](../../../../docs/architecture/01-technology-stack.md)，授权与交付见[Issue 流程](../../../../docs/handbook/workflows/issue-driven-development.md)。

- 线协议、stdio、SQLite、并发或治理决策走 [Vitest](../../../references/workloom-toolchain/references/vitest.md)，协议翻译走回放，desktop 不设自动化断言套件；用户操作用 `pnpm ui:inspect` 观测，不写 spec。Effect 测试先核对[实际版本组合](../resources/sources.md#effect)。
- 修复先保留最小复现，再对同一路径验证。按授权验证应接受与应拒绝的输入，读回恢复后的状态。
- 接口变更检查直接消费者和夹具。Mock、回放和真实 Provider 分别记录，禁止用模拟成功代替真实集成。
- 实页验收使用授权的隔离数据。读回最终状态，不以点击成功作为业务完成。

4B 仅限 `packages/contracts`、`packages/provider-core`、`apps/server` 与 `scripts/` 的确定性边界。核对授权的文件、操作与行为；`apps/desktop` 永久禁入。先看失败，再验证公开接缝的可观察行为，避免断言私有实现或测 Mock 自身。

优先三类防线：跨驱动契约；独立属性/状态机模型；真实 SQLite 迁移约束与 Provider 子进程 stdio。检查旧测试是否产生假信号；指出可删除项及替代证据，另获授权才清理。
