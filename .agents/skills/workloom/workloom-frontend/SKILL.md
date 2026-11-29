---
name: workloom-frontend
description: Workloom 客户端界面、路由、状态与内容编辑的实现、审查和排障。
---

# Workloom 前端开发

桌面端依赖方向为 `components/workbench → features/* → api/`。不同 feature 互不引用，由工作台组合；`components/ui` 不读取业务数据或工作台状态。`pnpm run check:conventions` 的 C11 强制检查这些边界。

新增 API 请求函数、调整响应校验或读取新的服务端字段时，先按[新增或变更跨端 HTTP 接口](../../../../docs/handbook/workflows/cross-end-http-api.md)核对 Host 和共享契约。

动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve react-19-state-ownership`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

先从[前端指引](references/frontend-ui.md)确定组件与状态所有者，按需选读路由、样式、编辑器与可访问性专题。以目标包的实际版本和已批准设计为准。

遇到编译器诊断先读[TypeScript 错误排查](../workloom-toolchain/references/typescript-diagnostics.md)。修改跨包导入、依赖或编译配置时，先沿[工程工具链](../workloom-toolchain/SKILL.md)检查消费包。

用真实页面验证受影响的交互与恢复路径。刷新后重复启动回合时，先检查客户端是否重发命令；只发一次却执行两次，转查 [Host 命令处理](../workloom-host/SKILL.md)。

修改交互控件后，按[桌面无障碍指引](../guidance/framework/desktop-accessibility.md)实机核验双主题、键盘往返及窄屏提交。
