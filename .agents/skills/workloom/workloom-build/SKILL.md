---
name: workloom-build
description: 构建 Workloom Web 与 Host，排查工作区、打包和产物启动问题。
---

# Workloom 构建与打包

动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve typescript-erasable-esm`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

从[工程工具链的命令入口](../workloom-toolchain/references/checks.md)确认当前工作区脚本。技术方向见[技术栈](../../../../docs/architecture/01-technology-stack.md)，授权与交付见[Issue 流程](../../../../docs/handbook/workflows/issue-driven-development.md)。

- 使用现有 pnpm workspace、构建脚本和 CI。只构建本次需要的目标及其依赖；缺少入口时先确认任务是否授权创建。
- 区分浏览器构建期配置与 Host 运行期配置。不得把 Provider 密钥、会话或私有数据打进前端产物与日志。
- 浏览器消费包先按 [Vite 构建](../workloom-toolchain/references/vite.md)验证值导入。从实际产物启动，检查入口、静态资源、前后端契约和必要运行文件。记录源码版本、产物位置及检查结果。
- 当前方向是本地 Web 优先；只有明确授权桌面安装包时才处理 Electron，不因“打包”自动引入桌面壳。
