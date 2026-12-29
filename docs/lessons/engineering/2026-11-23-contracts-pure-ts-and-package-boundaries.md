# 共享包纯 TS 化与反上游污染复盘

- 日期：2026-11-23
- 修订状态：**部分条款已被 [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 修订（2026-11-27）**
- 适用范围：Workloom `packages/*`、`apps/server`、`scripts/check-repo-conventions.mjs`（Node 24 / TypeScript 6 / pnpm workspace）
- 关联上下文：Issue #5 本地运行切片、`bf62c6a` 后的共享包收敛

> [!IMPORTANT]
> **ADR 0009 修订说明**：本复盘中“`packages/contracts` 全面零运行时纯 TS”的结论已被 [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 修订。现行规则允许 `packages/contracts` 针对真实跨进程线协议受控引入浏览器安全、无副作用的 `zod` 与 `@orpc/contract` 作为单一事实源，未传输的内部契约仍保持纯 TS；本复盘中关于禁止 `effect` / `node:*` / `@types/node`、禁止根目录平铺文件、强制 `kebab-case` 以及禁止服务端/UI 元数据泄漏的约束继续有效（见 `C7`、`C8`、`C12`）。

## 症状

1. `packages/contracts/src/` 根目录平铺 21 个文件，同时混用 `effect/Schema` 与纯 TS `interface`，命名混用 `camelCase` 与 `kebab-case`。
2. `packages/provider-core` 仅因两处 `NodeJS.ProcessEnv` 类型标注被迫引入 `@types/node` 和 `"types": ["node"]`，并在包根和 `./client` 子路径之间增加隔离维护成本。
3. `packages/client-runtime` 重复定义了 `ProviderClientDefinition`，同时 `knip.jsonc` 累积了 6 条文件级 `ignoreIssues` 豁免。

## 证据支持的原因

1. **直接移植参考项目实现而非翻译边界**：提交 `4539c9a` 引入了 T3 Code 的 `settings.ts`（685 行）、`baseSchemas.ts`（`SchemaTransformation`、`ForwardCompatibleArray`、`OmittedWhenNull`）、服务端异常类（`ServerSettingsError`）及 `Schema.annotateKey` 表单宏，将上游旧版兼容包袱和全栈 `Effect` 风格带入了共享契约包。
2. **规则与架构基线漂移**：旧版 `packages/AGENTS.md` 仍允许 `contracts` 使用 `effect/Schema` 且描述 `provider-core` 使用 Node 类型配置，与 [01 技术栈与构建边界](../../architecture/01-technology-stack.md#effect-仅用于-host-基础设施)“Effect 仅用于 Host 基础设施”的约定冲突。
3. **先囤文件再接消费者**：在 `apps/server` 与 `apps/desktop` 尚未接线前提前放入草稿文件和未引用工具，导致 `knip` 持续报错或依赖豁免名单掩盖问题。

## 有效方案与失败尝试

- **失败/高成本路径**：继续保留 `contracts` 对 `effect` 的依赖并通过 `import type` / 子路径特例 / `knip.jsonc` 豁免打补丁，每次改动都会牵动多包配置且持续误导后续开发。
- **有效方案**：
  1. 将 `packages/contracts` 全面改为零运行时纯 TS 类型（`interface`/`type`/`as const`），按领域重排为 `shared/`、`workspace/`、`runtime/`、`provider/`、`settings/` 五个子目录并统一 `kebab-case`，移除 `effect` 依赖。
  2. 将配置加载、运行时校验（`ServerSettingsError`、`loadServerSettings`）归位到 `apps/server/src/settings/` 并由 `apps/server/src/main.ts` 接通调用链。
  3. 清除 `packages/provider-core` 中的 `effect/Schema` / `Schema.TaggedError` 与 `NodeJS.ProcessEnv`（改为 `Readonly<Record<string, string | undefined>>`），移除 `@types/node` 依赖；消除 `packages/client-runtime` 重复定义与多余依赖。
  4. 删去 `knip.jsonc` 全部旧 `ignoreIssues` 豁免。

## 验证

在仓库根目录执行 `pnpm run check`，确认以下 6 项全部通过（0 errors / 0 warnings）：
- `pnpm run check:conventions`（含新增 `C7`、`C8`）
- `pnpm run lint`（`oxlint`）
- `pnpm run check:knip`
- `pnpm run typecheck`（覆盖全部 5 个工作区项目）
- `pnpm run build`
- `pnpm guidance validate`

## 预防与恢复

- **预防（已升级至规范与门禁）**：
  - 机器门禁：已在 [scripts/check-repo-conventions.mjs](../../../scripts/check-repo-conventions.mts) 新增 `C7`（共享包禁引 `@types/node`、`contracts` 禁引 `effect`）和 `C8`（`contracts/src/` 禁止根目录平铺业务文件且文件名强制 `kebab-case`）。
  - 规则与检索：已精简 [packages/AGENTS.md](../../../packages/AGENTS.md) 并更新 [package-dag-and-ssot.md](../../../.agents/skills/workloom/guidance/engineering/package-dag-and-ssot.md)，后续通过 `pnpm guidance search <关键词>` / `pnpm guidance retrieve <id>` 按需获取细则。
- **恢复**：若后续误将运行时依赖或平铺文件引入 `packages/`，运行 `pnpm run check` 会按 `C5`/`C7`/`C8` 或 `check:knip` 精准定位，按报错提示执行 `pnpm guidance retrieve <id>` 修复即可。
