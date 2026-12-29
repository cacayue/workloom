# 共享包

仅跨端或应用间真实复用，依赖无环，不搬上游胶水。contracts 先查 protocol-contract-boundaries：领域 kebab-case，真实跨进程仅浏览器安全无副作用 zod、@orpc/contract，内部纯 TS，禁 Effect、Host 实现和 UI 元数据。共享包含测试禁 node:*、@types/node。
契约由归属包验，勿搬桌面场景；获准测试用 Vitest。核对注释，根跑 pnpm run check && pnpm test，按报错取卡。
