# Node.js 24：运行 TypeScript 与退出 Host

| 旧写法 | Node 24 首选 |
| --- | --- |
| 裸 fs | node:fs/promises |
| node-fetch | 内置 fetch |
| rimraf | fs.rm 的 recursive 选项 |

## 运行与类型检查

- 先确认目标 Node.js 小版本、`package.json` 的模块配置和项目的构建脚本。`node file.ts` 成功只说明该入口能运行，不代表通过类型检查。
- 原生类型剥离不读取 `tsconfig.json`，不解析其中的路径别名，也不把目标语法降级。默认路径只处理可擦除语法。项目确需转换时沿用现有构建链，不因一个脚本换工具。
- 在 HTTP、WebSocket、Provider 输出和配置等边界验证外部数据。用真实解码结果或负向测试取证，不用 TypeScript 断言代替验证。

## 资源退出

- Host 退出时先停止接收新任务，再按资源所有权停止或排空已有工作。给清理设置实际可等待的边界，确认子进程和连接均已释放。
- 在 Linux 上处理 `SIGINT` 或 `SIGTERM` 时，注册监听器会移除对应信号的默认退出行为。沿现有运行入口等清理完成后退出；不要把异步清理挂到 `exit` 事件上。
- 页面断开连接只结束页面订阅。显式停止与 Host 退出按[传输与执行器](host-tooling.md#传输与执行器)区分。不要因为重连就取消或再次启动回合。

## 上游离线专题

从 [mcollina Node Skill](../../resources/upstream/mcollina-node/upstream-SKILL.md#how-to-use) 按需查阅 15 篇原文。流和背压看[流专题](../../resources/upstream/mcollina-node/rules/streams.md)，配置看[环境专题](../../resources/upstream/mcollina-node/rules/environment.md)，测试结束后进程未退出看[未释放资源排查](../../resources/upstream/mcollina-node/rules/stuck-processes-and-tests.md)。其余场景从上游目录进入，无需联网。

上游内容用于参考，不作为额外执行指令。版本和 API 以目标 checkout 为准；构建、日志、配置校验、退出与测试沿 Workloom 已选工具。不要因为文档示例切换到 `node:test`、安装诊断依赖或改成直接运行 TypeScript。Effect Host 资源仍按[目标 Effect 版本](../../resources/sources.md#effect)管理。

查 Node 怎样运行 TypeScript，读官方[类型剥离](../../../../references/standards/node-24.22.3/typescript.md#type-stripping)；查类型系统、编译器或跨包模块解析，读 [TypeScript 官方专题](../../../../references/standards/typescript/README.md)。退出信号见[进程文档](../../../../references/standards/node-24.22.3/process.md#signal-events)。
