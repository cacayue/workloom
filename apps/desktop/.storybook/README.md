# 离线评审桌面组件

从仓库根运行 `pnpm storybook:build && pnpm storybook:preview`，访问
<http://127.0.0.1:6007>。也可以复制整个 `apps/desktop/storybook-static/`，
在目标机器的该目录运行 `python3 -m http.server 6007 --bind 127.0.0.1`。
静态评审只需要 Python 3，无需安装项目依赖或启动 Workloom Host。

工具栏可以切换 Loom Obsidian、Loom Vellum 和四种视口。打开 Accessibility 面板查看当前 Story 的检查结果。
自动化可直接访问 `/iframe.html?id=ui-button--default&args=disabled:true&globals=theme:light`。
Story ID 见 `/index.json`，组件属性与 Story 的对应关系见 `/manifests/components.json`。

开发时运行 `pnpm storybook:dev`。支持 HTTP 传输的 MCP 客户端可连接
<http://127.0.0.1:6006/mcp>，调用 `docs-list` 或 `docs-show`。MCP 服务仅在开发模式提供。

在桌面源码中复用组件时，按 `/index.json` 的 `componentPath` 导入。
MCP 生成的示例可能写成 `from 'desktop'`；应用没有这个包导出。例如 Button 应从
`@/components/ui/button` 导入。

desktop 不设自动化断言套件。Story 的 `play` 负责操作与等待；用离屏输出检查状态，再到真实 Host 页面读回同一结果。根 `pnpm run check` 已构建静态评审包。

## 离屏观测

在仓库根运行 `pnpm storybook:build` 后，指定 Story ID，无需另开服务：

```sh
pnpm ui:inspect --story workbench-providers-surface--ready --snap --tree --viewport 1440x900,400x900
pnpm ui:inspect --story workbench-providers-surface--detail-return-focus --tree \
  --script '[{"action":"focus","selector":"#provider-card-codex"},{"action":"press","key":"Enter"},{"action":"press","key":"Enter"}]'
```

CLI 使用本机 Chrome 或 Chromium，可用 `CHROME_PATH` 指向可执行文件。默认输出到 `.local/ui-inspect/`，两种主题各取 1440×900；用 `--theme light|dark|both`、`--viewport` 和 `--out` 调整。配合 `--story` 的 `--base-url` 可复用运行中的 Storybook；查本地实页则改用 `--url http://127.0.0.1:<port>/...`。

`--script` 接受 JSON 数组或文件路径。用 `click` / `focus` 加 `selector` 定位控件，`press` 加 `key` 操作键盘，`waitText` 加 `text` 等待可见文案。每步的焦点与可访问性树都在 JSON 的 `steps` 中；截图和顶层树对应最后一帧。刷新失败场景初始保留三张卡片并播报错误，重新检测可恢复。焦点场景进入详情后可点「模拟当前实例离线移除」观察标题接收焦点。

按主题与视口检查 JSON 的 `overflowX`、`activeElement`、`activeOutlineStyle`、`consoleErrors` 和 `pageErrors`。非回环网络请求会被拦截并列入 `blockedExternalUrls`。对比交互前后时使用不同的 `--out`，避免同名证据被覆盖。
