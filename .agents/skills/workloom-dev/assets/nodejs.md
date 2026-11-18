# Node.js 24：运行 TypeScript 与退出 Host

## 运行与类型检查

- 先确认目标 Node.js 小版本、`package.json` 的模块配置和项目的构建脚本。`node file.ts` 成功只说明该入口能运行，不代表通过类型检查。
- 原生类型剥离不读取 `tsconfig.json`，不解析其中的路径别名，也不把目标语法降级。默认路径只处理可擦除语法。项目确需转换时沿用现有构建链，不因一个脚本换工具。
- 在 HTTP、WebSocket、Provider 输出和配置等边界验证外部数据。用真实解码结果或负向测试取证，不用 TypeScript 断言代替验证。

## 资源退出

- Host 退出时先停止接收新任务，再按资源所有权停止或排空已有工作。给清理设置实际可等待的边界，确认子进程和连接均已释放。
- 在 Linux 上处理 `SIGINT` 或 `SIGTERM` 时，注册监听器会移除对应信号的默认退出行为。沿现有运行入口等清理完成后退出；不要把异步清理挂到 `exit` 事件上。
- 页面断开连接只结束页面订阅。显式停止与 Host 退出按[传输与执行器](host-tooling.md#传输与执行器)区分。不要因为重连就取消或再次启动回合。

维护来源：[Node.js 24 TypeScript](https://nodejs.org/docs/latest-v24.x/api/typescript.html)、[Node.js 24 Process](https://nodejs.org/docs/latest-v24.x/api/process.html#signal-events)。这些链接不属于日常读取步骤。
