# 离线评审桌面组件

从仓库根运行 `pnpm storybook:build && pnpm storybook:preview`，访问
<http://127.0.0.1:6007>。也可以复制整个 `apps/desktop/storybook-static/`，
在目标机器的该目录运行 `python3 -m http.server 6007 --bind 127.0.0.1`。
静态评审只需要 Python 3，无需安装项目依赖或启动 Workloom Host。

工具栏可以切换 Orca Dark、T3 Light 和四种视口。打开 Accessibility 面板查看当前 Story 的检查结果。
自动化可直接访问 `/iframe.html?id=ui-button--default&args=disabled:true&globals=theme:light`。
Story ID 见 `/index.json`，组件属性与 Story 的对应关系见 `/manifests/components.json`。

开发时运行 `pnpm storybook:dev`。支持 HTTP 传输的 MCP 客户端可连接
<http://127.0.0.1:6006/mcp>，调用 `docs-list` 或 `docs-show`。MCP 服务仅在开发模式提供。

在桌面源码中复用组件时，按 `/index.json` 的 `componentPath` 导入。
MCP 生成的示例可能写成 `from 'desktop'`；应用没有这个包导出。例如 Button 应从
`@/components/ui/button` 导入。
