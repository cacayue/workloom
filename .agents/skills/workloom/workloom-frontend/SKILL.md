---
name: workloom-frontend
description: Workloom 前端 Dev 接线、审查与排障：复用已签字的页面 TSX，接入真实路由、状态与 Host API。
---

# Workloom 前端开发

新页面、新面板、新复杂弹窗或布局重构，先取得 [workloom-ui-design](../workloom-ui-design/SKILL.md) 对应版本的同构 TSX 草稿、页面 Story 与人工签字记录。缺任一项先回 UI。Dev 直接复用这份 TSX，在路由与业务容器接入真实 TanStack Query / Store 与 Host API，不照稿重写。仅调整既有文案、间距等且不改变布局结构、交互或状态矩阵时，可直通 Dev。

桌面端依赖方向为 `components/workbench → features/* → api/`。不同 feature 互不引用，由工作台组合；`components/ui` 不读取业务数据或工作台状态。`pnpm run check:conventions` 的 C11 强制检查这些边界。不要往过载容器或 `components/ui` 塞新业务状态，也不要用 UI 兜底掩盖后端缺陷。

新增或修改中英文动作、分组或状态文案前，对照 `docs/product/glossary.md` 与 `apps/desktop/src/i18n/resources.ts`，沿用同一概念的既有译法。

新增 API 请求函数、调整响应校验或读取新的服务端字段时，先按[新增或变更跨端 HTTP 接口](../../../../docs/handbook/workflows/cross-end-http-api.md)核对 Host 和共享契约。

改线程页面前先核对[线程模块说明](../../../../apps/desktop/src/features/thread/DOCUMENTATION.md)：输入和草稿归本地，受理回执与最终状态以 Host 读回为准。动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve react-19-state-ownership`。

先从[前端指引](references/frontend-ui.md)确定组件与状态所有者，按需选读路由、样式、编辑器与可访问性专题。以目标包的实际版本和已批准设计为准。

遇到编译器诊断先读[TypeScript 错误排查](../../../references/workloom-toolchain/references/typescript-diagnostics.md)。修改跨包导入、依赖或编译配置时，先沿[工程工具链](../../../references/workloom-toolchain/README.md)检查消费包。

用真实页面验证受影响的交互与恢复路径。刷新后重复启动回合时，先检查客户端是否重发命令；只发一次却执行两次，转查 [Host 命令处理](../workloom-host/SKILL.md)。

## 接线后的三段验证

desktop 不设自动化断言套件。前端缺陷也沿以下三段验证，不添加组件测试或浏览器 spec。

A. **静态基线**：运行 `pnpm tokens:check` 与 `pnpm run check:fast`（C11–C18）；跨包入口、PR 合入或里程碑收口运行 `pnpm run check && pnpm test`。

B. **组件场景**：在 Storybook 对照签字版本回放状态，核验双主题与 addon-a11y。运行 `pnpm ui:inspect --story <id> --snap --tree` 保存截图和焦点状态；用 `--script <file>` 回放键盘路径。

C. **真实页面**：连真实 Host，在 [设计契约](../../../../ui-design/DESIGN.md)规定的双主题 下从真实路由完成关键操作，核验键盘往返、窄屏与结果读回。交付时写「UI 偏离声明」：无偏离写“无”；有调整则按[前端指引](references/frontend-ui.md#接线后的验证与偏离声明)逐条记录。
