---
name: workloom-test
description: 仅在任务合同或用户明确授权编写、补全或修改测试时，为 Workloom 交付测试用例、协议回放、浏览器验证和独立验收证据。
---

# Workloom 测试与验收

仅在当前任务合同或用户本轮明确授权编写、补全或修改测试时启用。技能本身不授予写测试权限，见[测试编写边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)。

动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve deterministic-tests`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

从[工程工具链的命令入口](../workloom-toolchain/references/checks.md)确认当前工作区脚本。技术方向见[技术栈](../../../../docs/architecture/01-technology-stack.md)，授权与交付见[Issue 流程](../../../../docs/handbook/workflows/issue-driven-development.md)。

- 纯逻辑走 [Vitest](../workloom-toolchain/references/vitest.md)，协议翻译走回放，用户操作走 [Playwright](../../quality-and-rigor/playwright-skill/SKILL.md)。Effect 测试先核对[实际版本组合](../resources/sources.md#effect)。
- 修复先保留最小复现，再对同一路径验证。在已授权的测试交付范围内，新逻辑至少有一个定向测试；根据影响增加相关失败或恢复分支。
- 接口变更检查直接消费者和夹具。Mock、回放和真实 Provider 分别记录，禁止用模拟成功代替真实集成。
- 浏览器测试使用授权的隔离数据。读回最终状态，不以点击成功作为业务完成。
