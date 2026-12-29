---
name: workloom-toolchain
description: Workloom 前端、Host 与共享包的工程工具链。新增工作区包、跨包导入、调整依赖版本或 TSConfig、排查 TypeScript 错误、编辑器与 CI 检查范围不一致时使用。
---

# Workloom 工程工具链

动手前核对[共享契约的归属与包入口](../../../packages/contracts/DOCUMENTATION.md)。新增共享抽象或包前做[删除测试](../../skills/workloom/guidance/engineering/retirement-and-fallback-boundaries.md)：去掉它，没有规则散回调用方就不建。

用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve monorepo-package-exports`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

增删包、调整导出或修改 C1–C25 门禁时，同步核对[技术栈现状](../../../docs/architecture/01-technology-stack.md)与[包依赖指引](../../skills/workloom/guidance/engineering/package-dag-and-ssot.md)。

| 场景 | 操作指引 |
| --- | --- |
| 确认目标包、脚本与检查范围 | [找到检查入口](references/checks.md) |
| TypeScript 报错（编辑器、类型检查或构建） | 先读[TypeScript 错误排查](references/typescript-diagnostics.md)，按诊断正文定位问题。 |
| 调整 workspace、catalog、包根或子路径导出 | [pnpm 工作区与依赖](references/pnpm.md) |
| 调整编译范围、TSConfig 或模块解析模式 | [TypeScript 项目与解析](references/typescript.md) |
| 浏览器消费包的值导出或资源加载发生变化 | [Vite 构建](references/vite.md) |
| 在目标包运行测试、过滤用例或核对测试环境 | [Vitest 定向测试](references/vitest.md) |

新建或移动工作区包见[六步清单](references/package-lifecycle.md)。
