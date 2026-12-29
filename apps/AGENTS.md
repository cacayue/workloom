# 应用源码

组件按[设计 §6.5](../ui-design/DESIGN.md#65-桌面端组件开发与样式归属)，控件、色彩或焦点先 pnpm guidance retrieve desktop-accessibility。Story 离屏后走真实 Host。
server 仅回环，projects.* 单用户写经 guardWrite 防跨站，ID 不验身份；共享前另设计主体与项目授权。HTTP/WS 先查 protocol-contract-boundaries，desktop 不复制响应 Schema，server 禁同配置双校验。
Server 修改后根跑 pnpm run check && pnpm test，不提交 dist。获准测试用 Vitest 禁 node:test；Effect 用 @effect/vitest，虚拟时钟 it.effect，子进程或墙钟 it.live。同步受影响[注释](../docs/handbook/standards/engineering-and-writing.md#代码注释)。
