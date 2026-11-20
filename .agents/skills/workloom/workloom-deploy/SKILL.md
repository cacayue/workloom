---
name: workloom-deploy
description: 为 Workloom 制定或执行已授权的环境部署、运行版本核验与恢复。
---

# Workloom 部署与恢复

动手前用 `pnpm guidance search "场景"` 选卡，或直接运行 `pnpm guidance retrieve package-dag-and-ssot`。交付依次核对 A 静态基线（`pnpm run check` 的覆盖包）、B 实际入口、C 目标行为读回。

从[工程工具链的命令入口](../workloom-toolchain/references/checks.md)确认当前工作区脚本。技术方向见[技术栈](../../../../docs/architecture/01-technology-stack.md)，授权与交付见[Issue 流程](../../../../docs/handbook/workflows/issue-driven-development.md)。

- 先确认目标环境、发布授权、当前运行版本、持久数据位置及恢复负责人。准备部署说明不等于获得执行部署权限。
- 复用已有部署入口与安全凭据通道。数据库迁移前确认备份可恢复，并明确迁移失败与应用回退的兼容条件。
- 涉及重启时保护活跃任务与用户会话。可能中断执行通道时，先准备独立健康检查和恢复入口。
- 部署后读回实际运行版本和健康状态，再验证关键业务路径。进程存活、端口可达或请求已受理都不等于部署完成。
- 失败时按已确认的恢复路线处理，不盲目重试未知结果的写入。保留错误、当前运行状态和下一步负责人。

分别报告源码检查、产物验证、运行健康、浏览器、真实集成和人工验收。缺失层保持未验证，不推导为通过。推送、发布和关闭 Issue 各自遵守授权。
