# #283 现状盘点、性能物理边界与隐式不变量反例账本

本文记录规划时点（基线 `origin/milestone/m1.5` @ `7fbc5121`）的第一手源码盘点、实测数据、T3 Code 对照结论以及已直接从源码证伪的 11 项隐式不变量反例。

## 1. 代码规模与生成冗余基线

统计口径：仓库内全部已跟踪 `*.ts` / `*.tsx` / `*.mts`（排除 `Reference/` 与 `SourceProject/`）：

| 类别 | 行数 | 全仓占比 | 关键观察 |
| --- | ---: | ---: | --- |
| `GENERATED`（`codex/_generated/*`） | 102,714 | 65.2% | `schema.gen.ts` 101,802 行 + `meta.gen.ts` 912 行 |
| `apps/desktop`（不含 Stories） | 18,414 | 11.7% | 遵循 ADR 0012，固定 4A 验证 |
| `apps/server`（非测试手写） | 10,210 | 6.5% | 其中 `providers/` 手写 ~3,170 行，`settings/` 213 行 |
| `TESTS` | 10,100 | 6.4% | 根依赖已装 `fast-check`，目前仅 `scripts/__tests__/` 使用 |
| `.agents` + `scripts` | 9,824 | 6.2% | 已在 `#277` 完成治理重构 |
| `STORIES` | 4,168 | 2.6% | 桌面 4A 观测基座 |
| `packages/contracts` + `packages/provider-core` | 2,100 | 1.3% | `provider-core` 仅 487 行且几乎全为接口类型，公共机制均锁死在 `codex/_internal/` |
| **合计** | **157,549** | **100%** | — |

Codex 协议生成面与实际消费面核对：

| 协议表（`meta.gen.ts`） | 生成方法数 | 手写实际消费数 | 消费率 |
| --- | ---: | ---: | ---: |
| `CLIENT_REQUEST_RESPONSES` | 103 | 10 | 9.7% |
| `SERVER_NOTIFICATION_PARAMS` | 80 | 11 | 13.8% |
| `SERVER_REQUEST_PARAMS` | 8 | 3（规划补至 5） | 37.5% |
| **合计** | **191** | **24–26** | **~13%** |

实际消费的 10 个客户端请求为：`account/read`、`initialize`、`model/list`、`thread/fork`、`thread/read`、`thread/resume`、`thread/start`、`turn/interrupt`、`turn/start`、`turn/steer`。且 `protocol.ts:196-230` 已原生具备未注册方法按 `unknown: true` 安全透传的能力。

## 2. 性能瓶颈拆解：真 100x 空间 vs 物理墙

| 路径 | 源码位置 | 根因与实测证据 | 可提速空间 |
| --- | --- | --- | --- |
| `settings.get` / `settings.update` | `apps/server/src/settings/settings-service.ts:10-22, 51-52, 89` | 每次读、写设置均在主响应路径内串行递归 `readdir + lstat` 统计 `worktrees/`、`attachments/`、`scratch/`；worktree 含 `node_modules` 时触发数万次系统调用 | **100x–1000x**（数秒 → `<5ms`） |
| Codex 探活超时与错误恢复 | `apps/server/src/providers/codex/_internal/launch.ts:63-86`、`status-probe.ts:30, 268-329` | 窄白名单丢弃 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY`/`SSL_CERT_FILE` 等导致 `account/read` 挂起 10s + 2s `forceKillAfter` + 额外重跑 `codex --version` = 12s+；本机补传代理后 2.045s 返回 `ready` 并发现 8 个模型 | **60x 错误诊断提速**（12s → `<200ms`） |
| 重复冷启（探活 / 首消息 / 读历史） | `status-probe.ts:268-321`、`codex-adapter.ts:285-292`、`provider-registry.ts:104-116` | 探活起进程后立即销毁；首消息与每次 `readHistory` 均重新 spawn + `initialize` | **~100x 热路径提速**（~2,000ms → 10–20ms） |
| 全量实例重建 | `apps/server/src/providers/provider-registry.ts:131-137` | 每次调用均加全局锁对全量配置做 `isDeepStrictEqual`，修改任一无关字段即销毁旧 `Scope` 并重建所有实例 | **$O(N) \to O(1)$** |
| Server 冷加载与 `tsc` | `codex/_generated/schema.gen.ts`（101,802 行）、`apps/server/dist/.tsbuildinfo`（3.26 MB） | 模块加载需初始化全量 191 个方法的效果 Schema 图 | **预计 5x–20x 级编译与冷启缩减**（Phase 0 实测） |
| **物理墙（不可压缩）** | 首次联网 `account/read` / `model/list` | 本机实测外网 OpenAI API RTT ~1.8s，属物理网络延迟下限 | 单次外网 RTT 不可 100x，通过并发发现 + 快照缓存使感知延迟趋近 `0ms` |

## 3. 已证伪隐式不变量反例账本（CE-1 至 CE-11）

以下每一条均直接来自当前源码静态核对或本机实测，构成 Phase 1 必须清零的确定性反例集合：

| 编号 | 隐式不变量 | 违约源码位置 | 最小复现反例与后果 |
| --- | --- | --- | --- |
| **CE-1** | 设置保存保留磁盘未知字段（前向兼容） | `apps/server/src/settings/server-settings.ts:27-48`、`settings-service.ts:68, 88` | 磁盘含 `{ futureFlag: true }`，调用 `update({ workbench: { theme: "dark" } })` → 整文件仅回写当前已知投影，`futureFlag` 永久丢失 |
| **CE-2** | `get()` 脱敏快照回写不破坏未修改秘密 | `apps/server/src/settings/settings-service.ts:47-48, 68` | `get()` 把 `textGenerators.*.apiKey` 抹成 `""`、删除 `secretProviders.*.config`；回传快照执行 `update()` 时直接覆盖清空磁盘真实密钥与配置 |
| **CE-3** | `update(patch)` 不原地污染调用方入参且不回泄明文 | `apps/server/src/settings/settings-service.ts:70-84` | `patch.providerInstances[id].environment` 经浅拷贝共享引用，`env.value = old.value` 直接把磁盘明文秘密写回调用方入参对象 |
| **CE-4** | `TurnRegistry` 取消后不留僵尸活跃轮次 | `apps/server/src/providers/codex/_internal/turn-registry.ts:61-70, 107-113` | `beginStart(t1)` → 提前通知触发 `resolve(threadA, "turn-1")` 写入 `turnsById` → `turn/start` 失败执行 `cancelStart(t1)` → 仅清 `pendingByThreadId`，`"turn-1"` 永久滞留 `turnsById` |
| **CE-5** | `TurnRegistry` 单票仅绑单轮且严禁跨线程串台 | `apps/server/src/providers/codex/_internal/turn-registry.ts:32, 57-70, 92-105` | ① `beginStart(t1)` 在途时收到旧轮 `"turn-0"` 通知，`resolveSync` 错绑给 `t1` 且未消费 `pending`，随后 `completeStart(t1, "turn-1")` 再写入 `"turn-1"` 造成一票双活；② `turnsById` 仅按 `providerTurnId` 索引，未校验 `providerThreadId`，按线程自增 ID 的驱动会跨线程串台 |
| **CE-6** | `ManagedSnapshot` 鉴权态合法且显式 `refresh` 满足线性一致 | `apps/server/src/providers/codex/_internal/managed-snapshot.ts:153-160, 227-230` | ① `current.auth` 为 `{ status: "unknown" }` 时，`applyUsageLimits({ authLabel: "Plus" })` 拼出非法态 `{ status: "unknown", label: "Plus" }`；② 首检在途时用户完成登录并点击 `refresh()`，因 `awaitingFirstCheck` 仍为 `true`，直接返回正在失败的 `ensureFirstCheck` 缓存而非重探 |
| **CE-7** | 子进程环境继承代理/TLS 且无大小写重复键 | `apps/server/src/providers/codex/_internal/launch.ts:63-86` | ① 宿主有 `https_proxy`/`SSL_CERT_FILE` → 被 20 键白名单丢弃 → `account/read` 10s 超时；② 宿主有小写 `codex_home=/a` 且 `settings.homePath="/b"` → 输出同时包含 `codex_home` 与 `CODEX_HOME` |
| **CE-8** | 启动参数分词器保留空引号并拒绝未闭合引号 | `apps/server/src/providers/codex/_internal/launch.ts:15-61` | `tokenizeLaunchArgs('--flag ""')` 返回 `["--flag"]`（静默吞掉空参数）；`tokenizeLaunchArgs('"unclosed')` 静默截断不报错；单引号外反斜杠一律转义破坏 Windows 路径 |
| **CE-9** | 同名自定义模型不抹除探测出的模型能力 | `apps/server/src/providers/codex/_internal/managed-snapshot.ts:24-61` | `discovered` 含带 `reasoning`/`serviceTier` 能力的 `gpt-5`，用户配置 `{ slug: "gpt-5", name: "主力" }` → 整对象覆写导致 `capabilities` 变 `null`、`isDefault` 丢失，发请求触发 `Runtime:ModelUnavailable` |
| **CE-10** | 客户端所有 RPC 有界终止，且选项等价对顺序不敏感 | `apps/server/src/providers/codex/_internal/rpc-requests.ts:89-93`、`codex-adapter.ts:269-270` | ① 仅 4 个方法有 30s 超时，`account/read`、`model/list`、`thread/read`、`thread/fork`、`turn/interrupt`、`turn/steer` 在客户端层无超时保护；② `JSON.stringify(options)` 导致顺序不同的同义选项被误判为变更 |
| **CE-11** | 图片路由契约前后端一致，支持透明降级 | `apps/desktop/src/features/thread/attachment-client.ts:12-14`、`apps/server/src/runtime/attachment-store.ts:7, 62-66` | 前端按 `image/*` 全量走图片通道，服务端仅白名单放行 PNG/JPEG/WebP/GIF + 魔数校验，AVIF/HEIC/SVG 直接报 `415` 而非降级普通文件 |

## 4. T3 Code 参考对照摘要（本地 `Reference/agent-runtimes/t3code`）

1. **环境管理**：`mergeProviderInstanceEnvironment` 从完整 `process.env` 出发，仅剥离 AppImage 挂载污染并按大小写去重叠加实例变量；探活只加 `MISE_OFFLINE=1`；仅需强隔离的驱动采用“全量复制 + 黑名单删键 + `extendEnv: false`”，绝不用窄白名单。
2. **分层探活**：总预算 20s，主路径 `account/read` 串行最前，旁路发现（`model/list`/`skills`/`rateLimits`）共享比外层早 250ms 的内层截止时间并各自降级，保留 `stderrExcerpt` 与阶段上下文。
3. **模型合并与附件契约**：同名自定义项两阶段合并仅覆写显示名保留探测能力；`contracts` 导出唯一受支持视觉图片 MIME 集合，非支持图在前端自动降级为 `file` 通道。
