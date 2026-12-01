# 共享包规则

- `packages/` 仅放跨端或跨应用共享代码，依赖单向无环，禁止依赖 `@types/node`。
- `contracts` 契约边界先查 `pnpm guidance retrieve protocol-contract-boundaries`。按领域子目录和 `kebab-case` 组织。仅真实跨进程线协议可使用浏览器安全、无副作用的 `zod` 与 `@orpc/contract`；未传输的内部契约保留纯 TS。禁止 `effect`、`@types/node`、`node:*` 导入、服务端实现及 UI 元数据。见 [ADR 0009](../docs/decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)。
- 不提前创建无真实消费者的包或孤立文件；参考上游项目时只借鉴架构边界，不照搬其兼容胶水与运行时耦合。
- 现有包清单与入口以各包 `package.json` 和 `src/index.ts` 为准；详细规范按需运行 `pnpm guidance search <关键词>`，工程复盘查 [docs/lessons](../docs/lessons/README.md)。
- [ADR 0012](../docs/decisions/0012-desktop-verification-without-test-suite.md) 规定 desktop 不设自动化断言套件；跨端协议行为由拥有该契约的包验证，不把桌面场景搬入共享包。核心包默认只运行已有测试；按[测试编写边界](../docs/handbook/standards/engineering-and-writing.md#测试编写边界)获得明确授权后，共享包测试统一使用 Vitest（保持浏览器安全，禁止导入 `node:*` 与 `@types/node`）。修改后从仓库根运行 `pnpm run check` 与已有回归套件 `pnpm test`，报错按提示执行 `pnpm guidance retrieve <id>`。
- 编写或修改源码时，遵循 [工程与写作规范 · 代码注释](../docs/handbook/standards/engineering-and-writing.md#代码注释)（默认不写冗余注释，保留必要契约与约束，改代码时同步核对受影响的旧注释）。
