---
type: dev-plan
issue: 288
related_issues: [283, 284, 286]
milestone: M1.5
track: foundation
status: active
code_status: implemented
verify_status: automated-passed-pending-4a
prs: []
created_at: 2026-12-11
updated_at: 2026-12-11
---

# #288 M1.5 双模型架构筛查与 M1.6 前置解耦修复计划

## 1. 目标边界、基线与授权

- **合同入口**：[Issue #288](https://github.com/cacayue/workloom/issues/288) · 本地工作项 [m1.5-unix-arch-remediation.md](../../work/m1.5-unix-arch-remediation.md)（Milestone: `M1.5` / Track: `foundation` / `type:refactor`）。
- **代码基线**：分支 `refactor/issue-288-unix-arch-remediation`（源码取证基线 `milestone/m1.5` @ `dc149687`，已合入 `#284` 工程经验与 `#286` / PR `#287`）；初筛来源为 `antigravity/gemini-4-hydrogen` 与 `codex/gpt-6.2-sol` 双路独立只读审查，本文所有 `file:line` 与类型签名均已按 `dc149687` 实码复核。**实施前基线对齐提醒**：当前本地 `milestone/m1.5` 已推进至 `248cfba6`（含侧边栏、工作台与 `story-transport` 后续演进），获代码实施授权后须先 rebase/同步至最新 `milestone/m1.5` 并重核受影响的桌面端调用方行号，再按本文契约施工。
- **架构与零破坏红线**：
  1. **协议与数据兼容**：保持现有 oRPC / SSE 线协议、SQLite Schema 与 Codex 既有行为兼容（其中 **W1.4** 修正 `readHistory` 使用线程绑定 `cwd` 属于**有意行为修正**，用于修复多项目/多 worktree 下的工作区上下文错位；其余子项保持对外行为 100% 等价）。
  2. **ADR 0009（`@workloom/contracts` 浏览器纯净边界）**：禁止在 `packages/contracts` 引入任何 Node 内置模块或 Effect 依赖。
  3. **ADR 0012（`apps/desktop` 4A 验收边界）**：`apps/desktop` 不设自动化测试套件，固定走 4A（静态检查、同构 Story、离屏观测与实页验收）；核心包及治理脚本默认不新增、修改或删除任何测试文件，除非获得明确写测授权。
- **当前阶段授权**：仅完成施工级 `PLAN.md`、`docs/work/m1.5-unix-arch-remediation.md` 与 `docs/plans/README.md` 的文档核验与对齐；生产代码实施、提交与 PR 合入须在计划评审后按阶段授权。

### 明确不做（Global Non-Goals）

- **不强行合并 `workspace-git.ts` 与 `git-diff-summary.ts` 的进程执行器**：两处超时、缓冲与 literal pathspec 预算不同，保留 `baseGitEnv` 纯基线共享即可。
- **不合并两条 SSE 恢复状态机**：索引流靠新连接全量快照恢复，详情流靠 `afterSeq` 补帧与换 Run 暂存恢复，语义正交，仅共享 `decodeSseFrame`。
- **不专门搬目录、消灭纯 `import type` 环或批量合并 3–10 行微文件**：收益远低于 Wave 1–4；微文件仅在顺手改动周边时按需收口。
- **不提前设计 Pi/ACP 动态设置表单**：桌面端先保持现有 Codex 表单字段兼容，新驱动初期走文件配置与注册表校验。

## 2. 分波次总览（按 ROI 排序）

| Wave | 主题 | 核心目标 | 涉及包/域 |
| --- | --- | --- | --- |
| **Wave 1** | M1.6 多驱动前置解耦（ROI #1） | 消除通用层 `"codex"`/`"pi"` 与 `plan` 硬编码；对齐 `readHistory` 的 `checkout` 根目录上下文 | `packages/contracts`、`packages/provider-core`、`apps/server` |
| **Wave 2** | 侧边栏 HTTP 1+N 消除与探测超时对齐（ROI #2） | 撤掉前端按线程扇出的 `sidebarSnapshot` 与 3s 轮询；对齐 `providers.list` 探测超时与 SSE 重放常量 | `packages/contracts`、`apps/server`、`apps/desktop` |
| **Wave 3** | 契约断点、失败早报与门禁补漏（ROI #3） | 约束内部错误码联合类型并透出诊断信息；修复 `git show-ref` 吞错；下沉纯函数并收紧 C11；收拢草稿状态写入 | `packages/provider-core`、`apps/server`、`apps/desktop`、`scripts/conventions` |
| **Wave 4** | 工程脚本去重与大容量可观测性基线（ROI #4） | 提取共享 `parseWorktreeRecords(raw)`；建立 200/500 线程首帧与提交扇出量化基线 | `scripts/`、`apps/server` |

---

## 3. 分波次施工方案

### Wave 1 · M1.6 多驱动前置解耦（ROI #1）

**目标**：让 M1.6 接入第二个驱动（Pi / ACP）时无需在 `apps/server/src/runtime/`、`providers/provider-registry.ts`、`settings/settings-service.ts` 中新增任何驱动名字符串分支，并消除多 worktree 场景下 `readHistory` 使用 Registry `cwd` 导致的工作区上下文错位（W1.4 为有意行为修正）。

#### 1.1 源码实测锚点与问题清单

| 子项 | 核实后的精确 `file:line` | 现状缺陷与偏差说明 |
| --- | --- | --- |
| **W1.1** | `packages/contracts/src/provider/provider-session.ts:9-20`<br>`apps/server/src/providers/codex/codex-adapter.ts:66-81`<br>`apps/server/src/providers/provider-registry.ts:14-20, 68, 88-97`<br>`apps/server/src/runtime/runtime-host.ts:72`<br>`apps/server/src/main.ts:36-42` | `ProviderCapabilities` 位于 `@workloom/contracts`（`provider-session.ts:10-20`），缺少交互模式能力字段（仅有 `supportedRuntimeModes`）；`CODEX_CAPABILITIES`（`codex-adapter.ts:66-81`）未声明交互模式；`provider-registry.ts:88-93` 是在全局配置未命中**已启用实例**时才走默认优先序，且 `L90` 硬编码 `i.adapter.driverKind === "codex"`；`provider-registry.ts:68` 接收可选 `interactionMode?: ProviderInteractionMode`（`runtime-host.ts:72` 会传 `undefined`），而 `L95` 硬编码 `instance.driverKind === "codex" && interactionMode === "plan"` 拒绝 `plan` 模式。 |
| **W1.2** | `packages/provider-core/src/driver/provider-driver.ts:8-13, 31-40`<br>`packages/provider-core/src/index.ts:1`<br>`apps/server/src/runtime/run-dispatch.ts:154-159`<br>`apps/server/src/runtime/run-executor.ts:32-49`<br>`apps/server/src/runtime/runtime-host.ts:28, 60-63, 315-317`<br>`apps/server/src/main.ts:33-46`<br>`apps/server/src/runtime/__tests__/runtime-host.test.ts:109-118` | `run-dispatch.ts:155` 硬编码 `lease.runtime.driverKind === "codex" ? "Codex" : lease.runtime.driverKind === "pi" ? "Pi" : lease.runtime.driverKind`；`ProviderDriverMetadata`（`provider-driver.ts:8-13`）未 `export`（注意 `packages/provider-core/src/index.ts:1` 已有 `export *`，导出后自动透出）。**关键约束**：`ProviderRegistry` 服务类型由 `liveRegistry` 推导（`provider-registry.ts:164`），新增必填方法会破坏 `runtime-host.test.ts:109-118` 的 `Layer.succeed` 夹具，因此必须改为由 `main.ts:33-46` 从现成 `providerDrivers` 绑定查询函数，经 `makeRuntimeHostLayer` 的可选参数注入。 |
| **W1.3** | `packages/contracts/src/settings/settings-contract.ts:9-16`<br>`packages/provider-core/src/driver/provider-driver.ts:31-40`<br>`apps/server/src/providers/codex/codex-driver.ts:53-65`<br>`apps/server/src/providers/driver-registry.ts:28-49`<br>`apps/server/src/settings/settings-service.ts:7, 53-63, 95-99, 120-136, 139`<br>`apps/server/src/transport/http/routers.ts:17-36`<br>`apps/server/src/main.ts:28-35, 62`<br>`apps/server/src/settings/__tests__/settings-service.properties.test.ts:140-172, 215-220` | `settings-service.ts:58` 硬编码 `instance.driver !== "codex"`、`L96` 硬编码 `instance.driver === "codex"` 并直接调用 `editableCodexConfigSchema.safeParse`；`L120-136` 含 `update`（`L127`）、`reload`（`L130`）、`overwriteDefaults`（`L135`）共 **3 处内部 `return get()`**，`L139` 为 `Layer.effect(SettingsService, Effect.promise(createSettings))`（直接传函数引用，给 `createSettings` 加默认参数会因 `Effect.promise` 要求 `(signal: AbortSignal) => Promise<A>` 触发 `TS2345`）；`routers.ts:27-35` 暴露 **5 个入口**（`get`、`update`、`resetWorkbench`、`reload`、`overwriteDefaults`）。**关键约束**：`main.ts:62` 先提供 `settingsLayer`，`main.ts:33` 才构建 `ProviderDriverRegistry`；且 `settings-service.properties.test.ts:140-172, 215-220` 经 `settingsLayer` 裸调 `get()`/`update()`，若省略 resolver 静默跳过投影或拒绝编辑将直接回归。 |
| **W1.4** | `apps/server/src/providers/provider-registry.ts:45, 99-111, 158-159`<br>`apps/server/src/runtime/thread-read.ts:18-42`<br>`apps/server/src/runtime/runtime-host.ts:64-67, 71-85`（参考：`L212-215` 为 `workspaceImageRoot`，非历史回读调用点）<br>`apps/server/src/runtime/workspace-git.ts:16-19` | `provider-registry.ts:45` 用启动时 Registry `cwd` 构造静态 `historyPolicy`，在 `readHistory`（`L105`）传给 `adapter.openSession`；而 `thread-read.ts:32-42` 对每个 `(instanceId, providerThreadId)` 绑定分别回读，不能只取线程最新 Run 的 `cwd`。此外 `workspace-git.ts:16` 的 `git()` 不接受 `AbortSignal`，冷读解析目录时不能盲目照搬无取消控制的 `workspace.prepare`。 |

#### 1.2 Before → After 接口与契约变更

1. **交互模式能力、省略模式归一与默认驱动优先序（W1.1）**
   - `packages/contracts/src/provider/provider-session.ts:10-20`（遵守 ADR 0009，纯 TS 零 Node/Effect 依赖）：
     ```ts
     export interface ProviderCapabilities {
       // ...existing fields unchanged
       readonly supportedRuntimeModes: readonly RuntimeMode[];
       readonly supportedInteractionModes?: readonly ProviderInteractionMode[];
     }
     ```
   - `apps/server/src/providers/codex/codex-adapter.ts:66-81`：在 `CODEX_CAPABILITIES` 补充 `supportedInteractionModes: ["default"]`。
   - `apps/server/src/providers/provider-registry.ts:14-20, 88-97`：
     ```ts
     type Options = {
       // ...existing fields unchanged
       readonly preferredDefaultDrivers?: readonly ProviderDriverKind[];
     };
     ```
     - `L88-91`：仅当全局配置未命中**已启用实例**（`configured` 为空）时，按 `preferredDefaultDrivers` 顺序查找首个已启用实例，仍未命中再退回首个 `enabled` 实例；`main.ts:36-42` 显式传入 `preferredDefaultDrivers: ["codex"]` 保持零行为变化。
     - `L95-97`：保留 `instance.adapter.getCapabilities()` 的 Effect 执行与 `Effect.mapError(unavailable)` 映射，并先归一可选 `interactionMode`（`runtime-host.ts:72` 可传 `undefined`）：
       ```ts
       const capabilities = await Effect.runPromise(
         instance.adapter.getCapabilities().pipe(Effect.mapError(unavailable)),
       );
       const mode = interactionMode ?? "default";
       if (!(capabilities.supportedInteractionModes ?? ["default"]).includes(mode)) {
         throw new RuntimeError("Runtime:PolicyNotAllowed");
       }
       return { selection, supportedRuntimeModes: capabilities.supportedRuntimeModes };
       ```
       **语义约定**：未声明 `supportedInteractionModes` 的驱动默认仅支持 `"default"`。

2. **驱动展示名经 `main.ts → makeRuntimeHostLayer` 可选注入（W1.2）**
   - `packages/provider-core/src/driver/provider-driver.ts:8`：将 `interface ProviderDriverMetadata` 改为 `export interface ProviderDriverMetadata`（`packages/provider-core/src/index.ts:1` 已有 `export * from "./driver/provider-driver.ts"`，无需重复重导出）。
   - **不修改 `ProviderRegistry` 服务接口**（零破坏 `runtime-host.test.ts:109-118` 的 `Layer.succeed` 夹具）。
   - `apps/server/src/runtime/run-executor.ts:32-49`：`RunExecutorOptions` 增加可选回调 `readonly resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string;`。
   - `apps/server/src/runtime/runtime-host.ts:28, 60-63, 315-317`：`startRuntimeHost` 与 `makeRuntimeHostLayer` 在末尾增加可选参数 `resolveDriverDisplayName?: (driverKind: ProviderDriverKind) => string`，透传给 `makeRunExecutor`。
   - `apps/server/src/main.ts:33-46`：从现成 `providerDrivers` 绑定 `(driverKind) => providerDrivers.get(driverKind)?.metadata.displayName ?? driverKind` 传入 `makeRuntimeHostLayer`。
   - `apps/server/src/runtime/run-dispatch.ts:155`：`harness: state.options.resolveDriverDisplayName?.(lease.runtime.driverKind) ?? lease.runtime.driverKind`（缺省自动回退 `driverKind`）。

3. **驱动级可编辑配置投影器、默认装配与 5 入口全覆盖（W1.3）**
   - `packages/contracts/src/settings/settings-contract.ts:9-16`：保持既有 Zod 线协议与 `editableCodexConfigSchema` 导出不变，补充导出精确公开投影类型 `export type EditableProviderConfig = z.infer<typeof editableCodexConfigSchema>;`（严格对齐 `publicInstance.shape.config`，避免退化为宽松 `Record<string, unknown>`）。
   - `packages/provider-core/src/driver/provider-driver.ts:31-40`：新增纯解析端口（不把 Zod 引入 `provider-core`）：
     ```ts
     export type EditableConfigParseResult<T = Record<string, unknown>> =
       | { readonly success: true; readonly data: T }
       | { readonly success: false; readonly message?: string };

     export interface ProviderDriver<Config, R = never> {
       // ...existing fields
       readonly parseEditableConfig?: (raw: unknown) => EditableConfigParseResult;
     }
     ```
   - `apps/server/src/providers/codex/_internal/editable-config.ts`（新建内部纯模块，唯一事实源）：封装 `parseCodexEditableConfig(raw: unknown): EditableConfigParseResult<EditableProviderConfig>`（委托 `editableCodexConfigSchema.safeParse(raw)`，失败返回 `{ success: false, message: "Codex 设置字段无效，请检查配置文件。" }`）以及 `defaultEditableConfigResolver`（以 `CODEX_DRIVER_KIND` 复用同一投影器）。
   - `apps/server/src/providers/codex/codex-driver.ts:53-65`：绑定 `parseEditableConfig: parseCodexEditableConfig`。
   - `apps/server/src/providers/driver-registry.ts`：新增 `supportsEditableConfig(driverKind: ProviderDriverKind): boolean` 与 `parseEditableConfig(driverKind: ProviderDriverKind, raw: unknown): EditableConfigParseResult<EditableProviderConfig> | undefined`（解析成功后用 `editableCodexConfigSchema.safeParse` 或严格类型收窄确保返回形状严格对齐 `settings-contract.ts:9-16`）。
   - `apps/server/src/settings/settings-service.ts:7, 45-63, 79-139`：
     - 定义 `EditableConfigResolver`（`supportsEditableConfig` + `parseEditableConfig`），`createSettings(defaultResolver: EditableConfigResolver = defaultEditableConfigResolver)` 默认装配复用同一份 Codex 可编辑投影器，彻底移除 `settings-service.ts` 中的 `"codex"` 字面量与 `editableCodexConfigSchema` 直接导入，同时保证 `settings-service.properties.test.ts:140-172, 215-220` 裸调 `get()`/`update()` 零破坏；
     - **`L139` `settingsLayer` 调用点同步包装**：将 `Layer.effect(SettingsService, Effect.promise(createSettings))` 改为 `Layer.effect(SettingsService, Effect.promise(() => createSettings()))`（`Effect.promise` 要求 `(signal: AbortSignal) => Promise<A>`，直接传带默认参数的 `createSettings` 会触发 `TS2345`）；
     - `get(resolver = defaultResolver)`、`update(input, validate, resolver = defaultResolver)`、`reload(resolver = defaultResolver)`、`overwriteDefaults(resolver = defaultResolver)` 全部接受可选 `resolver`，且 **`L120-136` 的 3 处内部 `return get()`**（`update` `L127`、`reload` `L130`、`overwriteDefaults` `L135`）均改为 `return get(resolver)`；
     - 严格保留 3 条语义：① `config === undefined` 时不解析；② 解析失败写入 `diagnostics.push({ field: "providerInstances." + id, message: editable.message ?? "Provider 设置字段无效，请检查配置文件。" })`；③ 合并写入保留磁盘私有字段：当磁盘 `stored` 为 `null` 或 `undefined` 时均视为安全空基底 `{}` 合并编辑（`{ ...(stored ?? {}), ...config }`，严格对齐 `settings-service.ts:55-61` 的 `stored != null` 判定与 `codex/_internal/settings.ts:93`），**仅拒绝非空原始值与数组**（`stored != null && (typeof stored !== "object" || Array.isArray(stored))`）。
   - `apps/server/src/transport/http/routers.ts:17-36`：构造 `const resolver: EditableConfigResolver = drivers;` 并接齐**全部 5 个入口**：
     - `L27` `get` → `service.get(resolver)`
     - `L29` `update` → `service.update(input.body, validate, resolver)`
     - `L33` `resetWorkbench` → `service.update({ workbench: defaultServerSettings.workbench }, validate, resolver)`
     - `L34` `reload` → `service.reload(resolver)`
     - `L35` `overwriteDefaults` → `service.overwriteDefaults(resolver)`

4. **按原生绑定匹配 `attempt` 取路径并覆盖失效 worktree（W1.4）**
   - `apps/server/src/runtime/thread-read.ts:18-42`：
     - 内部回调签名扩展为 `readHistory: (binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) => Promise<HistoryValue | null>`；
     - 复用已取到的 `snapshot` 与 `runById`，在 `L32` 遍历每个 `binding` 时，按 `attempt.instanceId === binding.instanceId && attempt.providerThreadId === binding.providerThreadId` 倒序查找（`findLast`）匹配 `attempt` 对应 `runById.get(attempt.runId)?.firstContext?.policy.cwd`，将 `matchedCwd` 透传给 `readHistory(binding, threadId, signal, matchedCwd)`。
   - `apps/server/src/providers/provider-registry.ts:45, 99-111, 158-159`：**内外两层**（`registryView.readHistory` 与 `liveRegistry.readHistory`）均增加可选参数 `cwd?: string` 并逐层透传；`registryView.readHistory` 按调用动态构造 `const policy = { cwd: cwd ?? defaultCwd, runtimeMode: THREAD_RUNTIME_MODE, interactionMode: "default" } as const;`。
   - `apps/server/src/runtime/runtime-host.ts:64-67`：在 `createThreadRead` 回调中严格按以下**唯一回退顺序**处理 4 种边界，保持 **live session 优先** 与 **`AbortSignal` 取消语义**（Unix 下作为进程 `cwd` 使用必须同时可读且可进入，因此目录探测统一采用 `stat(dir).isDirectory()` + `access(dir, constants.R_OK | constants.X_OK)`，拒绝“可读但不可进入”的目录）：
     1. **Live 优先与取消检查**：先执行 `executor.readLiveHistory(threadId, binding)`（带 `15 seconds` 超时与 `{ signal }`）；命中直接返回；冷读前若 `signal?.aborted` 立即返回 `null`。
     2. **优先使用绑定匹配 `attempt` 的 `matchedCwd`**：若 `matchedCwd` 存在（含 Scratch 线程在 `runtime-host.ts:79-81` 保存的 `policy.cwd`），执行轻量异步目录探测（`stat(matchedCwd)` 确认 `isDirectory()` 且 `access(matchedCwd, constants.R_OK | constants.X_OK)` 确认可读且可进入，前后检查 `signal?.aborted`）；目录有效则直接使用 `matchedCwd`；若路径已删除、不可读或不可进入，**不抛错**，进入第 3 步检查静态候选路径。
     3. **其次检查线程绑定静态候选路径（覆盖无匹配 Run 与 `matchedCwd` 失效两类场景）**：读取 `workspaceStore.readBinding(threadId)`，若存在本地静态路径候选（`slot?.checkoutPath ?? project?.workspaceRoot`）且异步目录探测有效（`stat(dir).isDirectory()` + `access(dir, constants.R_OK | constants.X_OK)`，前后检查 `signal?.aborted`）则使用该路径；**不直接调用无 `AbortSignal` 控制的 `workspace.prepare` / `workspace-git.ts:16` `git()`**（若未来需冷读触发 `workspace.prepare`，必须先为 `git()` 接入 `AbortSignal` 并施加独立硬超时）。
     4. **兜底回退 Registry 默认 `cwd`（含无有效历史路径的 Scratch 线程）**：若静态候选缺失、不可访问，或 Scratch 线程（`projectId === null`）无有效历史 `matchedCwd`（不创建新 scratch 目录、只读无副作用），最终安全回退 `undefined`（由 `provider-registry.ts` 使用 Registry 默认 `cwd`）。

#### 1.3 受影响文件清单

| 文件 | 改动职责 |
| --- | --- |
| `packages/contracts/src/provider/provider-session.ts` | `ProviderCapabilities` 新增可选字段 `supportedInteractionModes` |
| `packages/contracts/src/settings/settings-contract.ts` | 导出 `EditableProviderConfig`（精确对齐 `editableCodexConfigSchema` 形状） |
| `packages/provider-core/src/driver/provider-driver.ts` | 导出 `ProviderDriverMetadata`、`EditableConfigParseResult`；`ProviderDriver` 新增可选 `parseEditableConfig`（`index.ts:1` 已有 `export *`） |
| `apps/server/src/providers/codex/_internal/editable-config.ts`（新建） | 唯一 Codex 可编辑投影器与 `defaultEditableConfigResolver` |
| `apps/server/src/providers/codex/codex-adapter.ts` | `CODEX_CAPABILITIES` 补充 `supportedInteractionModes: ["default"]` |
| `apps/server/src/providers/codex/codex-driver.ts` | 绑定 `parseEditableConfig` 复用内部唯一投影器 |
| `apps/server/src/providers/driver-registry.ts` | 新增 `supportsEditableConfig` / `parseEditableConfig` 查询方法 |
| `apps/server/src/providers/provider-registry.ts` | 移除 `"codex"` 默认选型与 `plan` 硬编码；`interactionMode` 省略归一为 `"default"`；内外两层 `readHistory` 透传可选 `cwd` |
| `apps/server/src/runtime/run-executor.ts`、`run-dispatch.ts` | `RunExecutorOptions` 增加可选 `resolveDriverDisplayName`，替换三元硬编码并缺省回退 `driverKind` |
| `apps/server/src/runtime/thread-read.ts`、`runtime-host.ts` | `makeRuntimeHostLayer` 接收可选 `resolveDriverDisplayName`；`thread-read.ts` 按绑定匹配 `attempt` 取 `cwd` 并经 `runtime-host.ts` 做 `stat().isDirectory()` + `access(..., constants.R_OK | constants.X_OK)` 可进入探测、失效降级与取消检查后透传 |
| `apps/server/src/settings/settings-service.ts`、`apps/server/src/transport/http/routers.ts` | 经 `EditableConfigResolver`（带默认装配）解耦 `"codex"`；`settings-service.ts:139` 改为 `Effect.promise(() => createSettings())` 规避 `TS2345`；接齐 5 个路由入口与 3 处内部 `return get(resolver)` |
| `apps/server/src/main.ts` | 向 `makeProviderRegistryLayer` 传入 `preferredDefaultDrivers: ["codex"]`，向 `makeRuntimeHostLayer` 传入由 `providerDrivers` 绑定的展示名解析函数 |

#### 1.4 最小零破坏实现路径

1. **契约与核心端口先行**：扩展 `@workloom/contracts`（`supportedInteractionModes?`、`EditableProviderConfig`）与 `@workloom/provider-core`（导出 `ProviderDriverMetadata`、`EditableConfigParseResult` 与可选 `parseEditableConfig`），全为向后兼容扩展。
2. **Codex 驱动与共享可编辑投影器**：提取 `_internal/editable-config.ts`，在 `codex-adapter.ts` 声明 `supportedInteractionModes: ["default"]`，在 `codex-driver.ts` 挂载 `parseEditableConfig`。
3. **通用层去硬编码与默认装配保底**：依次改造 `driver-registry.ts`、`provider-registry.ts`、`settings-service.ts`（含默认装配、`L139` `Effect.promise(() => createSettings())` 包装与 3 处 `return get(resolver)`）、`routers.ts`（5 入口全接齐）、`run-executor.ts`/`run-dispatch.ts`/`thread-read.ts`/`runtime-host.ts`（目录探测含 `stat().isDirectory()` + `access(..., constants.R_OK | constants.X_OK)`）与 `main.ts`。
4. **验证测试零破坏**：不修改 `runtime-host.test.ts`、`settings-service.properties.test.ts` 与 `run-executor.test.ts` 任何测试文件，依靠可选参数与默认装配保证既有全部测试零回归。

#### 1.5 风险与回退边界

- **`ProviderRegistry` 服务类型破坏风险（已消除）**：展示名解析经 `main.ts → makeRuntimeHostLayer` 可选参数注入，不触碰 `ProviderRegistry` 推导类型，彻底规避 `runtime-host.test.ts:109-118` 编译失败。
- **`SettingsService` 裸调用兼容风险（已消除）**：`createSettings` 内置复用同一 Codex 投影器的 `defaultEditableConfigResolver`，同时 `routers.ts` 5 入口全量传入 `drivers`，既保证生产多驱动可扩展，又让 `settings-service.properties.test.ts:140-172, 215-220` 裸调用零回归。
- **已删除/不可进入 worktree 与冷读取消风险（已缓解）**：冷读严格按「绑定匹配 `attempt` 的 `matchedCwd` → 静态候选路径（`slot?.checkoutPath ?? project?.workspaceRoot`）→ Registry 默认 `cwd`」三级唯一顺序做轻量异步目录探测（`stat().isDirectory()` + `access(..., constants.R_OK | constants.X_OK)`），不触发无 `AbortSignal` 的 `git` 子进程，保证请求取消响应及时且历史记录始终可打开。
- **回退边界**：Wave 1 全部改动限定在服务端与可选契约字段，不涉及 SQLite 迁移与线协议变更，可按单个提交安全回滚。

#### 1.6 可复现验收线

- **静态与源码检查**：
  - `rg -n '"codex"|"pi"' apps/server/src/runtime/ apps/server/src/providers/provider-registry.ts apps/server/src/settings/settings-service.ts -g '!**/__tests__/**'` 返回 0 匹配（排除测试夹具如 `run-executor.test.ts:39`）。
  - `pnpm run check && pnpm test` 全绿（重点确认 `runtime-host.test.ts`、`settings-service.properties.test.ts`、`provider-registry` 与 `run-executor` 测试全通过，且零新增/修改/删除测试文件）。
- **行为核验**：
  - W1.1：省略 `interactionMode`（`undefined`）走默认能力校验通过；显式 `"plan"` 返回 `Runtime:PolicyNotAllowed`；无全局默认启用实例时按 `preferredDefaultDrivers` 选型。
  - W1.2：运行时记录的 `harness` 展示名与 `providerDrivers` 元数据一致，缺失回调时安全回退 `driverKind`。
  - W1.3：裸调 `settingsService.get()`/`update()` 正常投影公开 `config` 并保留磁盘私有字段；**从磁盘 `config: null` 出发编辑公开字段后可正常合并写入并回读**（仅非空原始值与数组被拒绝）；路由 5 入口（含 `resetWorkbench` 响应体）均返回经投影且符合 `settings-contract.ts` 的 `SettingsSnapshot`；并在 4A 实页验收中验证桌面端触发 `resetWorkbench` 后设置读回正常。
  - W1.4：多 worktree / 多原生绑定线程下，live session 优先返回；冷读按对应 `(instanceId, providerThreadId)` 匹配的 `attempt` 传入正确 `cwd`；当绑定历史路径 `matchedCwd` 失效（如 worktree 目录已删除、或**可读但不可进入** `chmod 0400` 导致 `access(..., constants.R_OK | constants.X_OK)` 失败）时，不抛错并按唯一回退顺序**先检查静态候选路径（`slot?.checkoutPath ?? project?.workspaceRoot`）存在且满足 `R_OK | X_OK` 则用之，否则回退至 Registry 默认 `cwd`**；Scratch 线程拆分为两例分别验收：① **有有效历史 `matchedCwd`**（`runtime-host.ts:79-81` 保存的 `policy.cwd` 存在且满足 `R_OK | X_OK`）→ 直接命中该历史 `matchedCwd`；② **无有效历史路径**（无历史 `policy.cwd` 或历史目录已删除/不可进入）→ 不创建新 scratch 目录、直接回退 Registry 默认目录；请求取消（`AbortSignal`）行为正常。

#### 1.7 Wave 1 Non-Goals

- 不修改 `settings-contract.ts` 现有对外 Zod 线协议（不引入多驱动动态表单 Schema）。
- 不调整 `main.ts` 中 `settingsLayer` 与 `ProviderDriverRegistry` 的 Effect Layer 依赖顺序。
- 不在本波次为 `workspace-git.ts:16` 改造 `AbortSignal` 链路，也不实现 Pi 或 ACP 驱动本体。

---

### Wave 2 · 侧边栏 HTTP 1+N 消除与探测超时对齐（ROI #2）

**目标**：彻底消除侧边栏对每条非归档线程扇出的 `sidebarSnapshot` HTTP 1+N 请求与活跃线程 3 秒轮询；对齐 `providers.list` / `providers.refresh` 内外层探测超时预算并消除未捕获 HTTP 500；同源化 SSE 断线重放上限与缓冲警戒常量。

#### 2.1 源码实测锚点与问题清单

| 子项 | 核实后的精确 `file:line` | 现状缺陷与偏差说明 |
| --- | --- | --- |
| **W2.1** | `apps/desktop/src/features/thread/thread-index.ts:12-24, 43-66, 112-114, 123-155`<br>`apps/desktop/src/features/thread/api.ts:25-26`<br>`apps/desktop/src/components/workbench/workbench-shell.tsx:351`<br>`apps/desktop/src/components/workbench/sidebar-status.ts:5-13`<br>`apps/desktop/src/components/workbench/thread-sidebar.tsx:88-117`<br>`apps/desktop/src/stories/workbench/story-transport.ts:86-90, 117, 139-143, 202-209, 242-255, 274-291`<br>`scripts/ui-inspect.mts:31-38`<br>`packages/contracts/src/runtime/thread-read.ts:20-32`<br>`apps/server/src/persistence/runtime/schema.ts:83-106`<br>`apps/server/src/persistence/runtime/thread-read-store.ts:29-35, 52-98, 123`<br>`apps/server/src/persistence/runtime/workspace-store.ts:36-42`<br>`apps/server/src/runtime/thread-event-bus.ts:4-35`<br>`apps/server/src/runtime/attempt-events.ts:36-43`<br>`apps/server/src/runtime/attempt-control.ts:156-162`<br>`apps/server/src/runtime/attempt-state.ts:108-126`<br>`apps/server/src/runtime/run-executor.ts:32-55, 113`<br>`apps/server/src/runtime/thread-read.ts:18-30, 65`<br>`apps/server/src/runtime/runtime-host.ts:60-67, 297`<br>`apps/server/src/transport/http/http-server.ts:90-95` | `thread-index.ts:128-134` 对每条非归档线程 `useQueries` 扇出 `threads.sidebarSnapshot(row.id, signal)`（即 `GET /api/threads/{threadId}?includeHistory=false&includeInputs=false`，`api.ts:25-26`），且含 `activeRun` 线程每 3 秒轮询一次（`L133`）。**关键核验发现**：`sidebarFacts()`（`L14-24`）实际消费 **6 个字段**——`attention`（`pendingRequests.length > 0`）、`completedAt`、`failure`、`model`、以及兜底 `branch`/`path`，因此仅加 `pendingRequestCount` 不足以撤掉 `sidebarSnapshot`，须在 `ThreadSummary` 一并补齐持久化轻量摘要与内存态 `pendingRequestCount`，并在 `pendingRequests` 变更时主动向索引流推 `thread.upserted`；同时须切掉 `recordSnapshot` 反写，并将 `thread-index.ts:43-66` 的单一写入拆为 SSE 写入与命令回包局部合并两个入口，防止 `rename`/生命周期命令回包（`workspace-store.ts:36`）覆盖较新的 `activeRun`、`sidebarMeta` 与内存态 `pendingRequestCount`。此外 `thread_events` 历史记录已存旧版 `threadUpdated`（`thread-read-store.ts:70, 123`），所有新增字段必须保持 `.exactOptional()` 向后兼容。 |
| **W2.2** | `apps/server/src/transport/http/routers.ts:42-45`<br>`apps/server/src/transport/http/error-mapper.ts:5-25`<br>`apps/server/src/providers/provider-registry.ts:12, 60-61, 93, 100-110, 126-159`<br>`apps/server/src/providers/codex/_internal/status-probe.ts:242-264`<br>`apps/server/src/providers/codex/_internal/managed-snapshot.ts:83-87`<br>`packages/provider-core/src/probe/layered-probe.ts:17-27`<br>`packages/provider-core/src/snapshot/managed-snapshot.ts:95-115`<br>`packages/contracts/src/provider/server-provider.ts:104` | **三重隐患**：① **超时倒挂与预算割裂**：内层 `runLayeredProbe` 默认预算 `20_000ms`（`layered-probe.ts:17`）且 `status-probe.ts:242` 解析 `WORKLOOM_PROBE_TIMEOUT_MS`，`provider-registry.ts:12` 静态写死 `PROBE_TIMEOUT = "30 seconds"`（同时被 `refreshAll` `L61`、`resolveModel` `L93`、`readHistory` `L104` 共用），而外层 `routers.ts:43` 的 `providers.list` 硬编码 `Effect.timeout("15 seconds")`；② **整组连坐、慢清理阻塞与并发状态隐患**：`listSnapshots`（`L60`）对单实例快照采用无锁读缓存（仍保留 `provider-registry.ts:126-152` 的配置视图 `Semaphore` 锁），`refreshAll`（`L61`）为持锁主动探测但对整组包一个 `Effect.timeout`，单个慢实例会连坐整个列表；且在 **Effect 4.1.5 中 `Effect.timeoutOrElse` 需等待可中断资源清理完成后才返回**，若探测终止清理本身较慢仍会拖死响应；同时 `managed-snapshot.ts:99` 在 `probe` 前递增 `generation`，若刷新被外层超时中断易干扰并发刷新读回；③ **未捕获 500**：`Effect.timeout` 抛出的超时错误在 `error-mapper.ts:21` 落入 `INTERNAL_SERVER_ERROR`（HTTP 500），且 `error-mapper.ts:7-11` 当前把非 `Runtime:ExecutionFailed` 的所有 `status >= 500`（含 503）全部抹成 `Server:InternalError`。 |
| **W2.3** | `apps/server/src/transport/http/http-server.ts:66-87` | `L68` 裸写 `res.writableLength > 1024 * 1024` 且缺少注释说明其为 Node 待写缓冲高水位线（而非单帧大小上限）；`L80`（`gap > 500`）与 `L82`（`limit: 500`）为两处独立魔数，存在漂移风险。 |

#### 2.2 Before → After 接口与契约变更

1. **侧边栏轻量事实收敛进 `ThreadSummary` + 索引流事件驱动（W2.1）**
   - `packages/contracts/src/runtime/thread-read.ts:20-32`（遵守 ADR 0009 纯 Zod/TS，全部 `.exactOptional()` 向后兼容）：
     ```ts
     const sidebarMetaSchema = z.object({
       completedAt: timestamp.nullable(),
       failure: errorInfoSchema.nullable(),
       model: z.string().nullable(),
       branch: z.string().nullable(),
       path: z.string().nullable(),
     });

     const summaryFields = {
       activeRun: activeRunSummarySchema.nullable(),
       latestProvider: z.string().nullable(),
       pendingRequestCount: sequence.exactOptional(),
       sidebarMeta: sidebarMetaSchema.exactOptional(),
     };
     ```
   - **持久化侧零 N+1 批量投影**（`apps/server/src/persistence/runtime/thread-read-store.ts:52-98`）：
     - 在 `list()` 的同一次 `withReadTx` 中复用现有 `pageIds` 与 `runs_thread_created` 索引，增加两组窗口函数查询（零 per-thread 循环查询）：
       1. `latestRun`（按 `(created_at DESC, id DESC)` 取 `rank = 1`）：投影 `status`、`finishedAt`、`errorCode`、`errorMessage` → 生成 `completedAt`（仅 `succeeded`/`failed` 取 `finishedAt`，其余 `null`）与 `failure`（仅 `failed` 生成 `{ message, ...(errorCode === null ? {} : { code: errorCode }) }`，其余 `null`；严格对齐 `thread-read-store.ts:29-35` 的 `errorCode === null` 判定，禁止用真值 `errorCode &&` 吞掉空串）；同时在现有 `latest`（`first_context_json` 非空）窗口查询中一并提取 `model: json_extract(first_context_json, '$.selection.model')`；
       2. `matchedCtx`（关联 `threads` 匹配 `json_extract(first_context_json, '$.projectId') IS threads.project_id AND json_extract(first_context_json, '$.worktreeId') IS threads.worktree_id`，按 `(created_at DESC, id DESC)` 取 `rank = 1`）：提取 `branch: json_extract(first_context_json, '$.checkout.branch')` 与 `path: coalesce(json_extract(first_context_json, '$.checkout.root'), json_extract(first_context_json, '$.policy.cwd'))`（SQLite `IS` 正确处理 scratch 线程的 `NULL IS NULL`）。
     - `threadSummary(db, row)`（`L52-61`）同步计算完全同构的 `sidebarMeta`（同样使用 `errorCode === null` 判定），保证单条增量推送与批量首帧语义一致。
   - **内存态 `pendingRequestCount` 合成与变更推送**：
     - `apps/server/src/runtime/run-executor.ts:32-49`：`RunExecutorOptions` 新增可选回调 `readonly onPendingRequestsChanged?: (threadId: ThreadId) => void;`。
     - `apps/server/src/runtime/attempt-events.ts:36-43`（`projectRequest`）、`attempt-control.ts:156-162`（`removeRequest`）与 `attempt-state.ts:115-126`（`settleAttemptLocked`）：在 `active.requests.size` 实际增减（或 `settleAttemptLocked` 清空前 `size > 0`）后触发 `state.options.onPendingRequestsChanged?.(active.threadId)`。
     - `apps/server/src/runtime/runtime-host.ts:60-67, 297`：维护 `Set<(threadId: ThreadId) => void>`，经 `onPendingRequestsChanged` 通知订阅者；在 `RuntimeHost` 对外暴露 `pendingRequestCount: (threadId: ThreadId) => number`（委托 `executor.listPendingRequests(threadId).length`）与 `subscribePendingRequestChanges: (listener: (threadId: ThreadId) => void) => () => void`。
     - `apps/server/src/runtime/thread-read.ts:24-29, 65`：`list(input)` 与 `snapshot(...)` 同步为返回的 `ThreadSummary` 合成 `pendingRequestCount: listPendingRequests(row.id).length`，使 REST 与 SSE 语义完全一致。
     - `apps/server/src/runtime/thread-event-bus.ts:4-35`：新增 `publishSummary(threadId: string): void`（当 `this.index.size > 0` 时读取 `this.source.summary(threadId)` 广播给 `this.index`）。
     - `apps/server/src/transport/http/http-server.ts:25-37, 90-95`：
       - 在 `makeHttpTransport` 顶层作用域（单次注册，随 `Effect.addFinalizer` 释放）订阅 `host.subscribePendingRequestChanges(id => bus.publishSummary(id))`；
       - 定义 `const enrich = (thread: ThreadSummary): ThreadSummary => ({ ...thread, pendingRequestCount: host.pendingRequestCount(thread.id) });`；
       - 索引流（`L91-93`）首帧发送 `reads.list({ limit: Number.MAX_SAFE_INTEGER }).map(enrich)`，增量 `upsert` 发送 `{ type: "thread.upserted", thread: enrich(thread) }`。
   - **桌面端移除 1+N 与 3s 轮询，拆开 SSE 写入与命令回包合并入口**（`apps/desktop/src/features/thread/thread-index.ts:12-24, 43-66, 112-114, 123-155`、`workbench-shell.tsx:351`、`api.ts:25-26`、`story-transport.ts:86-90, 139-143, 202-209, 242-255, 274-291`）：
     - 删除 `factsKey`、`useQueries(sidebarSnapshot)`、`refetchInterval: 3000` 及 `useQueryClient` 依赖；`contexts` 直接从索引行 `row.pendingRequestCount` 与 `row.sidebarMeta` 纯同步计算；
     - **彻底移除侧边栏 `recordSnapshot` 及其在 `workbench-shell.tsx:351` 的接线**：切断慢详情响应（`GET /api/threads/{threadId}`）反向覆盖侧边栏状态的路径；
     - **将 `thread-index.ts:43-66` 明确拆分为职责正交的写入入口，逐一收口全部调用方（含 `workbench-shell.tsx:351-353` 的绑定/分叉与草稿晋升）**：
       1. `applyIndexEvent`：专供索引 SSE 首帧 `threads.snapshot` 与增量 `thread.upserted` 调用，**独占** `sidebarMeta`、`pendingRequestCount` 与 `activeRun` 的权威更新权；
       2. `mergeCommandThread`：专供命令回包调用，按命令类型仅合并自身拥有的持久化字段，绝不覆盖既有行中由 SSE 维护的 `activeRun`、`sidebarMeta`、`pendingRequestCount`：
          - `rename` / 生命周期命令（`settle`/`unsettle`/`archive`/`restore`，`workspace-store.ts:36` `changeThread`）仅合并 `title`、`settledAt`、`archivedAt`、`updatedAt`；
          - `setBinding`（`workbench-shell.tsx:351`）仅合并 `projectId`、`worktreeId`、`updatedAt`；
       3. `seedThreadIfAbsent`：专供创建/分叉/晋升类回包（`fork` `workbench-shell.tsx:352-353` 与 `recordPromotion` `thread-index.ts:80-83`）调用；**仅在索引中尚无该 `thread.id` 行时补种新行**，若索引流已抢先到达并建行则跳过覆盖，杜绝迟到晋升/分叉回包倒灌旧状态覆盖较新的 SSE 实时字段；
     - **明确升级顺序**：`.exactOptional()` 保证旧报文与历史 `thread_events` 均可安全反序列化解析，但新版桌面端（已撤除 `sidebarSnapshot`）须配合新版 Host 一起升级（先升服务端、再升桌面端），才能实现无轮询下的侧边栏事实保真；
     - 移除 `api.ts:25-26` 中唯一消费者已清空的 `threads.sidebarSnapshot`；
     - 同步更新 `apps/desktop/src/stories/workbench/story-transport.ts`：覆盖 `L86` 初始 `rows`、`L139-143` `live.terminal` 失败注入、`L202` `/respond`（审批/提问响应）、`L242` `/resume`（失败恢复）与 `L274` `/send` & `/launch`（运行与失败）全部场景，补齐 `pendingRequestCount` / `sidebarMeta`，所有状态变化统一走**「先同步原地更新 `rows`、再向索引流推送 `thread.upserted`」**，保证同一 fixture 内 SSE 重连首帧 `threads.snapshot` 与增量 `thread.upserted` 完全一致。

2. **三层探测超时同源预算、`GET`/`refresh` 职责分离、响应截止与慢清理解耦及 503 严格白名单（W2.2）**
   - `packages/provider-core/src/probe/layered-probe.ts:17`：导出默认预算常量 `export const DEFAULT_PROBE_BUDGET_MS = 20_000;` 与纯环境变量解析函数 `export function resolveProbeBudgetMs(raw: string | undefined): number`（严格复用 `apps/server/src/providers/codex/_internal/status-probe.ts:242, 262` 解析规则：`const n = Number(raw); return Number.isFinite(n) && n > 0 ? n : DEFAULT_PROBE_BUDGET_MS;`）；`runLayeredProbe` 默认参数与 `status-probe.ts:242` 均同源调用。
   - `apps/server/src/providers/provider-registry.ts:12, 60-61, 93, 100-110, 126-159`：
     - 基于同一解析规则统一推导三层预算（无论 `WORKLOOM_PROBE_TIMEOUT_MS` 调大还是调小，均严格保持 `probe < instance < route`）：
       ```ts
       export const instanceProbeTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) =>
         resolveProbeBudgetMs(raw) + 5_000; // 默认 25s，严格高于单次分层探测默认 20s
       export const providersRouteTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) =>
         instanceProbeTimeoutMs(raw) + 5_000; // 默认 30s，外层路由兜底严格大于单实例预算
       ```
     - **严格区分 `GET`、`refresh` 与路由兜底三层语义，并限定无锁范围与解耦慢清理**：
       1. **`GET /api/providers`（`listSnapshots`）**：单实例快照读取直接无锁读取各实例内存缓存 `instance.snapshot.getSnapshot`（`SubscriptionRef.get(snapshotRef)`），**绝不阻塞重入慢探测**；明确**“无锁”仅适用于单实例快照读取**，不改变 `provider-registry.ts:126-152` 的配置视图 `Semaphore` 锁（配置重建与视图切换仍受原 `Semaphore` 保护）；
       2. **`POST /api/providers/refresh`（`refreshAll`）——把响应截止与后台探测中断/慢清理/缓存写回解耦**：
          - 针对 **Effect 4.1.5 中 `Effect.timeoutOrElse` 需等待可中断资源清理完成后才返回** 的实测行为，不在响应主路径直接对 `instance.snapshot.refresh` 裸套 `Effect.timeoutOrElse`，也不在请求 Scope 关闭时等待探测清理；
          - 改为由实例或 Registry 持有的长生命周期 `owner` Scope（`provider-registry.ts:121`）经 `Effect.forkIn(owner)` 启动受控后台探测 Fiber 执行 `instance.snapshot.refresh`（由 `managed-snapshot.ts:95-108` 的 `lock.withPermit` 串行化探测与缓存写回），探测完成时写入 `Deferred`；响应侧对 `Deferred.await` 与 `Effect.sleep(instanceProbeTimeoutMs())` 做 `Effect.raceFirst`（保留请求侧 `AbortSignal` 取消语义），并在响应超时或请求取消时使用 **Effect 4.1.5 实际存在的非等待式取消入口**（例如 `Effect.forkIn(owner)(Fiber.interrupt(probeFiber))` 或 `Effect.forkDetach(Fiber.interrupt(probeFiber))`——注意 Effect 4.1.5 **不存在 `Fiber.interruptFork`**）异步触发清理，而不等待慢清理结束才返回响应；
          - 一旦超过 `instanceProbeTimeoutMs()`，响应侧**立即**经单实例无锁 `instance.snapshot.getSnapshot` 读取上次快照 `prev`（不被 `managed-snapshot` `lock` 或慢清理拖死），合成符合 `server-provider.ts:104` 契约的结构化响应 `{ ...prev, status: "error", checkedAt: new Date().toISOString(), message: "Provider status probe timed out.", probeDiagnostic: { stage: "probe", exitCode: null, stderrExcerpt: null, cause: "deadline exceeded" } }`；
          - **超时合成结果仅作为本次 `refresh` 响应返回，不写回覆盖共享 `snapshotRef`**（避免破坏既有模型目录与鉴权缓存，确保随后或并发的 `GET` 仍可立即读到未污染快照）；同时在 `packages/provider-core/src/snapshot/managed-snapshot.ts:99-105` 将 `generation` 递增移至 `probe` 完成并写入 `snapshotRef` 之后，防止被超时中断的刷新使并发刷新等待者误跳过重探；
       3. **保留 `AbortSignal`、配置切换退场路径与原 `PROBE_TIMEOUT` 去向**：`provider-registry.ts:12` 原静态 `PROBE_TIMEOUT = "30 seconds"` 在 `resolveModel`（`L93` 等待首次 `selectionFor`）与 `readHistory`（`L104` 等待首次 `selectionFor`）的两处调用，统一改用动态推导的 `instanceProbeTimeoutMs()`；同时完整保留 `readHistory`（`L100, L110, L158-159`）的 `AbortSignal` 取消语义以及 `openSession` 的 `"15 seconds"` 独立超时；此外，针对 `provider-registry.ts:144-152` 在配置切换时关闭旧 `retired` Scope 可能触发慢清理阻塞 `current` 的路径，外层路由（`routers.ts:43-44`）同样采用 `Deferred`/`race` 限时等待 `providersRouteTimeoutMs()` 并在超时时直接返回 HTTP 503，确保单实例探测与配置切换两条路径均能按时返回。
   - `apps/server/src/transport/http/routers.ts:42-45` 与 `error-mapper.ts:5-14`：
     - `providers.list` 与 `providers.refresh` 均以 `providersRouteTimeoutMs()` 作为路由级兜底超时（替代原硬编码 `"15 seconds"`），超时返回 `new ORPCError("SERVICE_UNAVAILABLE", { data: { error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } } })`；
     - `error-mapper.ts:5-14` 的 503 放行采用**严格三条件白名单**：仅当同时满足 `error.status === 503 && error.code === "SERVICE_UNAVAILABLE" && parsed.success && parsed.data.error.code === "Provider:Unavailable"` 时，返回**固定公开文案** `{ error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } }`（与 `Runtime:ExecutionFailed` 固定文案策略一致，不透传任意动态错误消息）；其余全部 5xx（含其他 503 或携带 `Provider:Unavailable` 的 500）继续统一掩码为 `{ error: { code: "Server:InternalError", message: "请求失败" } }`，确保极端路由超时返回 HTTP 503 + `Provider:Unavailable` 而非 HTTP 500。

3. **SSE 重放上限常量同源化与缓冲注释（W2.3）**
   - `apps/server/src/transport/http/http-server.ts:23-25, 66-87`：
     ```ts
     /** 单次 SSE 断线重放允许补帧的最大事件数（同时约束 gap 判定与 changes 查询上限）。 */
     const MAX_REPLAY_EVENTS = 500;
     /** 单个 SSE 响应的 Node 待写缓冲高水位（1 MiB，对应 res.writableLength 背压保护，并非单帧大小上限）。 */
     const SSE_MAX_BUFFERED_BYTES = 1024 * 1024;
     ```
     - `L68` 替换为 `res.writableLength > SSE_MAX_BUFFERED_BYTES`；
     - `L80`（`gap > MAX_REPLAY_EVENTS`）与 `L82`（`limit: MAX_REPLAY_EVENTS`）同源引用 `MAX_REPLAY_EVENTS`。

#### 2.3 受影响文件清单

| 文件 | 改动职责 |
| --- | --- |
| `packages/contracts/src/runtime/thread-read.ts` | `threadSummarySchema` 新增向后兼容可选字段 `pendingRequestCount` 与 `sidebarMeta` |
| `packages/provider-core/src/probe/layered-probe.ts` | 导出 `DEFAULT_PROBE_BUDGET_MS = 20_000` 与 `resolveProbeBudgetMs` 作为三层超时预算单一事实源 |
| `packages/provider-core/src/snapshot/managed-snapshot.ts` | 将 `generation` 递增移至 `probe` 完成并写回 `snapshotRef` 之后，确保并发刷新读回一致 |
| `apps/server/src/persistence/runtime/thread-read-store.ts` | `list()` 窗口函数零 N+1 投影 `sidebarMeta`；`threadSummary()` 同步计算 `sidebarMeta`（与 `L29-35` 等价的 `errorCode === null` 判定） |
| `apps/server/src/runtime/run-executor.ts`、`attempt-events.ts`、`attempt-control.ts`、`attempt-state.ts` | 新增可选 `onPendingRequestsChanged` 回调，在 `active.requests` 增删或清零时触发 |
| `apps/server/src/runtime/thread-read.ts`、`runtime-host.ts` | 合成 `pendingRequestCount`；暴露 `pendingRequestCount` 与 `subscribePendingRequestChanges` |
| `apps/server/src/runtime/thread-event-bus.ts` | 新增 `publishSummary(threadId)` 支持非 DB 态变化触发索引流 `thread.upserted` |
| `apps/server/src/providers/codex/_internal/status-probe.ts` | 复用 `resolveProbeBudgetMs` 解析 `WORKLOOM_PROBE_TIMEOUT_MS` |
| `apps/server/src/providers/provider-registry.ts` | 导出 `instanceProbeTimeoutMs` / `providersRouteTimeoutMs`；`listSnapshots` 保持单实例快照无锁读缓存（保留 `L126-152` 配置视图 `Semaphore` 锁）；`refreshAll` 经 `owner` Scope 的 `Effect.forkIn(owner)` + `Deferred`/`Effect.raceFirst` + `Effect.forkDetach(Fiber.interrupt(...))` 将响应截止与慢清理解耦，超时立即无锁读 `prev` 返回非落库 `status: "error"` 快照；`resolveModel`/`readHistory` 原 `PROBE_TIMEOUT` 切至 `instanceProbeTimeoutMs()` 并保留 `AbortSignal` |
| `apps/server/src/transport/http/http-server.ts` | 索引流合成 `pendingRequestCount` 并订阅变更推送；提取 `MAX_REPLAY_EVENTS` 与 `SSE_MAX_BUFFERED_BYTES` 常量及注释 |
| `apps/server/src/transport/http/routers.ts`、`error-mapper.ts` | `providers.list`/`refresh` 经非等待式超时兜底 `providersRouteTimeoutMs()`（覆盖配置切换关闭旧 Scope 的 `L144-152` 路径）并转 HTTP 503 `Provider:Unavailable`；`errorEnvelope` 仅对 `status === 503 && code === "SERVICE_UNAVAILABLE" && envelope.code === "Provider:Unavailable"` 返回固定公开文案 |
| `apps/desktop/src/features/thread/thread-index.ts`、`api.ts`、`apps/desktop/src/components/workbench/workbench-shell.tsx` | 移除 `useQueries(sidebarSnapshot)`、3s 轮询与 `recordSnapshot` 接线；将 `thread-index.ts:43-66` 拆为 `applyIndexEvent`（SSE 独占 `sidebarMeta`/`pendingRequestCount`/`activeRun`）、`mergeCommandThread`（`rename`/生命周期合并标题与状态，`setBinding` `workbench-shell.tsx:351` 合并 `projectId`/`worktreeId`/`updatedAt`）与 `seedThreadIfAbsent`（`fork` `workbench-shell.tsx:352-353` 与 `recordPromotion` 仅缺行补种）；移除无消费者的 `threads.sidebarSnapshot` |
| `apps/desktop/src/stories/workbench/story-transport.ts` | 覆盖 `L86`/`L139-143`（`live.terminal`）/`L202`/`L242`/`L274` 全场景，所有状态变化统一先原地更新 `rows` 再推 `thread.upserted`，保持重连首帧与增量一致 |

#### 2.4 最小零破坏实现路径

1. **契约与预算常量先行**：在 `packages/contracts` 扩展 `ThreadSummary` 可选字段（`pendingRequestCount?`、`sidebarMeta?`），在 `packages/provider-core` 导出 `DEFAULT_PROBE_BUDGET_MS` 与 `resolveProbeBudgetMs` 并调整 `managed-snapshot.ts` 的 `generation` 递增时机。
2. **服务端持久化 + 索引流闭环（W2.1 后端，须先于桌面端升级）**：先上线 `thread-read-store.ts` 的 `sidebarMeta` 批量/单条投影，再接通 `onPendingRequestsChanged → RuntimeHost → ThreadEventBus.publishSummary → http-server.ts` 的 `pendingRequestCount` 合成与推送（此时旧前端仍可兼容运行）。
3. **超时对齐与 SSE 常量收口（W2.2 + W2.3）**：改造 `status-probe.ts` / `provider-registry.ts` 三层同源预算与单实例超时收敛、`routers.ts` + `error-mapper.ts` 路由级 503 严格白名单，以及 `http-server.ts` 两个 SSE 常量。
4. **桌面端撤轮询、切 `recordSnapshot` 与 Story 对齐（W2.1 前端）**：改造 `thread-index.ts`、`workbench-shell.tsx`、`api.ts` 与 `story-transport.ts`（新版桌面须配合新版 Host 才能实现无轮询下的侧边栏事实保真），最后执行全量检查与 ADR 0012 4A 验收。

#### 2.5 风险与回退边界

- **旧数据库 `thread_events` 反序列化兼容与升级顺序**：历史上落库的 `threadUpdated` 事件载荷不含 `sidebarMeta` 与 `pendingRequestCount`；二者严格使用 `.exactOptional()`，确保 `threadChangeSchema.parse`（`thread-read-store.ts:123`）100% 兼容既有本地库与旧报文；但新版桌面端已撤除 `sidebarSnapshot`，发布/运行升级必须遵循「先升 Host、再升桌面端」，新版桌面配新版 Host 方可保证无轮询下的侧边栏事实保真。
- **自定义环境变量 `WORKLOOM_PROBE_TIMEOUT_MS` 三层预算一致性**：内层探测（`status-probe.ts:242`）、单实例刷新（`+ 5_000`）与 HTTP 路由兜底（再 `+ 5_000`）统一经 `resolveProbeBudgetMs` 推导，无论用户将环境变量调大或调小均严格保持 `probe < instance < route`；同时超时合成快照不写回共享 `snapshotRef`，避免破坏既有缓存。
- **索引流订阅去重与释放**：`host.subscribePendingRequestChanges` 必须在 `makeHttpTransport` 作用域内**全局单次注册**并在关闭时反注册，禁止在每个 SSE 连接回调内重复注册导致事件倍增或泄漏；同时仅在 `active.requests.size` 实际变化时触发，避免无关事件刷屏。
- **桌面端 Story 与 4A 同步风险**：由于撤除了 `sidebarSnapshot` 与 `recordSnapshot`，若 `story-transport.ts` 未在 `L86`/`L139-143`（`live.terminal`）/`L202`/`L242`/`L274` 同步先原地更新 `rows` 再推 `thread.upserted`，`approval` / `required-input` / `responded` / `answer-submitted` / `failed-retry` / `streaming-timeline` 场景的侧边栏状态灯或重连首帧将出现漂移；且默认 `pnpm ui:verify` 仅覆盖 4 个固定 Story，必须同步更新 `story-transport.ts` 并显式追加 `pnpm ui:inspect --stories ... --snap --tree` 观测。
- **回退边界**：服务端 `ThreadSummary` 新增字段为纯向后兼容扩展，不涉及 SQLite Schema 迁移；若前端需单独回退，可恢复 `thread-index.ts`、`workbench-shell.tsx` 与 `api.ts` 而不必回滚服务端。

#### 2.6 可复现验收线

- **静态与单元测试门禁**：
  - `rg -n "sidebarSnapshot|refetchInterval" apps/desktop/src/features/thread/thread-index.ts apps/desktop/src/features/thread/api.ts` 返回 0 匹配（仅限定 `thread-index.ts` 与 `api.ts`，不扫描 `use-workspace-branches.ts:17` 的合法 3s 轮询）。
  - `rg -n "recordSnapshot" apps/desktop/src/features/thread/thread-index.ts apps/desktop/src/components/workbench/workbench-shell.tsx` 返回 0 匹配。
  - `rg -n 'Effect\.timeout\("15 seconds"\)' apps/server/src/transport/http/routers.ts` 返回 0 匹配。
  - `pnpm run check && pnpm test` 全绿（不增改删测试文件）。
- **ADR 0012 4A 前端验收（必须执行）**：
  - `pnpm storybook:build && pnpm ui:verify` 全绿；并按 `scripts/ui-inspect.mts:31-38` 补齐 `--snap --tree` 参数显式执行（含实际触发 `live.terminal` 的 `features-conversation--edit-while-queued`，见 `apps/desktop/src/components/workbench/conversation.stories.tsx:109-116`）：
    `pnpm ui:inspect --stories features-conversation--approval,features-conversation--required-input,features-conversation--responded,features-conversation--answer-submitted,features-conversation--failed-retry,features-conversation--streaming-timeline,features-conversation--edit-while-queued --snap --tree`
    （默认 `ui:verify` 仅跑 4 个固定 Story；通过上述 `--snap --tree` 产物与实页交互逐一核验：① 审批、提问、已响应、提交回答、失败重试、`streaming-timeline` 与 `edit-while-queued`（`live.terminal`）场景下的侧边栏状态灯；② 鼠标 hover 线程条目触发悬停卡片，确认模型、分支与路径信息完整；③ **在同一 fixture 内触发索引 SSE 重连**——由于 Story 使用内存 `FixtureSource` 替代原生 `EventSource`（DevTools Offline 不会影响它、直接调 `close()` 也不会触发 `onerror`），须在 fixture 中显式触发当前索引流 `FixtureSource` 的 `onerror` 回调并保留同一份原地更新后的 `rows`，待 `thread-index.ts:52-60` 1s 重连后对比新首帧 `threads.snapshot` 与断线前增量 `thread.upserted` 完全一致）。
  - 真实 Host 实页验收与状态读回（打开浏览器 DevTools Network 面板，含多条历史线程与至少 1 条活跃线程）：
    1. 页面首屏加载后，仅建立 1 条 `GET /api/threads/stream` SSE 连接，**0 次** `GET /api/threads/{threadId}?includeHistory=false&includeInputs=false` 线程摘要扇出请求；
    2. 活跃线程运行超过 10 秒期间，**0 次** 线程摘要 3 秒定时轮询请求（仅限定线程摘要请求，保留 `use-workspace-branches.ts:17` 的合法 Git 分支/槽位查询）；
    3. 活跃线程触发审批/提问请求与用户响应后，侧边栏 `attention` 指示灯随 `thread.upserted` 实时亮起与熄灭，且与真实 Host 状态读回一致；
    4. **后台等待审批或活跃运行时改名/生命周期操作**：对处于等待审批或活跃运行态的后台线程执行 `rename`（或 `settle`/`archive` 等生命周期命令）后，`mergeCommandThread` 仅更新命令自有字段，侧边栏 `attention` 指示灯、较新 `activeRun` 与 `sidebarMeta` 均保持完整，不被命令回包覆盖；
    5. **详情请求尚未返回时 Run 结束**：在 `GET /api/threads/{threadId}` 详情请求挂起未返回期间活跃 Run 结束，验证侧边栏先随索引流 `applyIndexEvent`（`thread.upserted`）切换为完成/失败态，且随后返回的旧详情响应不反向覆盖侧边栏状态；
    6. **W2.2 三层超时、慢清理退耦与 503 严格白名单分别验收**：
       - **单实例超时与慢清理场景**：触发单个实例 `POST /api/providers/refresh` 超过 `instanceProbeTimeoutMs()`，且被中断探测的资源清理（finalizer）故意耗时超过响应截止时间，验证响应侧**在 `instanceProbeTimeoutMs()` 截止时刻立即**经单实例无锁 `getSnapshot` 读取上次快照并合成 `status: "error"` 结构化响应返回，不被慢清理拖死，且同组其他实例不受连坐；同时验证请求侧 `AbortSignal` 取消仍可正常生效；
       - **并发刷新后读回**：并发触发多次 `POST /api/providers/refresh` 与 `GET /api/providers`，验证 `GET` 单实例快照读取直接无锁读缓存不被慢探测阻塞（配置视图切换仍受 `provider-registry.ts:126-152` `Semaphore` 锁保护）、单实例超时不污染共享 `snapshotRef`、且并发刷新完成后读回状态一致；
       - **整个路由超时（503 白名单）**：**缩小 `WORKLOOM_PROBE_TIMEOUT_MS` 只会提前触发内层探测截止与单实例收敛，不能证明外层路由 503**；须在路由层/注册表依赖上通过受控挂起触发 `providersRouteTimeoutMs()` 兜底，核验返回 HTTP 503 且信封严格为 `{ error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } }`，其余未知 5xx 仍严格掩码为 `Server:InternalError`、**不出现未捕获 HTTP 500**。

#### 2.7 Wave 2 Non-Goals

- 不合并线程索引流（`/api/threads/stream`）与线程详情流（`/api/threads/:threadId/stream`）两条 SSE 状态机（见 Global Non-Goals）。
- 不修改 `projects.listWorktreeSlots` 与 `projects.gitOverview` 的按项目去重查询（数量级为项目数而非线程数）。
- 不引入 SQLite 新列或数据库迁移（`sidebarMeta` 直接基于现有 `runs` 表与 `runs_thread_created` 索引实时投影）。

---

### Wave 3 · 契约断点、失败早报与门禁补漏（ROI #3）

**目标**：用受约束联合类型取代会话与执行器裸字符串错误码并透出服务端根因与安全分类参数；修复 `workspace-git.ts` `git show-ref` 静默吞错导致故障误判为分支不存在；拆除桌面端 `stores -> features` 逆向依赖并收紧 C11 静态门禁；将草稿晋升与回显结清收拢至单一写入入口并修复迟到重放覆盖已水合视图的隐患。

#### 3.1 源码实测锚点与问题清单

| 子项 | 核实后的精确 `file:line` | 现状缺陷与偏差说明 |
| --- | --- | --- |
| **W3.1** | `packages/provider-core/src/host/errors.ts:41-60`<br>`packages/provider-core/src/session/turn-registry.ts:32, 83-87`<br>`packages/provider-core/src/__tests__/turn-registry.model.test.ts:13, 287`<br>`apps/server/src/providers/codex/_internal/session-error.ts:4-42`<br>`apps/server/src/providers/codex/_internal/runtime-requests.ts:151-164, 260-272`<br>`apps/server/src/providers/codex/codex-adapter.ts:93, 245, 287`<br>`apps/server/src/runtime/session-manager.ts:83, 91, 131, 140`<br>`apps/server/src/runtime/session-entry.ts:112, 122, 191-193, 199, 210, 222, 244, 257`<br>`apps/server/src/runtime/attempt-state.ts:26-32, 70-86`<br>`apps/server/src/runtime/attempt-control.ts:164-166`<br>`apps/server/src/shared/runtime-errors.ts:50-62`<br>`apps/server/src/transport/http/error-mapper.ts:5-25`<br>`apps/server/src/runtime/__tests__/run-executor.test.ts:412, 593`<br>`packages/contracts/src/shared/error.ts:41-48`<br>`apps/desktop/src/features/thread/thread-failure.ts:25, 65, 71, 89, 99` | ① `ProviderSessionError.code` 与 `RunExecutorError.code` 均为无约束 `string`；`session-manager.ts`（4 处：`L83/91/131/140`，注意第 4 处 `code:` 在 `L140` 而非 `L139`）与 `session-entry.ts`（6 处固有常量 + `L210` `plan.reason.code`）均直接硬写裸串；② `attempt-state.ts:82` 用 `error.code.includes(":")` 判断并动态拼接 `${fallbackCode}:${error.code}`，既允许任意含冒号字符串绕过 `fallbackCode`，又迫使 `attempt-control.ts:165-166` 靠字符串拼接匹配 `gone`；③ `error-mapper.ts:18-20` 将 `RunExecutorError` 折叠成 `{ code: "Runtime:ExecutionFailed", message: "运行失败" }` 时未附 `cause`、未记录服务端结构化日志、也未在安全边界内透出固定分类码；④ **既有测试约束**：`run-executor.test.ts:593` 构造 `code: "PROCESS_CRASH"`、`turn-registry.model.test.ts:13` 调用 `makeTurnRegistry("conflict")`，类型收紧必须在零修改测试文件前提下保持编译通过。 |
| **W3.2** | `apps/server/src/runtime/workspace-git.ts:13-19, 43-56` | `createIsolation` 中 `L45`（校验 `refs/heads/${base}`）与 `L55`（校验 `refs/remotes/origin/${base}`）均用 `.catch(() => ...)` 吞掉 `git()` 抛出的全部异常（含权限不足 `EACCES`、可执行文件缺失 `ENOENT`、`timeout: 5000` 超时 `killed/SIGTERM`、仓库损坏/非 Git 目录退出码 `128`、以及目标 ref 读取失败），分别误报为 `404 Git:BranchNotFound` 或静默回退本地分支。**关键实测与 Git 源码核验**：`git show-ref --verify -- <ref>` 不带 `--quiet` 时缺失 ref 返回 `128`，带 `--quiet` 时（Git 2.53.0 `builtin/show-ref.c`）对 ref 读取失败也走 `1` 分支；而 `git show-ref --exists -- <ref>`（Git ≥ 2.43，本机实测 Git 2.53.0）严格区分 `0`（存在）、**`2`（仅 ref 不存在）**与 **`1`/其他非零码（查找/读取/仓库错误）**，可精确实现失败早报。 |
| **W3.3** | `apps/desktop/src/stores/right-panel-store.ts:3, 6, 46`<br>`apps/desktop/src/stores/ui-store.ts:1-5`<br>`apps/desktop/src/features/inspector/types.ts:1-49`<br>`apps/desktop/src/lib/workspace-links.ts:53-62`<br>`scripts/conventions/packages-and-arch.mts:84-96`<br>`scripts/lib/ast.mts:3-14` | **三项实测偏差**：① `inferInspectorFileFormat` 与 `InspectorFileFormat` 已位于底层 `apps/desktop/src/lib/workspace-links.ts:53-62`，`features/inspector/types.ts:3` 仅为转出；② `packages-and-arch.mts:84-96` 经 `importSpecifier(node)` 对值导入与 `import type` 一视同仁，因此 `right-panel-store.ts:3,6` 导入的 `InspectorTab`/`InspectorFileViewMode`/`InspectorDiffTab` 也会触发 C11，须一并解耦；③ 全量检索 `apps/desktop/src/stores/` 确认仅 `right-panel-store.ts` 导入 `features/`，但 `ui-store.ts:5` 导入 `components/workbench/settings-types`，故 C11 应仅补齐 `stores -> features`，不可误伤 `ui-store.ts`。 |
| **W3.4** | `apps/desktop/src/features/thread/draft-store.ts:1, 166-248`<br>`apps/desktop/src/features/thread/use-thread-stream.ts:6, 12-48, 61-68`<br>`apps/desktop/src/features/thread/thread-index.ts:80-104`<br>`apps/desktop/src/features/thread/use-conversation-controller.ts:7, 14, 264, 276-305`<br>`apps/desktop/src/features/thread/thread-store.ts:13-28`<br>`apps/desktop/src/components/workbench/workbench-shell.tsx:145-148, 352` | ① `draft-store.ts:1, 218` 在 `finalizePromotion` 中直接调用 `putView({ seeded: true, snapshot: { ... throughSeq: 0, runs: [] } })` 越界写 `threadViews`，且无存在性守卫——当 `reconcilePromotedDrafts`（`thread-index.ts:98, 101`）迟到重放或目标线程已先水合时，会用空 `throughSeq: 0` 视图覆盖已有视图；② `settleDraft`（`use-thread-stream.ts:12-48`）将 `ThreadInput` 状态机迁移逻辑散落在 SSE Hook 文件中，既导致 `use-thread-stream.ts:62-65` 在 `setState` 外读取 `getState()` 再整体替换，又迫使 `use-conversation-controller.ts:7, 284-291` 反向导入 `use-thread-stream.ts` 并手工拼装 `pendingMessage`/`acceptedRun`。 |

#### 3.2 Before → After 接口与契约变更

1. **受约束会话/执行器错误码联合类型与 `error-mapper.ts` 根因透出（W3.1）**
   - `packages/provider-core/src/host/errors.ts:41-60`（经 `packages/provider-core/src/index.ts` 既有 `export *` 自动透出）：
     ```ts
     export const SESSION_ERROR_CODES = {
       SessionManagerClosed: "SESSION_MANAGER_CLOSED",
       SessionBusy: "SESSION_BUSY",
       SessionNotFound: "SESSION_NOT_FOUND",
       SessionOwnerMismatch: "SESSION_OWNER_MISMATCH",
       SessionSubscriptionUnavailable: "SESSION_SUBSCRIPTION_UNAVAILABLE",
       SessionEventMismatch: "SESSION_EVENT_MISMATCH",
       SelectionChangeNotSupported: "SELECTION_CHANGE_NOT_SUPPORTED",
       ModelChangeUnsupported: "MODEL_CHANGE_UNSUPPORTED",
       InstanceMismatch: "INSTANCE_MISMATCH",
       ThreadMismatch: "THREAD_MISMATCH",
     } as const;
     export type SessionErrorCode = typeof SESSION_ERROR_CODES[keyof typeof SESSION_ERROR_CODES];
     export type DriverSessionErrorCode = `${string}.${string}`;
     export type KnownProviderSessionErrorCode = SessionErrorCode | DriverSessionErrorCode;
     /** 保留 `(string & {})` 兼容存量外部与测试夹具（如 run-executor.test.ts:593 "PROCESS_CRASH"、turn-registry.model.test.ts:13 "conflict"）。 */
     export type ProviderSessionErrorCode = KnownProviderSessionErrorCode | (string & {});
     ```
     - **将生产窄类型入口与存量兼容入口物理拆名（杜绝同名宽重载绕过校验）**：
       - `ProviderSessionError` 构造函数保留 `ProviderSessionErrorCode` 以零破坏存量外部与测试夹具（如 `run-executor.test.ts:593` `"PROCESS_CRASH"`），而生产代码统一经**独立窄类型工厂入口**构造，不与 `string` 重载同名：
       - `packages/provider-core/src/session/turn-registry.ts:32`：新增独立窄类型生产入口 `export function makeDriverTurnRegistry(conflictCode: DriverSessionErrorCode): TurnRegistry`（所有驱动生产代码如 `codex-adapter.ts:93` 必须调用 `makeDriverTurnRegistry`，拼错非 `driver.xxx` 立即编译失败）；原 `makeTurnRegistry(conflictCode: string)` 仅保留为存量兼容入口供既有测试 `turn-registry.model.test.ts:13, 287` 零修改通过。
   - **生产代码全部严格约束至具名子类型与显式透传分支**：
     - `apps/server/src/runtime/session-manager.ts:83, 91, 131, 140` 与 `session-entry.ts:112, 122, 191-257`：所有固有会话错误统一走 `fail(code: SessionErrorCode, message: string)` + `SESSION_ERROR_CODES.*`；唯独 `session-entry.ts:208-212` 的模型迁移失败（`plan.reason.code` 来自 `packages/provider-core/src/session/session-types.ts:21-25` 的 `ErrorInfo`，类型为 `string`）走显式透传分支 `new ProviderSessionError({ code: plan.reason.code ?? SESSION_ERROR_CODES.ModelChangeUnsupported, message: ... })`，避免向 `fail(SessionErrorCode, ...)` 传 `string` 触发 `TS2345`。
     - `apps/server/src/providers/codex/_internal/session-error.ts`、`runtime-requests.ts`、`codex-adapter.ts`：定义 ``export type CodexSessionErrorCode = `codex.${string}` ``（`DriverSessionErrorCode` 子类型）及受约束构造辅助函数 `codexSessionError(code: CodexSessionErrorCode, ...)`，约束所有 Codex 生产构造点与 `toProviderSessionError` 的 `fallbackCode: CodexSessionErrorCode = "codex.session_error"`。
   - `apps/server/src/shared/runtime-errors.ts:50-62`（将 `attempt-state.ts:26-32` 的私有联合类型提升为唯一事实源）：
     ```ts
     export const RUN_EXECUTOR_ERROR_CODES = {
       ProviderNotFound: "Runtime:ProviderNotFound",
       SessionBusy: "Runtime:SessionBusy",
       AttemptNotActive: "Runtime:AttemptNotActive",
       ControlRejected: "Runtime:ControlRejected",
       DispatchFailed: "Runtime:DispatchFailed",
       OutcomeUnknown: "Runtime:OutcomeUnknown",
     } as const;
     export type RunExecutorErrorBaseCode =
       typeof RUN_EXECUTOR_ERROR_CODES[keyof typeof RUN_EXECUTOR_ERROR_CODES];
     export type RunExecutorErrorCode =
       | RunExecutorErrorBaseCode
       | `${RunExecutorErrorBaseCode}:${string}`;

     export function isRunExecutorBaseCode(code: string): code is RunExecutorErrorBaseCode;
     export function isRunExecutorErrorCode(code: string): code is RunExecutorErrorCode;

     export class RunExecutorError extends Error {
       readonly code: RunExecutorErrorCode;
       readonly baseCode: RunExecutorErrorBaseCode;
       readonly detailCode?: ProviderSessionErrorCode;
       constructor(input: {
         readonly code: RunExecutorErrorCode;
         readonly baseCode?: RunExecutorErrorBaseCode;
         readonly detailCode?: ProviderSessionErrorCode;
         readonly message: string;
         readonly cause?: unknown;
       });
     }
     ```
     - **统一构造规范化与持久化语义**：在 `RunExecutorError` 构造函数内部由单一规范化入口派生 `baseCode` 与 `detailCode`——① 若入参 `code` 已形如 `${base}:${detail}`（例如预带 `Runtime:ControlRejected:` 前缀的旧码），自动拆分出合法 `baseCode` 与 `detailCode`；② 持久化写入数据库的 `errorCode`（即 `error.code`）**保持原字符串格式不变**，确保既有 SQLite 数据与 `run-executor.test.ts:430` 断言 100% 兼容；③ `apps/server/src/runtime/attempt-state.ts:70-86` 的 `mapSessionError(error: ProviderSessionError, fallbackCode: RunExecutorErrorBaseCode): RunExecutorError` 用 `SESSION_ERROR_CODES.SessionBusy` 替代裸串，用 `isRunExecutorErrorCode(error.code)` 替代 `error.code.includes(":")` 防止外部含冒号串绕过 `fallbackCode`；④ `apps/server/src/runtime/attempt-control.ts:163-169` 改按 `result.failure instanceof RunExecutorError && result.failure.baseCode === RUN_EXECUTOR_ERROR_CODES.ControlRejected` 与受控 `detailCode` 集合（`SESSION_ERROR_CODES.SessionNotFound`、`SESSION_ERROR_CODES.SessionOwnerMismatch`、`"codex.request_not_found"`）判定 `gone`，无论原错误是否预带 `Runtime:ControlRejected:` 前缀均严格保持 `gone` 语义。
   - `apps/server/src/transport/http/error-mapper.ts:5-25`（严格兼容 Wave 2 的 503 白名单与 5xx 安全掩码边界）：
     - `mapHttpError` 遇到 `error instanceof RunExecutorError` 时：
       1. 输出服务端结构化根因日志：`console.error("[http:run-executor-error]", { baseCode: error.baseCode, code: error.code, detailCode: error.detailCode, message: error.message, cause: error.cause });`；
       2. 返回 `new ORPCError("INTERNAL_SERVER_ERROR", { cause: error, data: { error: { code: "Runtime:ExecutionFailed", message: "运行失败", params: { reasonCode: error.baseCode } } } })`（保留 `cause: error` 供上层排障，并仅通过 `errorInfoSchema` 既有可选字段 `params.reasonCode` 透出 6 个固定 `RunExecutorErrorBaseCode` 之一）。
     - `errorEnvelope` 在 `error.status >= 500` 分支维持三重互斥严格策略：
       1. **Wave 2 503 白名单**（严格限定 `503`）：仅 `error.status === 503 && error.code === "SERVICE_UNAVAILABLE" && parsed.success && parsed.data.error.code === "Provider:Unavailable"` 返回固定 `{ error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } }`；其余全部 503（即使携带 `Runtime:ExecutionFailed`）一律走第 3 条掩码；
       2. **Wave 3 `Runtime:ExecutionFailed` 白名单**（严格限定 `500`）：仅 `error.status === 500 && error.code === "INTERNAL_SERVER_ERROR" && parsed.success && parsed.data.error.code === "Runtime:ExecutionFailed"` 返回固定 `{ error: { code: "Runtime:ExecutionFailed", message: "运行失败", ...(validReasonCode ? { params: { reasonCode: validReasonCode } } : {}) } }`，其中 `validReasonCode` 必须通过 `typeof raw === "string" && isRunExecutorBaseCode(raw)` 校验（绝不透传动态 `detailCode`、原始驱动消息或堆栈）；
       3. **默认 5xx 掩码**：其余全部 `status >= 500` 统一返回 `{ error: { code: "Server:InternalError", message: "请求失败" } }`。

2. **`workspace-git.ts` `git show-ref --exists` 失败早报（W3.2）**
   - `apps/server/src/runtime/workspace-git.ts:16-56`（**宿主 Git 版本前提**：`--exists` 要求宿主 Git ≥ 2.43，当前运行环境实测 Git 2.53.0；若部署于 Git < 2.43 宿主，`show-ref --exists` 会返回退出码 `129`（unknown option）并因非 `2` 立即显式上抛含 stderr 的失败早报诊断，绝不静默误判为分支不存在；同时保留后续 `git worktree add` 对目标对象的实际校验）：
     ```ts
     function isGitExitCode(error: unknown, exitCode: number): boolean {
       if (typeof error !== "object" || error === null) return false;
       const err = error as { code?: unknown; killed?: unknown; signal?: unknown };
       return err.code === exitCode && !err.killed && !err.signal;
     }

     async function gitRefExists(args: readonly string[], ref: string): Promise<boolean> {
       try {
         await git([...args, "show-ref", "--exists", "--", ref]);
         return true;
       } catch (error) {
         if (isGitExitCode(error, 2)) return false;
         throw error;
       }
     }
     ```
   - `L45` 改为：`if (!await gitRefExists(args, "refs/heads/" + base)) throw new RuntimeError("Git:BranchNotFound");`
   - `L55` 改为：`if (await gitRefExists(args, remote)) start = remote;`
   - **行为语义**：仅当 `git show-ref --exists -- <ref>` 正常退出且退出码严格为数字 `2`（无 `killed`/`signal`）时判为 ref 不存在；退出码 `1`（ref 读取/查找错误）、`128`（非 Git 仓库/损坏 `.git`）、`ENOENT`/`EACCES` 与超时 `SIGTERM` 均显式上抛失败早报。

3. **拆除 `stores -> features` 逆向依赖并收紧 C11（W3.3）**
   - `apps/desktop/src/stores/right-panel-store.ts:1-8`：
     - 从 `@/lib/workspace-links` 直接导入 `inferInspectorFileFormat, type InspectorFileFormat`（移除对 `@/features/inspector/types` 的全部值和类型导入）；
     - 由 `right-panel-store.ts` 直接声明并导出其持久化面板状态类型：`InspectorFileViewMode`、`InspectorFileTab`、`InspectorBrowserTab`、`InspectorDiffTab`、`InspectorTab`（仅依赖 `@/lib/diff-tree` 与 `@/lib/workspace-links`，无 React/feature 耦合）。
   - `apps/desktop/src/features/inspector/types.ts:1-49`：
     - 移除重复定义，改为 `export type { InspectorFileViewMode, InspectorFileTab, InspectorBrowserTab, InspectorDiffTab, InspectorTab } from "@/stores/right-panel-store";`，同时保留 `inferInspectorFileFormat`/`InspectorFileFormat` 转出以及 `InspectorErrorCode`/`InspectorFileContent`/`supportsPreviewToggle`/`formatByteSize`，使 `features/inspector/` 内部 5 个消费者零改动。
   - `scripts/conventions/packages-and-arch.mts:91-95`（同步更新 `docs/architecture/01-technology-stack.md:139` 的 C11 架构门禁说明）：
     ```ts
     const forbidden = (layer === 'api' && ['features', 'components', 'stores'].includes(target))
       || (layer === 'stores' && target === 'features')
       || (layer === 'features' && (workbench || (target === 'features' && sub !== feature)))
       || (layer === 'components' && feature === 'ui' && (workbench || ['features', 'api', 'stores'].includes(target)))
     ```

4. **草稿晋升与回显结清单一写入入口（W3.4）**
   - `apps/desktop/src/features/thread/thread-store.ts:19-28`：新增带存在性守卫的 `seedThreadView(thread: ThreadSummary): void`，仅当 `!getView(thread.id)` 时才写入 `seeded: true` 初始空快照，绝不覆盖已水合（`throughSeq > 0`）视图；`thread-store` 仍只负责视图缓存。
   - `apps/desktop/src/features/thread/draft-store.ts:1, 200-248`：
     - 移除 `L1` 对 `./thread-store` `putView` 的直接导入与 `L218` 越界写；针对直接晋升与 `reconcilePromotedDrafts`（`L222-246`）均先 `await threads.launch(...)` 再执行写入的异步时序，为 `finalizePromotion` 及其上游两条入口传入**同步快照读取回调** `readSnapshot?: (threadId: string) => ThreadSnapshotWithHistory | undefined`（绝不提前捕获 launch 前旧值，也不延后到 `onPromoted` 才读），在 `accepted` 回包到达后、同一次 `setState` 原子写入前实时调用 `readSnapshot?.(thread.id)` 取得最新快照，并在同一次 `setState` 内原子完成 `drafts` 移除、`threadInputs[thread.id]` 初始化以及（若最新快照已水合）立即经 `settleThreadInput` 同步结清首发 `pendingMessage`，最后再触发 `onPromoted(id, thread)`。
     - 将纯迁移函数 `settleThreadInput(draft: ThreadInput, snapshot: ThreadSnapshotWithHistory, terminalRunId?: string): ThreadInput`（原 `use-thread-stream.ts:12-48` `settleDraft`）迁入 `draft-store.ts`，并新增两处原子写入入口：
       - `settleThreadInputFromSnapshot(threadId: string, snapshot: ThreadSnapshotWithHistory, terminalRunId?: string): void`（在单次 `setState` 内读取当前 `threadInputs[threadId]`、按引用相等跳过无变更写入，消除外部 `getState()` 竞态）；
       - `commitAcceptedSend(threadId: string, input: { readonly commandId: string; readonly deliveryMode?: DeliveryMode; readonly runId: string | null; readonly snapshot?: ThreadSnapshotWithHistory; readonly terminalRunId?: string }): void`（从匹配的冻结 `pendingCommand` 读取发送文本与附件，显式覆盖 `FollowUpCommand` 允许的 `deliveryMode: "auto" | "steer" | "queue"`，完整保留 `use-conversation-controller.ts:26-31, 280-291` 的草稿/附件/待发命令清理规则，并在同一次 `setState` 内写入 `pendingMessage`/`acceptedRun` 且即时调用 `settleThreadInput`）。
   - `apps/desktop/src/features/thread/use-thread-stream.ts:6, 12-68` 与 `use-conversation-controller.ts`：按 **Wave 2 已撤除侧边栏 `onSnapshot` 接线** 的终态施工——同步删除 `use-conversation-controller.ts` 向 `useThreadStream` 传入的 `onSnapshot` 参数，以及 `useThreadStream` 内部 `onSnapshot` 参数定义、调用与 Hook 依赖项；删除本地 `settleDraft` 定义与 `useDraftStore`/`updateThreadInput` 直接访问，`accept(snapshot, terminalRunId)` 改为单行调用 `settleThreadInputFromSnapshot(id!, snapshot, terminalRunId)`。
   - `apps/desktop/src/features/thread/use-conversation-controller.ts:7, 14, 280-291`：移除从 `./use-thread-stream` 导入 `settleDraft`，发送确认分支（`L280-291`）改为调用 `commitAcceptedSend(id, ...)`；向直接晋升调用传入 `readSnapshot: threadId => getView(threadId)?.snapshot`。
   - `apps/desktop/src/features/thread/thread-index.ts:80-104`：`recordPromotion`（`L80-83`，经核实是 `use-conversation-controller.ts:264` 与 `reconcilePromotedDrafts` `L98/101` 的全部晋升出口）统一按同步顺序执行 `seedThreadView(thread)` → `seedThreadIfAbsent(thread)`（绝不走 `applyIndexEvent` 覆盖已有 SSE 实时状态）→ `onPromoted(draftId, thread)`；且向 `reconcilePromotedDrafts` 传入同步读取回调 `readSnapshot: threadId => getView(threadId)?.snapshot`，确保 `launch` 回包到达瞬间在同一次原子写入中读取最新快照并结清首发回执。

#### 3.3 受影响文件清单

| 文件 | 改动职责 |
| --- | --- |
| `packages/provider-core/src/host/errors.ts`、`packages/provider-core/src/session/turn-registry.ts` | 导出 `SESSION_ERROR_CODES`、`SessionErrorCode`、`DriverSessionErrorCode`、`KnownProviderSessionErrorCode`、`ProviderSessionErrorCode`；新增独立窄类型生产入口 `makeDriverTurnRegistry(DriverSessionErrorCode)`，保留原 `makeTurnRegistry(string)` 与 `ProviderSessionError` 兼容存量测试 |
| `apps/server/src/shared/runtime-errors.ts` | 提升 `RUN_EXECUTOR_ERROR_CODES`、`RunExecutorErrorBaseCode`、`RunExecutorErrorCode` 与类型守卫；`RunExecutorError` 新增 `baseCode` 与可选 `detailCode` |
| `apps/server/src/runtime/session-manager.ts`、`session-entry.ts`、`attempt-state.ts`、`attempt-control.ts` | 会话管理器/入口改用 `SESSION_ERROR_CODES.*`；`mapSessionError` 用 `isRunExecutorErrorCode` 取代 `.includes(":")` 并填充 `baseCode`/`detailCode`；`attempt-control.ts` 改为结构化判 `gone` |
| `apps/server/src/providers/codex/_internal/session-error.ts`、`runtime-requests.ts`、`codex-adapter.ts` | 引入 ``CodexSessionErrorCode = `codex.${string}` `` 约束 Codex 驱动全部 `ProviderSessionError` 构造 |
| `apps/server/src/transport/http/error-mapper.ts` | `mapHttpError` 记录 `RunExecutorError` 结构化根因日志、保留 `cause` 并附受控 `params.reasonCode`；`errorEnvelope` 按 6 值 `RunExecutorErrorBaseCode` 白名单放行且与 Wave 2 503 白名单零冲突 |
| `apps/server/src/runtime/workspace-git.ts` | 提取 `isGitExitCode` 与 `gitRefExists`（使用 `show-ref --exists`），仅退出码 `2` 判 ref 不存在，`1` 及其他非零故障显式上抛 |
| `apps/desktop/src/stores/right-panel-store.ts`、`apps/desktop/src/features/inspector/types.ts` | `right-panel-store.ts` 直引 `@/lib/workspace-links` 并拥有纯面板标签类型；`features/inspector/types.ts` 纯类型转出保持消费方零改动 |
| `scripts/conventions/packages-and-arch.mts`、`docs/architecture/01-technology-stack.md` | C11 规则补充 `(layer === 'stores' && target === 'features')` 静态门禁，并同步更新 `01-technology-stack.md:139` C11 门禁说明 |
| `apps/desktop/src/features/thread/thread-store.ts`、`draft-store.ts`、`use-thread-stream.ts`、`use-conversation-controller.ts`、`thread-index.ts` | 新增守卫版 `seedThreadView`；将 `settleThreadInput`、`settleThreadInputFromSnapshot`、`commitAcceptedSend` 收拢进 `draft-store.ts`；移除 `draft-store -> thread-store` 越界写，由 `thread-index.ts` `recordPromotion` 统一编排 |

#### 3.4 最小零破坏实现路径

1. **后端错误码与 `error-mapper.ts` 收敛（W3.1）**：先在 `packages/provider-core` 与 `apps/server/src/shared/runtime-errors.ts` 定义受约束类型及守卫，再依次迁移 `session-manager.ts`/`session-entry.ts`/`codex/*`/`attempt-state.ts`/`attempt-control.ts`，最后更新 `error-mapper.ts` 保留 5xx 掩码边界与 Wave 2 503 白名单兼容；全程零修改既有测试文件。
2. **`workspace-git.ts` 失败早报（W3.2）**：新增文件内私有函数 `isGitExitCode` 与 `gitRefExists`（使用 `show-ref --exists`），替换 `createIsolation` 中 `L45` 与 `L55` 两处 `.catch`，保留 `worktree add` 目标对象校验。
3. **前端依赖解耦与 C11 门禁收紧（W3.3）**：先调整 `right-panel-store.ts` 与 `features/inspector/types.ts` 消除 `stores -> features` 导入，再在 `packages-and-arch.mts` 收紧 C11 并同步更新 `docs/architecture/01-technology-stack.md:139`，保证任一中间提交均不破坏 `pnpm run check:conventions`。
4. **草稿晋升与回显结清单一入口收口（W3.4）**：先在 `thread-store.ts` 加 `seedThreadView`、在 `draft-store.ts` 迁入 `settleThreadInput` 及两处原子写入入口（含 `finalizePromotion` / `reconcilePromotedDrafts` 在 `launch` 回包后调用 `readSnapshot` 实时读最新快照并原子结清，以及 `commitAcceptedSend` 对 `"auto"` 的覆盖），再同步切换 `use-thread-stream.ts`（删除 `onSnapshot` 参数/调用/依赖）、`use-conversation-controller.ts`（删除 `onSnapshot` 传入并接入 `readSnapshot` 与 `commitAcceptedSend`）及 `thread-index.ts`，并移除 `draft-store.ts` 对 `putView` 的直接导入。

#### 3.5 风险与回退边界

- **`git show-ref --verify --quiet` 退出码 `1` 混用陷阱（已通过实测与 Git 源码核验规避）**：在 Git 2.53.0 中 `--verify --quiet` 对 ref 读取失败也会返回退出码 `1`，仍会误判为分支不存在；方案改用 `git show-ref --exists -- <ref>`（Git ≥ 2.43，本机 2.53.0），仅退出码 `2` 判为缺失，`1` 与 `128` 均显式上抛。
- **存量测试夹具编译兼容风险（已消除）**：`run-executor.test.ts:593`（`"PROCESS_CRASH"`）与 `turn-registry.model.test.ts:13`（`"conflict"`）在无写测授权前提下不可改动；通过保留兼容构造入口 + 为 Host/Codex 生产代码提供强约束工厂/子类型（`SessionErrorCode`、`CodexSessionErrorCode`、`RunExecutorErrorCode`），实现生产代码严格校验与既有测试零回归。
- **5xx 敏感信息泄露与 Wave 2 冲突风险（已消除）**：`errorEnvelope` 仅允许经过 `isRunExecutorBaseCode` 校验的 6 个固定枚举值进入 `params.reasonCode`，与 Wave 2 的 503 三条件白名单正交；原始 `detailCode`、`message` 与 `cause` 仅写入服务端结构化日志及内部 `ORPCError.cause`，绝不泄露给客户端。
- **`reconcilePromotedDrafts` 并发、迟到首发回执与首屏闪烁风险（已缓解）**：`recordPromotion` 同步调用 `seedThreadView(thread)` 后再更新索引与切页，维持首发切页零白屏；`seedThreadView` 的 `!getView(thread.id)` 守卫杜绝迟到重放覆盖已水合快照；且当目标线程已打开时，晋升编排将已有快照传入 `draft-store` 在同一次原子写入中初始化并结清 `pendingMessage`，避免无后续新帧时回显残留。
- **回退边界**：W3.1、W3.2、W3.3、W3.4 四个子项彼此正交，均不涉及 SQLite Schema 迁移或线协议破坏性变更，可按子项独立回滚。

#### 3.6 可复现验收线

- **静态与源码检查（遵守 ADR 0009 & ADR 0012，不新增/修改/删除测试文件）**：
  - `rg -n 'from ["'\'']@/features/' apps/desktop/src/stores/` 返回 0 匹配。
  - `rg -n 'putView' apps/desktop/src/features/thread/draft-store.ts` 返回 0 匹配；`rg -n 'settleDraft' apps/desktop/src/features/thread/` 返回 0 匹配。
  - `rg -n 'show-ref.*--exists' apps/server/src/runtime/workspace-git.ts` 命中 `gitRefExists` 且无 `.catch(() =>` 吞错。
  - `pnpm run check:conventions` 全绿（验证收紧后的 C11 生效，并临时试写一条 `stores -> features` 导入可触发 C11 报错后还原）。
  - `pnpm run check && pnpm test` 全绿（重点验证 `turn-registry.model.test.ts`、`session-manager.test.ts`、`run-executor.test.ts` 与 `codex-adapter.*.test.ts` 零修改全通过）。
- **行为与 ADR 0012 4A 验收**：
  - **W3.1 服务端核验**：在禁用源 Provider 实例后调用 `forkFromRun` 触发经 HTTP 返回的 `RunExecutorError`（注意：常规派发的 `SESSION_BUSY` 由 `runtime-host.ts:143-153` 在后台处理，不走 HTTP 500）；核验服务端控制台输出含 `baseCode`/`code`/`detailCode`/`message` 的结构化日志，HTTP 响应返回 `500` 且响应体为 `{ error: { code: "Runtime:ExecutionFailed", message: "运行失败", params: { reasonCode: "Runtime:ProviderNotFound" } } }`，不含内部堆栈或原始驱动报错文案；与 Wave 2 503 `Provider:Unavailable` 互不干扰。
  - **W3.2 `workspace-git` 核验**：对不存在的 `base` 分支调用 isolate 仍返回 `404 Git:BranchNotFound`；当 `newWorktreesStartFromOrigin` 开启且 `origin/<base>` 不存在时正常回退本地 `refs/heads/<base>`；针对**仓库可打开但目标 ref 文件损坏或不可读**（退出码 `1`）以及非 Git 目录/权限拒绝/超时（退出码 `128` 或信号中止）两类故障，均显式上抛错误而非误报 `BranchNotFound` 或静默回退。
  - **W3.3 + W3.4 桌面端 4A 验收（不写前端测试）**：执行 `pnpm storybook:build && pnpm ui:verify` 全绿，并在真实 Host 实页验证：① 打开右侧面板 Diff/文件预览标签与持久化恢复正常；② 新草稿首发晋升、已有线程连续发送（含 `deliveryMode: "auto"`）与 `WorktreeUnavailable` 失败回填草稿后，`pendingMessage`/`acceptedRun` 正常出现与结清；③ **目标线程已打开、用户输入已回显、首发回执最后到达且其后无新帧**时，同时核验已水合视图未被覆盖且 `pendingMessage` 已在同一原子写入中结清。

#### 3.7 Wave 3 Non-Goals

- 不修改或新增任何测试文件（`run-executor.test.ts`、`turn-registry.model.test.ts` 等均保持原样，严格遵守无写测授权边界与 ADR 0012）。
- 不在本波次改造 `apps/desktop/src/stores/ui-store.ts:5` 对 `components/workbench/settings-types` 的类型导入，因此 C11 暂不禁止 `stores -> components/workbench`。
- 不在本波次调整 `workspace-git.ts:70`（`merge-tree` 合并检测）与 `workspace-git.ts:151`（`check-ref-format`）或为 `workspace-git.ts:16` 接入 `AbortSignal`。
- 不修改前端 `thread-failure.ts` 的错误码映射表，也不把动态 `detailCode` 或原始驱动错误文案暴露给浏览器端。

---

### Wave 4 · 工程脚本去重与大容量可观测性基线（ROI #4）

**目标**：在不侵入 Host 运行时、不强行合并不同预算 Git 执行器的前提下，抽离工程脚本共享的 `worktree list --porcelain -z` 纯记录解码函数 `parseWorktreeRecords(raw)`；同时针对 200 / 500 线程代表性规模建立索引首帧与 `withWriteTx` 提交后同步扇出的可复现量化测量基线与阈值判据，坚持「先量后改、仅超预算立项」，避免提前过度设计分页或异步投递。

#### 4.1 源码实测锚点与问题清单

| 子项 | 核实后的精确 `file:line` | 现状缺陷与偏差说明 |
| --- | --- | --- |
| **W4.1** | `scripts/lib/repo.mts:37-54`<br>`scripts/pm/git.mts:8-10, 22-35`<br>`scripts/lib/delivery-git.mts:2, 27-28, 52-53, 68, 79, 88, 93`<br>`scripts/delivery.mts:3, 133-135, 160-162, 176`<br>`scripts/flow-context.mts:1, 157`<br>（显式排除：`apps/server/src/runtime/workspace-git.ts:21-37`） | ① `scripts/lib/repo.mts:42-54` 的 `worktrees()` 内联解析 `gitAt(cwd, 'worktree', 'list', '--porcelain', '-z')`，用 `Object.fromEntries` 返回宽泛 `{ [k: string]: string }[]`：对**全部**带空格键值都执行 `.replace(/^refs\/heads\//, '')`（而非仅限 `branch`），未过滤 `record.split('\0')` 空串，也未显式建模 `bare` / `detached` / `locked` / `prunable` 标志及可选原因；② `scripts/pm/git.mts:25-35` 在 `projectHistory(root)` 内部独立再写一遍 `worktree list --porcelain -z` 切分（`L8-10` 另有 `stdio: ['ignore', 'pipe', 'pipe']` 本地 `git()` 执行器），且 `L25` 未过滤末尾 `\0\0` 产生的空记录、`L28` 假定 `fields[0]` 必以 `'worktree '` 开头并硬切 `.slice(9)`、`L32` 对 `HEAD ` 行使用非空断言 `!` 缺少 unborn/缺失兜底；③ **关键核验偏差**：实码确认 `scripts/lib/delivery-git.mts` **并不存在第三份 porcelain 解析器**，而是直接从 `./repo.mts` 复用 `worktrees`（`L2, L27`），与 `delivery.mts`、`flow-context.mts` 一样仅投影 `t.worktree` 与 `t.branch`；④ Host 侧 `apps/server/src/runtime/workspace-git.ts:21-37`（`readGitWorktrees`）属异步运行时且依赖 `baseGitEnv`/5s 超时/`realpath`/`locked wl-create-` 语义与 `@workloom/contracts`，工程脚本不得与服务端运行时交叉依赖。 |
| **W4.2** | `apps/server/src/transport/http/http-server.ts:66-71, 90-95`<br>`apps/server/src/persistence/runtime/thread-read-store.ts:52-66, 76-98`<br>`apps/server/src/persistence/sqlite.ts:9-45`<br>`apps/server/src/persistence/runtime/thread-event-source.ts:9-26`<br>`apps/server/src/runtime/thread-event-bus.ts:4-35` | ① `http-server.ts:93` 在索引 SSE 建连首帧同步拉取 `reads.list({ limit: Number.MAX_SAFE_INTEGER })`（Wave 2 完成后还将追加 `sidebarMeta` 窗口投影与 `enrich` 的 `pendingRequestCount`），整批序列化为单条 `threads.snapshot` 帧经 `send`（`L66-71`）写入响应；单帧体积膨胀会直接逼近 `res.writableLength > 1024 * 1024`（`SSE_MAX_BUFFERED_BYTES`）背压阈值并放大建连事件循环阻塞；② `sqlite.ts:17-37` 的 `transaction("IMMEDIATE")`（被 `withWriteTx` `L42-44` 调用）在 `db.exec("COMMIT")`（`L26`）后于 `L32-34` **同步遍历执行全部 `onWriteCommit` 监听器**，再返回 `result`（`L35`）；其唯一生产监听器 `thread-event-source.ts:13-21` → `thread-event-bus.ts:11-34` 会同步回查 `thread_events WHERE rowid > last`、`JSON.parse` 载荷、按变更线程调用 `source.summary(id)`（每线程再查 SQLite）并同步 `res.write` 扇出所有活跃详情/索引 SSE 客户端；③ 当前缺乏 200 / 500 线程下的实测数据支撑，盲目引入索引分页或异步投递队列会增加协议与顺序一致性复杂度，须先量化再决策。 |

#### 4.2 Before → After 接口与契约变更

1. **工程脚本共享纯记录解码 `parseWorktreeRecords(raw: string)`（W4.1）**
   - `scripts/lib/repo.mts:42-54`（新增纯解码函数并保持 `worktrees()` 既有消费者零破坏）：
     ```ts
     export interface WorktreeRecord {
       readonly worktree: string
       /** 非全零提交 SHA；bare worktree 或 unborn HEAD（全零 SHA）时为 undefined。 */
       readonly head?: string
       /** 完整引用名（例如 `refs/heads/milestone/m1.5`）；detached 或 bare 时为 undefined。 */
       readonly branchRef?: string
       /** 仅当 `branchRef` 以 `refs/heads/` 开头时剥离前缀得到的本地分支名，兼容既有调用方。 */
       readonly branch?: string
       readonly bare: boolean
       readonly detached: boolean
       readonly locked: boolean
       readonly lockedReason?: string
       readonly prunable: boolean
       readonly prunableReason?: string
     }

     /**
      * 解析 `git worktree list --porcelain -z` 原始 NUL 分隔输出。
      * 仅做无 I/O 纯记录解码，兼容含空格路径、detached HEAD、bare、unborn HEAD 及 locked/prunable 可选原因。
      */
     export function parseWorktreeRecords(raw: string): WorktreeRecord[]

     export function worktrees(cwd = process.cwd()): WorktreeRecord[] {
       return parseWorktreeRecords(gitAt(cwd, 'worktree', 'list', '--porcelain', '-z'))
     }
     ```
     - **解码规则约束**：
       1. 按 `\0\0` 切分 stanza 并忽略空串（消除末尾 `\0\0` 产生的空条目）；stanza 内按 `\0` 切分并过滤空行；
       2. 仅当存在 `worktree <path>` 行且 `<path>` 非空时生成记录（按 `line.slice('worktree '.length)` 完整保留含空格或非 ASCII 路径，不对其做 `refs/heads/` 替换）；
       3. `HEAD <sha>`：提取 `<sha>`，若为全零 unborn SHA（`/^0+$/`）或空串则置 `head: undefined`；
       4. `branch <ref>`：写入 `branchRef = ref`，仅当 `ref.startsWith('refs/heads/')` 时额外派生 `branch = ref.slice('refs/heads/'.length)`；
       5. 标志与可选原因：`bare` → `bare = true`；`detached` → `detached = true`；`locked` / `locked <reason>` → `locked = true` 且存在 `<reason>` 时记录 `lockedReason`（保留原因内空格）；`prunable` / `prunable <reason>` → `prunable = true` 且存在 `<reason>` 时记录 `prunableReason`。
   - `scripts/pm/git.mts:1-36`（仅复用纯解码函数，保留自身执行器与业务投影）：
     - 保留 `L8-10` 既有本地 `git(root, ...)` 执行器（`stdio: ['ignore', 'pipe', 'pipe']`），新增 `import { parseWorktreeRecords } from '../lib/repo.mts'`（与 `scripts/pm/{check,markdown,scan}.mts` 既有 `../lib/` 依赖方向完全一致）；
     - 将 `L25-35` 循环替换为：
       ```ts
       for (const record of parseWorktreeRecords(git(root, 'worktree', 'list', '--porcelain', '-z'))) {
         if (record.bare || !existsSync(record.worktree)) continue
         if (record.branch) {
           trees.set(record.branch, record.worktree)
         } else if (record.detached && record.head) {
           snapshots.push({ branch: 'detached@' + record.head.slice(0, 12), tip: record.head, tree: record.worktree })
         }
       }
       ```
   - `scripts/lib/delivery-git.mts:2, 27-28, 52-53, 68, 79, 88, 93`、`scripts/delivery.mts:133-176`、`scripts/flow-context.mts:157`：
     - 核实全部经 `worktrees()` 消费 `WorktreeRecord.worktree`（`string`）与 `WorktreeRecord.branch`（`string | undefined`），**零签名破坏、零行为变化**，保留各自业务投影（如 `delivery-git.mts:53` 的 `/.t3/worktrees/` 归属判断与 `L68` 的占用分支收集）。

2. **200 / 500 线程大容量可观测性量化测量协议与决策阈值表（W4.2，先量后改、不修改生产协议）**
   - **测量执行环境、固定负载与分段采样方法**：
     - **临时观测入口**：在隔离临时 SQLite 库（WAL 模式）通过真实导出入口 `openSqliteDatabaseScoped`（`apps/server/src/persistence/sqlite.ts:80-84`，注意 `openSqliteDatabase` 为私有未导出函数）、`createThreadReadStore`、`createThreadEventSource`、`ThreadEventBus` 与 `http-server.ts:66-70, 91-93` 等价 SSE 写入逻辑运行一次性临时基准脚本（置于临时 scratch，**不提交为生产代码、不新增/修改任何测试文件**）；
     - **固定样本与订阅配比**：构造 **200 线程**与 **500 线程**两组数据集——每线程含 1 条非归档记录、平均 3 条历史 `runs`（含真实体量 `firstContextJson`、10% 含 `errorCode`/`errorMessage` 失败记录、5% 活跃 `running` 记录）及 1 条 `thread_provider_bindings`；写事务固定为 **每事务写入 2 条事件**（`threadUpdated` + `runUpdated`，模拟单次 Run 状态流转典型写事务），并分别在 **1 个索引订阅端 + 1 个详情订阅端**（轻载）与 **4 个索引订阅端 + 4 个详情订阅端**（并发）两组配比下采样；每组预热 5 次后连续采样 ≥ 30 次，记录 `p50`、`p95` 与最大值；
     - **纯 `COMMIT` 与同步扇出分段采样**：无监听器的 `withWriteTx` 仍包含 `BEGIN` 与事务体写语句，不可直接充当纯 `COMMIT` 倍数基线；基准脚本在同样本写事务中分三段独立计时：① `t_commit_only`（单独对 `db.exec("COMMIT")` 前后打点）；② `t_fanout_net`（通过注册在 `onWriteCommit` 首尾的临时计时探针独立测量 `ThreadEventBus` 同步扇出净耗时）；③ `t_tx_total`（`withWriteTx` 入口至返回端到端耗时），全程不修改 `sqlite.ts` 生产代码；
     - **慢消费背压专项用例**：由于 `http-server.ts:66-70` 在**下一次写入前**检查 `res.writableLength > SSE_MAX_BUFFERED_BYTES`（1 MiB），仅发首帧加一帧不足以验证断连逻辑；基准脚本构造**暂停读取（`socket.pause()` / 阻塞 `Writable`）的慢消费端**，区分两段观测：① **逼近阈值观测**：记录 500 线程单次 `threads.snapshot` 首帧写入后的 `res.writableLength`（验证 `< 512 KiB`）；② **触发断连验证**：继续连续写入后续 `thread.upserted` 帧直至 `res.writableLength > 1 MiB` 后再执行下一次写入，实测 `res.destroy()` 背压断连确实触发且未发生无限内存增长。
   - **核心指标、采样锚点与决策阈值判据**：

     | 指标 | 实码采样锚点 | 200 线程预算 | 500 线程预算 | 超预算触发动作（仅超标时另立设计） |
     | --- | --- | --- | --- | --- |
     | **索引首帧字节数** | `http-server.ts:69, 93`（`event: threads.snapshot\ndata: ${JSON.stringify(event)}\n\n` UTF-8 字节数，含 Wave 2 `sidebarMeta` + `pendingRequestCount`） | `< 256 KiB` | `< 512 KiB`（严守 `< 50%` `SSE_MAX_BUFFERED_BYTES = 1 MiB`） | ① 若 **200 线程在 `256 KiB – 512 KiB` 区间**（超 200 预算但未达 512 KiB）：记录为「预警」，先核查 `sidebarMeta` 冗余字段裁剪（如截断超长 `failure.message`）并跟踪增长，暂不改 SSE 协议；② 若 **500 线程达到 `≥ 512 KiB`**（逼近阈值超标）或慢消费端在正常突发窗口内即突破 `1 MiB` 触发断连 → 另立 Issue 设计索引流分块首帧（`threads.snapshot_chunk`）或按活跃窗口分页 |
     | **首帧查询与序列化耗时** | `thread-read-store.ts:76-98` `reads.list({ limit: Number.MAX_SAFE_INTEGER })` + `enrich` + `JSON.stringify` 总耗时 | `p95 ≤ 25 ms` | `p95 ≤ 50 ms` | 超标 → 另立 Issue 评估索引覆盖优化、`sidebarMeta` 轻量物化列或分批首帧 |
     | **写提交返回耗时（含 `COMMIT` + 扇出）** | `sqlite.ts:19-35` `withWriteTx` 入口至 `return result` 端到端耗时（固定每事务 2 事件：`threadUpdated` + `runUpdated`） | `p95 ≤ 10 ms` | `p95 ≤ 15 ms`（且相对单独计时的纯 `db.exec("COMMIT")` `t_commit_only` 膨胀 `< 3×`） | 超标 → 结合下方扇出净耗时拆分定位瓶颈 |
     | **提交后同步扇出净耗时** | `sqlite.ts:32-34` `commits.get(db)` 净耗时（`onWriteCommit` 首尾临时探针 `t_fanout_net`，覆盖 `thread-event-source.ts:13-20` 与 `thread-event-bus.ts:11-34`） | `p95 ≤ 5 ms` | `p95 ≤ 10 ms`（且占 `withWriteTx` `< 50%`） | 超标 → 另立 Issue 设计 `queueMicrotask`/`setImmediate` 异步微批投递，并显式证明事务返回与 SSE 到达顺序不变量 |

   - **结论落档约定**：测量完成后将环境信息（CPU/Node/SQLite 版本、代码基线 SHA）与 200/500 线程实测表格直接登记至 [m1.5-unix-arch-remediation.md](../../work/m1.5-unix-arch-remediation.md#验收证据)；**所有指标均在预算内则 W4.2 直接收口验收，不改任何线上协议或事务模型**。

#### 4.3 受影响文件清单

| 文件 | 改动职责 |
| --- | --- |
| `scripts/lib/repo.mts` | 新增并导出 `WorktreeRecord` 与纯函数 `parseWorktreeRecords(raw: string)`；`worktrees()` 委托调用并返回强类型 `WorktreeRecord[]` |
| `scripts/pm/git.mts` | 从 `../lib/repo.mts` 导入 `parseWorktreeRecords`，替换 `L25-35` 手写 `porcelain -z` 切分；保留本地 `git()` 执行器与 `trees`/`detached@<sha12>` 业务投影 |
| `docs/work/m1.5-unix-arch-remediation.md` | 在 `## 验收证据` 登记 W4.2 200 / 500 线程实测数据与是否触达阈值的决策结论（W4.2 **不修改** `apps/server/` 生产代码或测试文件） |
| （零改动确认）`scripts/lib/delivery-git.mts`、`scripts/delivery.mts`、`scripts/flow-context.mts` | 已复用 `worktrees()` 且仅消费 `worktree`/`branch`，作为静态回归核验对象，无需改动 |

#### 4.4 最小零破坏实现路径

1. **纯记录解码抽离（W4.1）**：先在 `scripts/lib/repo.mts` 落地 `WorktreeRecord` 与 `parseWorktreeRecords(raw)` 并让 `worktrees()` 直接委托，确认 `delivery-git.mts`、`delivery.mts`、`flow-context.mts` 全部既有调用类型检查与行为零变化。
2. **PM 侧切换复用（W4.1）**：在 `scripts/pm/git.mts` 引入 `parseWorktreeRecords` 替换 `L25-35` 局部循环，保留 `L8-10` 独立 `git()` 执行器与 `existsSync` / `detached@<sha12>` 投影，运行 `pnpm pm:scan | pnpm pm:check`、`pnpm run check:conventions` 与既有脚本测试确认零回归。
3. **大容量基准观测与证据登记（W4.2，零生产代码写入）**：在 Wave 2（含 `sidebarMeta` 与 `pendingRequestCount` 投影）合入后，用隔离临时 SQLite 库执行 200 / 500 线程量化测量脚本，采集 4 项核心指标并回填至 `docs/work/m1.5-unix-arch-remediation.md#验收证据`；仅当任一指标突破 4.2 阈值表时，另立独立设计 Issue 推进索引分页或异步微批扇出。

#### 4.5 风险与回退边界

- **脚本层与 Host 运行时边界污染风险（已规避）**：`parseWorktreeRecords` 严格留在工程侧 `scripts/lib/repo.mts`，绝不从 `apps/server/` 引用，也不反向把 `apps/server/src/runtime/workspace-git.ts:21-37` 抽到 `scripts/`，避免跨层依赖与不同超时/环境变量/路径规范化语义混杂。
- **`worktrees()` 返回类型收紧对既有脚本的兼容风险（已核验）**：已全量核查 `scripts/` 内全部 3 个调用方（`flow-context.mts:157`、`delivery.mts:133-176`、`delivery-git.mts:27-93`），均只读取 `worktree` 与 `branch`；将 `worktree` 保持为 `string`、`branch` 保持为 `string | undefined` 且剥离 `refs/heads/` 前缀，可 100% 兼容非空断言与可选链写法，且不再误将 `refs/heads/` 替换应用于非 `branch` 字段。
- **W4.2 测量失真与过早优化风险（已缓解）**：明确要求在 Wave 2 补齐 `sidebarMeta` + `pendingRequestCount` 之后按真实 `firstContextJson` 体量与多订阅端（1 vs 4）复测，防止用过瘦样本低估首帧字节数；同时强制「先量后改、未超阈值不改协议」，避免在无证据前提下破坏 `withWriteTx` 同步可见性或引入不必要的 SSE 分页复杂度。
- **回退边界**：W4.1 仅涉两个工程脚本文件，可单提交秒级回滚且不影响产品构建；W4.2 为只读观测与证据落档，无生产运行时回退负担。

#### 4.6 可复现验收线

- **静态与去重检查（W4.1，遵守无写测授权边界，不增改删测试文件）**：
  - `rg -n "worktree.*--porcelain" scripts/` 仅命中 `scripts/lib/repo.mts`（`worktrees`）与 `scripts/pm/git.mts`（调用 `parseWorktreeRecords`），且 `scripts/pm/git.mts` 不再出现 `.split('\0\0')` 或 `.slice(9)` 硬编码解析。
  - `rg -n "scripts/lib/repo" apps/ packages/` 返回 0 匹配（确认零侵入 Host 运行时）。
  - 用 `node --experimental-strip-types -e` 对 `parseWorktreeRecords` 实测 5 组边界样本（含空格路径、detached HEAD、`bare`、unborn 全零 `HEAD`、`locked <reason>` / `prunable <reason>` 及末尾 `\0\0` 空串），核验字段解析全部精确无误。
  - 运行 `pnpm pm:scan | pnpm pm:check`、`pnpm run check:conventions`、`pnpm run check && pnpm test` 全绿（重点核验 `scripts/__tests__/` 与 `scripts/pm/__tests__/` 既有脚本测试零修改全通过）。
- **量化观测与证据核验（W4.2）**：
  - 在目标工作树按 4.2 协议完成 200 线程与 500 线程测量，将完整观测记录（环境、样本参数、4 项指标 `p50`/`p95`/max、是否触发超预算立项的明确结论）写入 [m1.5-unix-arch-remediation.md](../../work/m1.5-unix-arch-remediation.md#验收证据)；
  - 确认 `git diff apps/server/src/transport/http/http-server.ts apps/server/src/persistence/sqlite.ts` 在 W4.2 中为 0 行改动（除非超预算后经人工批准另立新单）。

#### 4.7 Wave 4 Non-Goals

- 不合并 `scripts/lib/repo.mts:37`（`gitAt`）、`scripts/pm/git.mts:8`（局部 `git`）与 `apps/server/src/runtime/workspace-git.ts:16`（异步 Host `git`）三处执行器，也不让 `apps/server` 共享 `scripts/lib/repo.mts`。
- 不在本单提前实现 `/api/threads/stream` 索引流分页/分块协议，也不提前将 `sqlite.ts:32-34` 的同步 `onWriteCommit` 监听循环改为异步队列或批量微任务。
- 不在本波次新增或修改任何自动化测试文件（`scripts/__tests__/` 与 `apps/server/**/__tests__/` 均保持零变更）。

---

## 4. 全量验证矩阵与交付坐标

- **工作树坐标**：`/home/cacayue/Workspaces/MyAgent/.worktrees/unix-arch-remediation`（分支 `refactor/issue-288-unix-arch-remediation`，基线 `milestone/m1.5 @ dc149687`）。
- **文档与规范门禁（计划阶段）**：
  - `pnpm pm:scan | pnpm pm:check`（注意：`pm:check` 读取 stdin，禁止省略管道单独执行）
  - `pnpm run check:conventions`
  - `pnpm run check:fast`
- **实施阶段全量门禁**（跨包改动 `@workloom/contracts` / `@workloom/provider-core` 后必须执行）：
  - `pnpm run check && pnpm test`（不增改删测试文件，除非获明确写测授权）
  - 若涉及 `apps/desktop`（Wave 2 / Wave 3）：严格执行 ADR 0012 4A 验收（`pnpm storybook:build && pnpm ui:verify` + 真实 Host 实页观测）。
- **交付轨道**：实施完成后经 Track B PR 合入 `milestone/m1.5`（PR 正文使用 `Refs #288`，待人工最终验收后关闭）。
