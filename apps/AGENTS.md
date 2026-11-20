# 应用源码

Server 位于 server/，仅监听回环地址。修改后从仓库根目录运行 `pnpm run check`（约定、Lint、Knip、类型检查与构建）；dist/ 为构建产物，不提交。

编写或修改源码时，遵循 [工程与写作规范 · 代码注释](../docs/handbook/standards/engineering-and-writing.md#代码注释)（默认不写冗余注释，保留必要契约与约束，改代码时同步核对受影响的旧注释）。
