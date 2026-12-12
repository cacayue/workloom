---
code: Orchestrator
title: M1.8 及以后 · 持续通信、交接、写协作、运行隔离与交付证据
status: draft
order: 10
---

## 价值闭环

基于 [M1.7](M1.7.md) 的复核效果，按实际需要分别扩展：持续追问与人工决策、同线程跨驱动切换与跨实例上下文交接、交付责任接管、多写者隔离与合并、独立运行环境巡检、候选与验收证据核对。

## 本阶段不做（Non-Goals）

不将这些方向绑定为同一期承诺或固定执行顺序。交接材料不自动移交责任，复核结论不替代业务验收。不建静态流程引擎与平行文件总线。

## 架构方向

- [后续能力按收益选择](../architecture/09-orchestrator.md#后续能力按收益选择)
- [任务恢复与上下文选择](../architecture/02-runtime-and-providers.md#任务恢复与上下文选择)
- [交付责任接管](../architecture/09-orchestrator.md#交付责任接管)
- [权限与运行隔离](../architecture/09-orchestrator.md#3-权限两步强制边界与运行隔离)
- [候选、检查与证据契约](../architecture/02-runtime-and-providers.md#候选检查与证据契约)
