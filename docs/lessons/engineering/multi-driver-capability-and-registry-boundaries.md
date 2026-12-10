# 多驱动能力单源、工作区模型解析与注册表差量更新

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D4（Provider 抽象与驱动托管）、D2（线程运行时）、D1（契约）
> **状态**：工程经验与自检清单（面向 M1.6 Pi / Antigravity ACP 接入前的防踩坑指南）

## 1. 症状与触发信号

出现以下任一信号时，说明跨驱动抽象已经发生泄漏：
- 运行时核心（`runtime/`、`provider-registry.ts`）中出现 `driverKind === "codex"` 或驱动私有错误码字符串（如 `"codex.request_not_found"`）；
- 契约已定义 `workspaceSnapshots`，但模型/选项校验函数没有接收 `cwd`，永远只读机器级 `snapshot.models`；
- 某项能力（如 `supportedInteractionModes` 或推理参数 `role: "reasoning"`）在契约和驱动间靠硬编码 ID 或两套手工同步的字段维系；
- 修改或新增一个 Provider 实例配置，导致其他无关驱动正在运行的活跃会话被强制断开重连。

## 2. 已证实原因与源码证据

### 2.1 运行时硬编码 `"codex"` 与私有错误码（Must-1）
- **源码定位**：
  - [provider-registry.ts](../../../apps/server/src/providers/provider-registry.ts)（约 L95–L100）：默认回退优先找 `driverKind === "codex"`，且写死 `if (instance.driverKind === "codex" && interactionMode === "plan") throw Runtime:PolicyNotAllowed`；
  - [attempt-control.ts](../../../apps/server/src/runtime/attempt-control.ts)（约 L161）：仅识别 `"codex.request_not_found"` 作为“请求已过期消失”；
  - [run-dispatch.ts](../../../apps/server/src/runtime/run-dispatch.ts)（约 L155）：硬编码 `driverKind -> harness` 三元分支；
  - [live-stream-hub.ts](../../../apps/server/src/runtime/live-stream-hub.ts)（约 L113）：硬编码合成工具名 `"commandExecution"`（Codex 原生类型）。

### 2.2 工作区级模型快照未接入校验（Must-2）
- **源码定位**：[server-provider.ts](../../../packages/contracts/src/provider/server-provider.ts)（约 L116–L126）与 [provider-registry.ts](../../../apps/server/src/providers/provider-registry.ts)（约 L57–L62、L73–L103）。
- **机制事实**：`ServerProvider` 已设计 `workspaceSnapshots` 承载每工作区模型与选项，但 `selectionFor` 与 `resolveModel` 未接收 `cwd` 也没有读取 `workspaceSnapshots`。接入按工作区动态发现模型的 Pi / ACP 驱动时会直接校验失败。

### 2.3 设置变更全量重建 `ProviderRegistry` 打断全服长会话（Must-3）
- **源码定位**：[provider-registry.ts](../../../apps/server/src/providers/provider-registry.ts)（约 L121–L137）与 [session-entry.ts](../../../apps/server/src/runtime/session-entry.ts)（约 L260–L269）。
- **机制事实**：只要 `providerInstances` 中任一项变更，`liveRegistry` 就重建**全部**实例并关闭旧 `Scope`。下次派发时 `session-entry.ts` 的 `current.adapter === adapter` 引用比较失败，迫使无关驱动的活跃长会话全部重开。

### 2.4 双轨能力模型与前端设置表单耦合（Should）
- **源码定位**：[provider-session.ts](../../../packages/contracts/src/provider/provider-session.ts)（约 L10–L20）、[model.ts](../../../packages/contracts/src/provider/model.ts)（约 L6–L8、L29）、[runtime-instructions.ts](../../../packages/provider-core/src/session/runtime-instructions.ts)（约 L9–L12）、[settings-providers-section.tsx](../../../apps/desktop/src/components/workbench/settings-providers-section.tsx)（约 L128）。
- **机制事实**：`ProviderCapabilities` 与 `ServerProvider` 双轨手工同步且缺少 `supportedInteractionModes`；`isReasoningOptionId` / `selectionReasoningEffort` 未优先识别描述符的 `role === "reasoning"`；设置页卡片固定把 `binaryPath`/`homePath`/`launchArgs` 展示给所有驱动。

## 3. 推荐解耦方案（接入 Pi / ACP 前的边界收束）

1. **能力与错误归一化**：在 `ProviderCapabilities` 补充 `supportedInteractionModes`（以及附件/宿主指令能力声明）；在 `@workloom/provider-core` 的 `ProviderSessionError` 增加规范化 `REQUEST_NOT_FOUND` 标识，移除运行时对 `"codex"` 字符串的判断。
2. **工作区上下文透传**：`resolveModel(requested, interactionMode, cwd?)` 优先按 `cwd` 匹配 `workspaceSnapshots` 并与机器级模型合并校验。
3. **按 `instanceId` 差量热更新**：`liveRegistry` 用深度相等对比每个实例的新旧配置，仅重建发生变更的实例，保持未变更实例的 `Scope` 与 `adapter` 引用不变。
4. **驱动元数据驱动渲染**：`ProviderDriverMetadata` 暴露 `harnessName`/表单能力描述；推理选项识别优先看 `descriptor.role === "reasoning"`。

## 4. 验证与后续自检清单

- **验收（Server / Core 4B）**：`pnpm run check && pnpm test`；用双 Mock 驱动验证修改实例 B 配置不会改变实例 A 的 `adapter` 引用或中断 A 的活跃会话。
- [ ] `runtime/` 或 `provider-registry.ts` 是否新增了按 `driverKind` 名字做的 `if/switch` 分支？
- [ ] 新增的 Provider 错误处理是否通过 `provider-core` 归一化错误码，而非匹配某驱动私有错误串？
- [ ] 模型/选项解析是否考虑了 `cwd` 工作区级快照，且推理选项是否优先读取 `role === "reasoning"`？
- [ ] 配置热更新是否按实例粒度差量生效，不误伤其他在跑驱动会话？
