# 共享包规则

- `packages/` 仅放跨端或跨应用共享代码，依赖单向无环，禁止依赖 `@types/node`。
- `contracts` 保持零运行时纯 TS 契约（按领域子目录、`kebab-case` 命名）；运行时校验、服务端异常与 `Effect` 生命周期归 `apps/server`，UI 元数据归 `apps/desktop`。
- 不提前创建无真实消费者的包或孤立文件；参考上游项目时只借鉴架构边界，不照搬其兼容胶水与运行时耦合。
- 现有包清单与入口以各包 `package.json` 和 `src/index.ts` 为准；详细规范按需运行 `pnpm guidance search <关键词>`，工程复盘查 [docs/lessons](../docs/lessons/README.md)。
- 默认不新增或修改测试；按[测试编写边界](../docs/handbook/standards/engineering-and-writing.md#测试编写边界)获得明确授权后，共享包测试统一使用 Vitest（保持浏览器安全，禁止导入 `node:*` 与 `@types/node`）。修改后从仓库根运行 `pnpm run check` 与已有回归套件 `pnpm test`，报错按提示执行 `pnpm guidance retrieve <id>`。
- 编写或修改源码时，遵循 [工程与写作规范 · 代码注释](../docs/handbook/standards/engineering-and-writing.md#代码注释)（默认不写冗余注释，保留必要契约与约束，改代码时同步核对受影响的旧注释）。
