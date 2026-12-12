# M1.6 F2 多驱动能力协商、三栏模型浮层、实例配置与用量实施计划

- **工作项**：[docs/work/m1.6-provider-capability-and-model-picker.md](../../work/m1.6-provider-capability-and-model-picker.md)
- **里程碑与 Feature**：[M1.6 F2: provider-capability-and-model-picker](../../milestones/M1.6.md#f2-provider-capability-and-model-picker--多驱动能力协商三栏模型浮层实例配置与用量)
- **基线**：`milestone/m1.6 @ 2a149613`
- **不变量与非目标**：不接入 Pi RPC（留 F3）或 Antigravity ACP（留 F4）具体执行器；不实现同线程跨驱动切换或 `@Agent` 委派（留 M1.7/后续）；不在 `apps/desktop` 编写测试文件（严守 ADR 0012）；新面板/复杂弹窗（Usage 面板与多实例设置交互）必须先经 `workloom-ui-design` 同构 Story 人工签字后才接真实路由与 Host。

## 1. 现状与缺口锚点

| 层 | 现状锚点 | 缺口 |
| --- | --- | --- |
| Host / 驱动注册 | `apps/server/src/host-program.ts:23-56`；`driver-registry.ts:37-42` | 单 Codex 注册硬编码、`editableCodexConfigSchema` 写死、缺驱动目录元信息接口与单实例刷新/认证引导端点。 |
| Contracts / Provider-Core | `packages/contracts/src/provider/provider-usage-limits.ts`；`runtime/attempt.ts`；`provider-core/src/session/events.ts` | 已有 `ServerProviderUsageLimits` 与 `applyUsageLimits`；缺 `AttemptUsage` / `UsageSummary` 契约与 `ProviderSessionEvent` 用量上报。 |
| Server / Persistence / Codex | `apps/server/src/persistence/runtime/schema.ts:121-157`；`codex/_generated/meta.gen.ts:6-42` | `attempts` 无 `usage_json`（需迁移 `v5 -> v6`）；Codex 裁剪协议未含 `account/rateLimits/read` 与 `thread/tokenUsage/updated`，生产 `usageLimits` 恒为空。 |
| Desktop | `apps/desktop/src/features/thread/composer.tsx:46-207`；`workbench-settings.tsx:134-159`；`workbench-shell.tsx:89-107` | 设置页硬编码 `pi` 占位且无多实例增删与认证引导/刷新入口；三栏浮层缺 `supportsSteer` 守卫、能力不可用明示与 D4 告警避让加固；左侧栏无真实 `Usage` 面板入口。 |

## 2. 开发前四项检查

1. **归属**：
   - `packages/contracts/src/provider/` & `packages/contracts/src/runtime/`：通用可编辑实例配置、驱动目录元信息、`AttemptUsage`、`UsageSummary` 与 Usage 查询契约。
   - `packages/provider-core/src/session/` & `driver/`：`turn.usage` / `turn.terminal.usage` 事件、驱动元信息（`editableFields`、`authGuidance`）。
   - `apps/server/src/providers/` & `apps/server/src/persistence/runtime/`：多驱动装配入口、SQLite `v5 -> v6` 迁移（`attempts.usage_json`）、按 `attemptId` 去重聚合查询、Codex `account/rateLimits/read` + `thread/tokenUsage/updated` 采集。
   - `apps/desktop/src/components/workbench/` & `apps/desktop/src/features/usage/`：Usage 面板组件与 Story（先签字后接线）、多实例设置扩展与三栏模型浮层能力协商/避让收口。
2. **实现选择**：复用现有 `ServerProviderUsageLimits`、`managed-snapshot.ts` 的 `applyUsageLimits`、`draft-store.ts` 的 `optionsByModel`（`instanceId:model`）与 Base UI `Dialog` / `Popover` / `SegmentedControl`；认证采用统一 CLI/URL 引导 + 一键重新检测（`refresh`），跨 Codex / Pi / ACP 通用且零协议耦合。
3. **多阶段状态**：
   - `AttemptUsage`：`unknown`（未回报）→ `partial`（仅回报部分维度，缺失项仍显式 `unknown`/`null`）→ `known`（Tokens 与 Cost 均已回报/有依据估算）；同一 `attemptId` 重复回报覆盖原值，绝不累加。
   - 认证状态：`unauthenticated` / `unknown` → 用户执行 CLI/URL 登录 → 触发单实例/全量 `refresh` → `authenticated`（失败保留真实诊断与原列表）。
4. **旧入口退役**：同切片删除 `host-program.ts` 单 Codex 硬编码装配、`driver-registry.ts` 中写死的 `editableCodexConfigSchema` 独占校验，以及 `workbench-settings.tsx:138,153` 的硬编码 `"pi"` 占位逻辑。

## 3. 切片与执行顺序

### S1：多驱动底座、统一认证引导与 Usage/Limits 后端（含已授权 4B 写测）
- **涉及包**：`packages/contracts`、`packages/provider-core`、`apps/server`
- **交付**：
  1. 解除 `host-program.ts` 单 Codex 注册硬编码（支持驱动列表装配），`GET /api/providers` 暴露 `drivers` 目录元信息，新增单实例刷新/认证引导支持，通用化 `EditableProviderConfig`；
  2. 新增 `AttemptUsage` 与 `GET /api/usage`（Run / Thread / 全局按 `attemptId` 去重聚合 + 各 Provider 账户级 `usageLimits`），完成 SQLite `v5 -> v6` 迁移；
  3. Codex 驱动补回 `account/rateLimits/read` 与 `thread/tokenUsage/updated`（必要时 `account/rateLimits/updated`），探测与运行期写入 `applyUsageLimits` 与 `AttemptUsage`；
  4. 按已授权 4B 范围增补确定性 Vitest 用例（多驱动注册与配置校验、Attempt 去重与缓存不重复加总及缺失标未知、Codex RateLimits/TokenUsage 协议回放）。

### S2：Usage 面板、多实例设置与三栏浮层同构 Story 设计（人工 UI 签字门禁）
- **涉及包**：`apps/desktop/src/components/workbench/`、`apps/desktop/src/features/`（仅生产组件与 Story）
- **交付**：按 `workloom-ui-design` 交付 Usage 弹窗/面板（Tokens/Cost 未知态 + Rate Limits 窗口与重置时间）、多实例增删/认证引导设置页、三栏模型浮层多驱动/不支持态/告警避让同构 Story（深浅双主题 × `1440×900` & `400×900`），待人工签字。

### S3：Desktop 真实接线、三栏模型浮层收口与 4A 实机验收
- **涉及包**：`apps/desktop`
- **交付**：签字后接入真实多实例增删/启停/认证刷新、左侧栏 `Usage` 弹窗实时读回、三栏模型浮层 `supportsSteer`/动态 `optionDescriptors` 不可用态与告警避让（D4）；由独立 Verifier 完成 L2 门禁与 4A 实页 + SQLite 读回验收。

## 4. 受影响用户旅程与 BDD 补盲锚点

1. **多实例配置与认证刷新**（关联 `J-SET-02`、`J-SET-04`、`J-PR-01`，缺独立多实例卡）：新增/启停自定义实例、触发认证引导与一键刷新后，设置页与模型选择器同步反映真实状态；未就绪实例不可发送。
2. **能力协商与不静默替换**（缺口）：切换至不支持某推理档位或不支持 `steer` 的模型/驱动时，UI 置灰标明不可用且不静默替换；后端 `resolveModel` 同样显式拒绝非法选项。
3. **选项记忆与告警避让**（缺口）：按 `instanceId:model` 记忆各模型选项；顶部存在权限/槽位/目标失效告警条时打开三栏浮层，不遮挡或截断告警条。
4. **Usage 按 Attempt 去重与账户级 Rate Limits**（缺口）：同一 Attempt 多次用量事件或重试不翻倍加总；`cacheIncludedInInput` 正确防重算；缺失费用/Token 显式标「未知」；Rate Limits 仅按 Provider 账户独立展示，不按 Thread 相加。
