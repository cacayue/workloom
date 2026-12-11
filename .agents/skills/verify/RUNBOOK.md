# 隔离验证与结果读回

- **Launch**：记录候选提交，使用独立的数据目录与端口。离线页面先构建 Storybook，不启动主仓共享开发实例。
- **Doctor**：请求隔离 Host 的 `/healthz`，核对响应头的 `x-workloom-build`、`x-workloom-instance` 及数据库迁移版本；与预期候选不符就停止取证。
- **Lever**：选功能页的读回点。用 `pnpm ui:inspect --story <id> --snap --tree` 保存截图和 ARIA 树（可用 `--out .local/ui-verify` 指定本次证据目录），交互加 `--script <file>`。再用真实 Host 的 HTTP/SQLite 只读结果核实持久化；只有窗口焦点、手势或真实集成需要时才升级到浏览器操作。
- **Cleanup**：只停本轮启动的进程并释放句柄。重新确认截图、ARIA 树、日志和验收证据仍可读；保留用户会话、共享数据及证据目录。

按目标选读：[线程](features/thread-workbench.md)、[工作区](features/workspace-worktree.md)、[设置](features/settings.md)、[工作台工具](features/workbench-tools.md)、[Provider](features/provider-runtime.md)。并发或协议风险可参考[独立属性模型](formal/lightweight-property-models.md)和[状态机模型](formal/tla-and-statecharts.md)。
