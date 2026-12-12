# 隔离验证与结果读回

验证跨功能用户目标时，先读 [4A 用户旅程指引](USER-JOURNEYS.md)，确定触发条件和同次读回证据。

- **Launch**：记录候选提交，使用独立的数据目录与端口。离线页面先构建 Storybook，不启动主仓共享开发实例。
- **Doctor**：请求隔离 Host 的 `/healthz`。真实页面另从 Desktop 代理核对同一实例。核对状态、`x-workloom-build` 和 `x-workloom-instance`。另行只读检查隔离数据库的迁移记录，与候选迁移目录比对；健康接口不返回迁移版本。身份不符就停止取证。
- **重启核验**：先记录 Git HEAD、构建标识和数据目录别名。优先复用同一份已构建产物，重启后构建标识应与 `apps/server/dist/build-id` 一致，实例标识应变化。源码模式的构建标识是 `dev-<实例标识>`，重启也会变化；用启动日志和源码基线核对，不以标识相等判定。
- **Lever**：选功能页的读回点。用 `pnpm ui:inspect --story <id> --snap --tree` 保存截图和 ARIA 树（可用 `--out .local/ui-verify` 指定本次证据目录），交互加 `--script <file>`。再用真实 Host 的 HTTP/SQLite 只读结果核实持久化；只有窗口焦点、手势或真实集成需要时才升级到浏览器操作。
- **无缓存恢复**：用没有预写偏好的全新浏览器上下文。[ui:inspect](../../../scripts/ui-inspect.mts) 的 `--url` 模式会注入主题，指定语言时也会注入语言。它可用于指定状态的观测，不能证明偏好从 Host 恢复。
- **Cleanup**：只停本轮启动的进程并释放句柄。重新确认截图、ARIA 树、日志和验收证据仍可读；保留用户会话、共享数据及证据目录。

## 旅程隔离与同页取证

先按 Doctor 从隔离 Host 启动记录与健康接口确认构建、实例和迁移。把 Desktop 根地址、构建和隔离实例分别赋给 DESKTOP、BUILD、INSTANCE。仅用于非敏感测试资料。使用仓库自带 Chromium 观测入口，不复用日常浏览器或预写偏好。

```sh
pnpm ui:inspect --mode journey-preflight --url "$DESKTOP" --host-version "$BUILD" --instance "$INSTANCE"
```

预检不发送任务。summary.json 的 A、B 是先后新建的非持久配置，按创建、身份、传输、关闭核对。若首页自动打开单轮只读线程，automaticMatch 比较同一问题、全部回答分段和运行身份；不一致、或 A 已读到基线而 B 缺失对应历史时，automaticMatch 为 false 并非零退出。visible 只核对原问与最终回答是否同时进入会话滚动区和窗口的可见交集，中间过程可以折叠，不能代替人工复核完整内容或遮挡。空工作台没有线程流也能核对配置。输出默认在 .local/ui-inspect，可用 --out 指定本轮隔离证据根。

- 首次对话：先确认预检 DISTINCT_CONTEXTS 和单次真实发送授权，再将模式改为 journey-reopen。在交互终端按提示亲自操作单独启动的 Chromium，每步确认页面稳定、移开指针再按 Enter。脚本不代发。空态不得有线程，首答和手选必须已进入线程，否则不保存该步截图。截图保留可见内容，仅允许指定资料。AWAITING_REVIEW 须另核对首发、自动选中、空态、历史手选和完整可见问答。异常时查看已保存的步骤，不重发。
- 迟到：transport 的 connection 和 ordinal 仅在同一页内解释。结束记录用 lastOrdinal 指向该连接最后一帧（0 表示无帧）。failed.canceled 只表示浏览器是否标记取消，不能据此判定应用主动关闭；响应前失败记 stream-request-failed。monotonicSeconds 为 Chromium 时间，time 是采集端墙钟毫秒。两页都收到同步就绪且无异常才记 OBSERVED；采集失败、异常帧或连接中断记 INCOMPLETE。当前没有应用分支与录像对时，lateTerminal 为 BLOCKED，即使预检进程正常退出也不能为此发送。

按目标选读：[线程](features/thread-workbench.md)、[工作区](features/workspace-worktree.md)、[设置](features/settings.md)、[工作台工具](features/workbench-tools.md)、[Provider](features/provider-runtime.md)。并发或协议风险可参考[独立属性模型](formal/lightweight-property-models.md)和[状态机模型](formal/tla-and-statecharts.md)。
