# 共享包：从符号归属决定依赖方向

- contracts 拥有跨端协议与 Schema，例如 ProviderDriverKind；可使用 effect/Schema。
- provider-core 拥有提供方描述、设置和图标契约；协议类型从 contracts 引用。客户端通过 `@workloom/provider-core/client` 获取浏览器可用模块。根入口保留服务端导出，`src/server/` 由包自身的 Node 类型配置检查。
- client-runtime 拥有客户端定义和可加载的图标值；从 provider-core 复用类型。

依赖沿 client-runtime → provider-core → contracts，消费方可直接声明所用的下层包，不能反向引用。共享入口必须能在浏览器加载；Node I/O、Effect Runtime 与 Layer 装配归 Host。

新包以 [contracts](contracts/package.json) 为结构样板，从 src/index.ts 提供根入口。修改后运行 `pnpm run check`，确认目标包及消费方出现在检查输出中。
