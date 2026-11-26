---
name: workloom-test
description: 为 Workloom 交付测试用例、协议回放、浏览器验证和独立验收证据。
---

# Workloom 测试与验收

从目标 checkout 的清单、锁文件、脚本和 CI 配置确定命令。没有产品包或执行入口时，记录缺项，不借用参考项目命令。技术方向见[技术栈](../../../../docs/architecture/01-technology-stack.md)，授权与交付见[Issue 流程](../../../../docs/handbook/workflows/issue-driven-development.md)。


- 复用[构建与测试入口](../workloom-host/references/host-tooling.md#构建与测试)。纯逻辑走 Vitest，协议翻译走回放，用户操作走 [Playwright](../../quality-and-rigor/playwright-skill/SKILL.md)。Effect 测试先核对实际版本组合。
- 修复先保留最小复现，再对同一路径验证。新逻辑至少有一个定向测试；根据影响增加相关失败或恢复分支。
- 接口变更检查直接消费者和夹具。Mock、回放和真实 Provider 分别记录，禁止用模拟成功代替真实集成。
- 浏览器测试使用授权的隔离数据。读回最终状态，不以点击成功作为业务完成。
