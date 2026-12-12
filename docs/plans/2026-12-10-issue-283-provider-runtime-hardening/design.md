# #283 Unix 深模块架构设计、属性测试与形式化验证蓝图

本文定义 `#283` 的目标模块边界、关键状态机重设计、P1–P8 属性测试规约、三阶形式化验证方案及开发前四项检查完整答案。

## 1. 目标架构分层（Unix 机制与策略分离）

核心判准：后续在 M1.6 接入 Pi（`--mode rpc`）与 Antigravity（ACP JSON-RPC over stdio）时，新驱动**只写协议翻译与少量策略声明**，零重复实现环境合并、JSONL 拆包、stderr 诊断、分层探活、快照锁或回合注册表。

```text
packages/contracts/                      # 单一真值源（纯类型 + 共享常量 + 校验 Schema）
  ├─ attachments/                        # 唯一 SUPPORTED_IMAGE_MIME_TYPES（前后端共用）
  ├─ provider/                           # ServerProviderAuth 判别联合（label 仅限 authenticated）
  └─ settings/                           # 已知字段 Schema + 未知字段保留约定

packages/provider-core/                  # 公共深模块（零驱动业务语义）
  ├─ env/        buildProcessEnvironment(base, instance, policy), parseLaunchArgs()
  ├─ process/    StdioJsonlProcess, StderrTail, RpcRequestTable, WarmProcessLease
  ├─ probe/      runLayeredProbe()（外长内短预算 + 阶段错误保留 + 旁路降级）
  ├─ snapshot/   makeManagedProviderSnapshot(), mergeProviderModels()
  └─ session/    TurnRegistry, SessionEventBus, canonicalizeSelectionOptions()

apps/server/src/providers/               # 薄协议翻译层与增量注册表
  ├─ provider-registry.ts                # 按 instanceId 增量 diff 更新，非全局 Scope 重建
  ├─ codex/                              # Codex 协议翻译 + 消费集裁剪生成脚本 + CODEX_HOME 策略
  ├─ (M1.6) pi/                          # 复用 provider-core，仅实现 pi --mode rpc 协议翻译
  └─ (M1.6) antigravity/                 # 复用 provider-core，声明 auth 黑名单剥离 + ACP 协议翻译
```

## 2. 关键模块与状态机重设计

### 2.1 进程环境与启动参数（`provider-core/env`）

- **机制**：`buildProcessEnvironment(baseEnv, instanceEnv, policy)` 以完整宿主 `process.env` 为基底 → 剥离通用宿主运行时污染（AppImage 挂载段与显式 Host 私有键）+ `policy.stripKeys`（大小写无关）→ 按大小写规范键覆盖叠加 `instanceEnv` 与 `policy.inject`（如展开后的 `CODEX_HOME`）。
- **策略**：Codex / Pi 默认 `stripKeys: []`、`extendEnv: true`；未来需要凭证隔离的驱动仅声明 `stripKeys` 并设 `extendEnv: false`，彻底杜绝窄白名单。
- **参数解析**：支持保留空引号参数（`hasToken` 标志位替代 `current.length > 0`），对未闭合引号与悬空转义返回显式错误；新配置接口优先透传结构化 `argv: readonly string[]`。

### 2.2 设置存储透镜与异步容量统计（`apps/server/src/settings/`）

- **读写热路径提速 100x**：从 `settings.get()` / `settings.update()` 移除同步递归 `size()`；新增独立 `settings.storageStats()` 接口并配短 TTL 缓存 + 并发统计（跳过可忽略或受限目录深度保护）。
- **未知字段与秘密守恒**：
  - `loadServerSettings` 返回 `{ rawDocument, settings, diagnostics, corrupt }`，分离磁盘原始 JSON 对象与运行时投影；
  - `update(patch)` 在**深拷贝**的 `rawDocument` 上仅写回本次校验通过的已知路径，未触及路径与未知顶层/`workbench` 键原样保留；
  - 为 `providerInstances.*.environment`、`textGenerators.*.apiKey` 与 `secretProviders.*.config` 统一实施“脱敏哨兵回填 + 禁止原地修改入参 `patch`”。

### 2.3 `TurnRegistry` 复合键与互斥状态机（`provider-core/session`）

- 索引键改为复合键 `TurnKey = `${providerThreadId}\0${providerTurnId}``，彻底消除多驱动跨线程 ID 碰撞。
- 每个 `providerThreadId` 的在途槽位与已解析映射建立显式绑定关系：
  - `beginStart(ctx)` 创建唯一 `ticket`（附带 `claimedTurnIds: Set<ProviderTurnId>`）；
  - 若 `resolve` 在 `pending` 期间先于 RPC 返回认领了 `providerTurnId`，将其记入 `ticket.claimedTurnIds` 并限制单票仅允许认领一个未知 `providerTurnId`；
  - `cancelStart(ticket)` 原子清除 `pendingByThreadId` **及** `ticket.claimedTurnIds` 在 `turnsById` 中的残留条目，杜绝取消泄漏；
  - `completeStart(ticket, turnId)` 若与先前错绑的不同，按 RPC 权威返回修正映射并清理错绑条目。

### 2.4 `ManagedSnapshot` 线性一致刷新与合法鉴权态（`provider-core/snapshot`）

- `applyUsageLimits` 仅在 `current.auth.status === "authenticated"` 时更新 `auth.label`，从类型与运行时双重禁止为 `unknown` / `unauthenticated` 拼接 `label`。
- 刷新状态机改用单调递增 `generation` 计数器：
  - `ensureFirstCheck` 缓存首检结果；
  - 显式 `refresh()` 记录调用时的代际 `targetGen = currentGen + 1`，若当前有早于该调用启动的探活在途，等待其结束后再发起新一轮探活，确保返回结果严格反映调用时刻之后的状态（满足线性一致性）。
- `mergeProviderModels` 改为两阶段合并：先用同名自定义项**按明确提供字段局部覆盖**探测模型（未提供 `capabilities` 时完整保留探测能力与 `isDefault`），再追加新 `slug`。

### 2.5 分层探活、有界 RPC 与 Warm Process Lease（`provider-core/probe` & `process`）

- **分层探活 `runLayeredProbe`**：外层总预算 `20s`（可由环境变量覆盖）；步骤按 `spawn → initialize → auth` 串行，认证通过后并发执行旁路发现（`model/list` 等）并共享 `deadline - 250ms` 截止时间，任一旁路失败仅降级 `warning` 不连坐作废账号态；每阶段错误强制保留 `stage`、`exitCode`、`stderrExcerpt` 与原始 `cause`。若 `initialize` 已成功取得版本，后续阶段失败直接复用该版本，绝不重复 spawn `--version`。
- **有界 RPC**：`RpcRequestTable.request` 所有方法默认受统一可配超时约束（不再只保护 4 个硬编码方法），超时必释放 `pendingRequests` 条目。
- **Warm Process Lease**：为同 `(instanceId, cwd, policyHash)` 维护轻量空闲进程租约（默认空闲 TTL 30–60s，Scope 关闭时确定性回收），探活、首轮会话与 `readHistory` 复用已握手进程，压平重复冷启延迟。
- **生成代码裁剪**：`apps/server/src/providers/codex/script/generate.ts` 增加 `--methods` / 消费清单配置，只发射清单内方法及其可达依赖类型，其余未声明方法继续由 `protocol.ts` 的 `unknown: true` 分支安全透传。

## 3. 属性测试规约（P1–P8，4B 授权后实施）

严格遵守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)：以下测试仅位于 `packages/provider-core`、`packages/contracts`、`apps/server`，绝不触碰 `apps/desktop`。

| 编号 | 目标模块 | 覆盖反例 | `fast-check` 代数性质 / 状态机模型 |
| --- | --- | --- | --- |
| **P1** | `provider-core/env` | CE-7 | 任意 `(hostEnv, instanceEnv, stripKeys, homePath)`：非黑名单键全保留；黑名单大小写无关必剔除；输出无大小写冲突重复键；覆盖优先级 `homePath > instanceEnv > hostEnv` |
| **P2** | `provider-core/env` | CE-8 | 任意 `argv: string[]`（含 `""`、空格、单双引号、反斜杠）满足 `parse(quote(argv)) === Ok(argv)`；任意未闭合引号输入必返 `Err` |
| **P3** | `apps/server/settings` | CE-1, CE-2, CE-3 | 透镜律：任意含未知键的磁盘 JSON 与合法 `patch`，未触及路径与未知键恒等保留；`get()` 输出不含明文秘密；经 `get()` 回传仅改无关字段的 `update()` 保持磁盘全部秘密守恒且入参 `patch` 零原地突变 |
| **P4** | `provider-core/snapshot` | CE-6, CE-9 | 任意 `(discovered, custom)`：同名改名不丢失 `capabilities`/`isDefault`，输出 `slug` 严格唯一；任意 `auth × usageLimits` 更新永不产生非法判别联合 |
| **P5** | `packages/contracts` + `apps/server/runtime` | CE-11 | 任意 `(mime, bytes)`：前后端受支持视觉图片分类一致，非支持图片稳定降级普通文件通道无误拒 `415` |
| **P6** | `provider-core/process` | 传输分帧边界 | 任意帧序列与任意随机字节/字符切分点（含 `\r\n` 跨 chunk），`JsonlReader` 输出与整包输入严格等价；单行超 `maxBytes` 必报错且清空剩余缓冲 |
| **P7** | `provider-core/session` | CE-4, CE-5 | `fc.commands` 随机交错 `beginStart/completeStart/cancelStart/resolve/finish` 多线程命令序列，每步与最小参考模型等价（零取消残留、零一票双活、零跨线程串台） |
| **P8** | `provider-core/session` + `process` | CE-10 | 任意置换 `selection.options` 顺序与对象键序，`planSelectionTransition(x, permute(x)) === "unchanged"`；任意 RPC 方法在无响应时于截止时间前确定性超时并归零 `pendingRequests` |

**变异门禁**：P1–P8 落地后，对关键修改文件运行 `pnpm metrics:mutate`，确认上述每个历史缺陷对应的变异体均被属性测试收缩反例杀死。

## 4. 三阶形式化验证梯队

1. **Tier 1 · 类型构造即证明**：用 TypeScript 严格判别联合与复合品牌键编码 `ServerProviderAuth`、`TurnSlot` 与 `RpcTimeout` 契约，在编译期阻断非法状态构造。
2. **Tier 2 · 轻量 TLA+ / TLC 模型检验（`packages/provider-core/specs/`）**：
   - `ClientTermination.tla`：检验并发 `request`、`handleResponse`、`stdout EOF`、`stdin EPIPE`、`Scope close` 下的 *Safety*（首因不可变、幂等终止）与 *Liveness*（所有已注册请求最终结算，`pendingRequests` 归空）。
   - `ManagedSnapshot.tla`：检验并发 `ensureFirstCheck`、`refresh`、`applyUsageLimits`、`close` 下的线性一致性与订阅流有界终止。
   - `SettingsPersistence.tla`：检验并发 `update` 与崩溃点（写临时文件中断、rename 前中断）下的原子性、未知字段守恒与秘密守恒。
3. **Tier 3 · 属性测试 + 变异测试**：由 P1–P8 与 `pnpm metrics:mutate` 弥合抽象规约与真实 TypeScript 实现间的语义鸿沟。

## 5. 开发前四项检查

### 1. 模块归属与过载文件处置

- 共享运行时机制统一归属 `packages/provider-core` 并经 `src/index.ts` 重导出；图片 MIME 真值源归属 `packages/contracts`；设置透镜归属 `apps/server/src/settings/`。
- `status-probe.ts`（331 行）、`app-server-client.ts`（335 行）、`codex-adapter.ts`（311 行）、`runtime-requests.ts`（308 行）在 Phase 2 通过机制下沉大幅减薄，绝不向原文件塞入多驱动分支。

### 2. 实现四选一（复用 / 扩展 / 外部适配 / 自建）

- **底层传输与快照**：复用并提纯本仓已有且经 T3 Code 验证的 Effect 实现（`stdio-transport`、`managed-snapshot`、`turn-registry`），不引入第三方重型 RPC 框架。
- **属性测试**：复用根仓既有 `fast-check` 与 Vitest 配置。
- **形式化校验**：采用外部工具 TLA+ / TLC 仅作为离线开发期规约校验，零运行时耦合，随时可独立运行或退出。

### 3. 多阶段互斥状态机

| 状态机 | 判别字段 | 允许转换 | 显式拒绝的非法转换 |
| --- | --- | --- | --- |
| `TurnSlot`（每线程） | `kind: "idle" \| "starting" \| "active"` | `idle → starting → active → idle`；`starting → idle`（取消并回收认领） | 禁止 `starting` 状态下重复 `beginStart`；禁止一票认领多个 `turnId`；禁止取消后保留 `active` |
| `ClientTermination` | `terminated: Option<Error>` | `None → Some(firstError)`（原子、幂等） | 禁止二次覆写首因错误；禁止终止后接受新 `outgoing` 或遗留未结算 `pending` |
| `SnapshotRefresh` | `generation: number` + `closed: boolean` | `gen_k → gen_{k+1}`；`open → closed` | 禁止 `refresh()` 复用早于自身触发的过期探活；禁止非 `authenticated` 写入 `label` |

### 4. 旧入口退役与回退条件

- **同切片直接退役**：
  - `buildCodexProcessEnv` 20 键窄白名单；
  - `status-probe.ts` 重复 `probeModelSchema`/`decodeAccount` 及失败后重跑 `codex --version`；
  - `settings-service.ts` 读写热路径内联递归 `size()`；
  - `codex/_internal/` 下沉后的旧通用实现副本（`stdio.ts`、`stdio-transport.ts`、`rpc-requests.ts`、`managed-snapshot.ts`、`turn-registry.ts`）。
- **暂留兼容边界与撤旧条件**：
  - `CodexSettings.launchArgs` 自由字符串字段暂保留解析兼容，待 M1.6 多驱动配置统一提供结构化 `argv: string[]` 表单并通过设置迁移后，由 M1.6 对应切片责任人撤除字符串分词入口；
  - `WarmProcessLease` 提供环境开关（如 `WORKLOOM_DISABLE_WARM_POOL=1`）作为紧急回退通道；连续一个里程碑实机运行无僵尸进程或状态串台告警后移除回退开关。
