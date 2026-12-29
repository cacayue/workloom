# Pi 驱动接入草稿计划（独立 Feature 待讨论）

状态：**草稿（Draft · 未建单、未定稿、不得作为实现依据）**
日期：2026-11-29
来源：从 [Issue #76](https://github.com/cacayue/workloom/issues/76) 剥离（原 P2 / T7），待 `#76` 的 T1–T6（`#77`–`#82`）抽象与核心闭环稳定后，再以独立 Feature Issue 展开细化与实施。
上游架构依据：[ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md) · [02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md) · 本地参考实现 `Reference/agent-runtimes/t3code/packages/provider-pi/` 与 `Reference/agent-runtimes/pi/`。

## 1. 目标与前置依赖

- **核心目标**：在 Workloom 既有统一抽象（`ProviderDriver` / `ProviderAdapter` / `optionDescriptors` / `PolicyResolver` / `HostInstructionBlock` / Canonical Events）之上接入 `pi --mode rpc`，实现 **桌面端 Composer 与 ConversationStream 零 `if (provider === "pi")` 特判**。
- **前置依赖**：必须等 [Issue #76](https://github.com/cacayue/workloom/issues/76) 下的关键抽象切片落地并稳定：
  - `#77`（T1 人机审批/提问闭环）
  - `#78`（T2 统一权限裁决与 `runtimePolicyEnforcement`）
  - `#79`（T3 `HostInstructionBlock` 可信宿主指令通道）
  - `#80` / `#81` / `#82`（T4–T6 SSE 实时流、思考链路与语义化工具归一化）

## 2. 初步映射边界（待后续流 1.2 逐项收敛）

| 抽象维度 | Workloom 通用契约 | Pi 预期映射 |
| --- | --- | --- |
| 运行进程与协议 | `ProviderAdapter` + `Effect.Scope` 子进程托管 | `pi --mode rpc` stdio JSON-RPC 客户端 |
| 权限档位与保护强度 | `supportedRuntimeModes` + `runtimePolicyEnforcement` | 仅声明 3 档 `approval-required / auto-accept-edits / full-access`；`enforcement: "client-boundary"`（扩展钩子拦截，不等同 Codex OS sandbox）；只读工作树槽位下由 `PolicyResolver` 启动前明确拒绝 |
| 推理档位选项 | `optionDescriptors`（`role: "reasoning"`） | 按模型能力投影 Pi `thinking` 档位（`id: "thinking"`），切档调用 `set_thinking_level` |
| 宿主指令注入 | `ProviderTurnInput.hostInstructions`（`<runtime_info>`） | 通过 Pi 扩展的 `systemPrompt` 钩子投递，不拼入用户消息历史 |
| 思考链路与工具调用 | `reasoning.updated` + `tool-normalizer` | `thinking_start/delta/end` → `reasoning.updated`；原生 `read / edit / write / bash / grep / find` → `ToolActionKind` |
| 会话生命周期 | `planSelectionTransition` + `applyModelSelection` / `resumeThread` | 会话内支持原地换模型（`set_model` + 重置 `thinking`），权限变化需重开会话（未决审批不跨重启） |

## 3. 留待后续详细讨论的未决问题（Open Questions）

1. **只读上下文与无项目对话**：Pi 不声明 `read-only` 档位；绑定 `WorktreeSlot.readonly = true` 时明确拒启，但“无项目通用对话”下 Pi 在 `~/.workloom/state/scratch` 是否直接允许使用 `auto-accept-edits` / `approval-required`？
2. **扩展脚本打包与注入策略**：参考 T3 `packages/provider-pi/src/server/mcpExtensionSource.ts` 的临时扩展注入机制，Workloom 如何在本机/打包环境中安全生成、校验与清理 Pi 权限/系统提示词扩展，且确保权限钩子覆盖所有写入与命令工具？
3. **原生历史回读与恢复一致性**：Pi 本地 session 文件（JSONL）在 `readThreadSnapshot` 中如何稳定映射回 `ProviderThreadSnapshot`（含思考链路、工具输出与 `providerTurnId` 归属），是否能满足 Workloom 的 `needsReconciliation` 关联键要求？
4. **高级能力首批范围**：Pi 原生支持 `steer`、`rollback`、`fork`、图片附件与 Turn Usage；独立 Feature 首版是否只做「文本对话 + 思考 + 工具 + 审批 + 取消/恢复」，把 `steer / rollback / fork / 附件` 拆为后续增量？
5. **自定义模型与多 Provider 凭据**：Pi 通过自身配置文件访问多模型厂商 API，Workloom 的 Provider 状态探测（`status` / `models` / `auth`）应展示哪些字段，缺凭据时如何引导？

## 4. 下一步

待 `#76` 的 T1–T6 稳定后，基于本草稿进入 `workloom-guide` 流 1.2（`grill-with-docs`）逐项收敛上述 5 个未决问题，再建独立 Feature Issue 与正式 `PLAN.md`。
