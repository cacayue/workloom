---
type: dev-plan
issue: 283
related_issues: []
milestone: M1.5
track: foundation
status: active
code_status: implemented
verify_status: automated-passed-pending-4a
prs: []
created_at: 2026-12-10
updated_at: 2026-12-10
---

# #283 Provider 运行时深模块重构、100x 局部提速、生成代码瘦身与不变量验证

## 目标边界与授权

- **合同入口**：[Issue #283](https://github.com/cacayue/workloom/issues/283) · 本地工作项 [provider-runtime-hardening.md](../../work/provider-runtime-hardening.md)（Milestone: `M1.5` / Feature: `F5: provider-runtime-hardening` / `track:foundation` / `type:refactor`）。
- **核心目标**：以“提速 100 倍、不破功能删半代码、历史 Bug 全转属性测试、隐式不变量证伪或形式化证明”四项极限约束为杠杆，沿 Unix 设计哲学彻底重构 Workloom Provider 与 Host 设置/运行时底座：
  1. **诚实 100x 提速**：消除可压缩 10x–1000x 的架构级本地浪费（`settings` 同步递归全盘扫描、Codex 探活 10s 假超时与重复冷启、`ProviderRegistry` 全量重建、101k 行生成 Schema 冷加载），并显式标注外部 API RTT 物理墙（~1.8s，通过并发与缓存消除感知阻塞）。
  2. **双轨 50% 瘦身**：轨道 A 按实际消费方法集裁剪 `codex/_generated/schema.gen.ts`（净减全仓 `>55%` LOC）；轨道 B 将通用运行时机制下沉 `packages/provider-core` 深模块，收敛手写重复并为 M1.6 Pi / Antigravity 接入消灭跨驱动复制膨胀。
  3. **不变量证伪与清零**：修复已从现行源码直接构造出最小反例的 **11 项隐式不变量违约（CE-1 至 CE-11）**，并在高并发/持久化边界建立三阶证明梯队（类型防错 + 3 份轻量 TLA+/TLC 模型检验 + `fast-check` 属性与变异测试）。
- **本轮授权**：仅在独立 Worktree 完成里程碑补充、本地与远端 Issue 绑定及重构计划工作包落盘，并通过 `pnpm pm:check` 与 `pnpm run check:fast`。**源码修改、4B 属性测试写入、提交、推送与 PR 合入均须计划审定后按阶段分别授权。**
- **测试边界红线**：严格遵守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 与[测试编写边界](../../handbook/standards/engineering-and-writing.md#测试编写边界)。属性测试与变异测试仅落在 `packages/provider-core`、`packages/contracts`、`apps/server` 确定性核心边界，**不向 `apps/desktop` 写入任何自动化断言或测试文件**；桌面验证固定走 4A。
- **不包含项**：本单不直接实现 M1.6 的 Pi / Antigravity 业务协议翻译与前端多驱动 UI（仅铺好共享底座）；不放松 HTTP 回环守卫、工作区路径守卫与附件字节魔数校验等真实安全边界。

## 设计与分析索引

- 现状盘点、性能物理边界、LOC 分布与 **CE-1 至 CE-11** 源码反例账本：[analysis.md](analysis.md)
- Unix 深模块分层、目标契约、状态机修正、**P1–P8** 属性测试与三阶形式化验证蓝图：[design.md](design.md)

## 开发前检查

完整四项检查答案见 [design.md](design.md#5-开发前四项检查)，此处列关键裁决：

1. **归属**：通用进程环境、Stdio JSONL 传输、分层探活、Warm Process Lease、受管快照与回合注册表归属 `packages/provider-core/src/{env,process,probe,snapshot,session}/`；受支持视觉图片 MIME 唯一真值源归属 `packages/contracts`；`apps/server/src/providers/codex/` 退化为薄协议翻译层。触及超 300–400 行文件（`status-probe.ts` 331 行、`app-server-client.ts` 335 行、`codex-adapter.ts` 311 行、`runtime-requests.ts` 308 行）时以**抽离下沉**为主，不向原文件堆叠分支。
2. **实现选择**：进程传输、环境合并、分层探活与快照状态机采用**从既有 `codex/_internal/` 提纯复用 + 对齐 T3 Code 策略**（不引入重型 RPC 框架）；属性测试复用根仓已安装的 `fast-check`；轻量形式化校验采用独立 TLA+ 规约 + TLC 离线模型检验（无运行时依赖、零退出成本）。
3. **多阶段状态**：显式收敛三处互斥状态机——① `TurnRegistry` 改为复合键 `(providerThreadId, providerTurnId)` 与互斥槽位 `Idle | Starting | Active | Terminated`；② `ManagedSnapshot` 改为带代际号（generation）的线性一致刷新 + 仅 `authenticated` 变体携带 `label`；③ `ClientTermination` 保持首因锁定与幂等结算，所有客户端 RPC 强制有界截止时间。
4. **旧入口退役**：同切片删除 `buildCodexProcessEnv` 窄白名单、`status-probe.ts` 双重 schema 解码与失败重跑 `--version`、`settings-service.ts` 读写热路径内联递归 `size()`、`codex/_internal/{stdio,stdio-transport,rpc-requests,managed-snapshot,turn-registry}.ts` 旧副本（改从 `@workloom/provider-core` 导入）。仅 `launchArgs` 字符串解析在迁移至结构化 `argv` 前保留兼容边界，并设明确观察与撤除判据（见 [design.md](design.md#4-旧入口退役与回退条件)）。

## 实施步骤

计划审定并获阶段授权后，按 4 个可回退垂直阶段推进；每阶段前后跑同组基线门禁：

- **Phase 0 · 基线采集与反例冻结（只读，零业务改动）**
  - 在目标工作树采集重构前基线：① `settings.get` / `settings.update`（含大目录 worktree 场景）延迟；② Codex 冷/热探活、失败探活与 `readHistory` 延迟；③ `pnpm --filter @workloom/server run typecheck` 耗时与全仓/手写 LOC 统计；④ 对受影响目录运行 `pnpm metrics:crap` 与 `pnpm metrics:dry`。
  - 冻结 [analysis.md](analysis.md#3-已证伪隐式不变量反例账本ce-1-至-ce-11) 中 CE-1 至 CE-11 最小复现用例作为后续验收输入。
- **Phase 1 · P0 反例清零与局部 100x 瓶颈拆除（Track B 切片 1）**
  - `apps/server/src/settings/`：将目录字节统计拆出 `get()`/`update()` 热路径改为独立懒查询 + TTL 缓存；分离磁盘原文与运行时投影保留未知字段；补全 `textGenerators.*.apiKey` 与 `secretProviders.*.config` 秘密守恒，消除原地改写调用方 `patch`（修 CE-1、CE-2、CE-3）。
  - `apps/server/src/providers/codex/_internal/launch.ts` & `status-probe.ts`：对齐 T3 Code 改为“基底全量继承 + 定向剥离 + 大小写归一化覆盖”；修复 `tokenizeLaunchArgs` 空参数与未闭合引号校验；分离 `spawn`/`initialize`/`account/read`/`model/list` 阶段诊断与外长内短预算，保留已成功的 `initialize` 版本不再重复起 `--version`（修 CE-7、CE-8）。
  - `turn-registry.ts`、`managed-snapshot.ts`、`rpc-requests.ts`、`codex-adapter.ts`、`attachment-store.ts`：修复取消泄漏/双活/跨线程串台、非法 `auth.label` 与过期刷新缓存、同名模型清空能力、RPC 缺默认超时、选项顺序敏感及前后端图片 MIME 漂移（修 CE-4、CE-5、CE-6、CE-9、CE-10、CE-11）。
  - 门禁：`pnpm run check:fast`、实机 Codex 探活回归、`settings` 读写延迟实测 `<5ms`。
- **Phase 2 · 双轨 50% 瘦身、`provider-core` 深模块下沉与 Warm Process Lease（Track B 切片 2）**
  - **轨道 A（生成裁剪）**：改造 `apps/server/src/providers/codex/script/generate.ts`，引入声明式消费方法清单（仅生成实际使用的 ~24 个方法及其可达类型），其余方法走既有 `unknown: true` 兜底；重新生成 `schema.gen.ts` 与 `meta.gen.ts`，同步删除 `status-probe.ts` 重复解码。
  - **轨道 B（深模块下沉）**：将 `env`、`StdioJsonlTransport`、`LayeredProbe`、`ManagedSnapshot`、`TurnRegistry` 提纯下沉至 `packages/provider-core` 并在 `src/index.ts` 集中重导出；Codex 驱动切换为薄协议翻译层，同步清理 `transcript.ts` / `notifications.ts` 重复项映射并对齐 `imageView` / `imageGeneration` 及网络审批上下文。
  - **进程复用与增量注册表**：落地 `WarmProcessLease`（空闲 TTL 进程池，支持探活、首轮会话与 `readHistory` 复用已握手进程）及按 `instanceId` 增量更新的 `ProviderRegistry`。
  - 门禁：`pnpm metrics:crap`（目标函数 `CRAP < 10`）、`pnpm metrics:dry`、`pnpm run check:knip`、`pnpm run check && pnpm test`、桌面 4A 实页回归。
- **Phase 3 · 4B 属性测试、变异门禁与轻量形式化证明（获明确 4B 写测授权后执行）**
  - 依据本轮明确授予的 4B 测试权限，在 `packages/provider-core`、`packages/contracts`、`apps/server` 新增 **P1–P8** `fast-check` 属性测试与 `fc.commands` 有状态模型测试（同步评估并经人工确认更新 `codex-adapter.lifecycle.test.ts` 中 `extendEnv: false` 契约断言，不擅改既有测试）。
  - 对关键修复文件运行 `pnpm metrics:mutate`，核验历史 bug 对应变异体均被属性测试收缩反例杀死。
  - 在 `packages/provider-core/specs/` 落盘 3 份轻量 TLA+ 规约（`ClientTermination.tla`、`ManagedSnapshot.tla`、`SettingsPersistence.tla`）并运行 TLC 检验安全与活性属性零反例。
  - 门禁：`pnpm run check && pnpm test`、变异报告、TLC 检验日志、4A 人工验收签字。

## 验收与坐标

- **工作树坐标**：分支 `refactor/issue-283-provider-runtime-hardening`，基线 `origin/milestone/m1.5`（`7fbc5121`），工作树路径 `/home/cacayue/.t3/worktrees/MyAgent/refactor-issue-283-prov-912d599feaca86de`。
- **本轮计划校验**：`pnpm flow`、`pnpm pm:scan | pnpm pm:check`、`pnpm run check:fast`。
- **终态量化验收门禁**：
  1. `settings.get` / `settings.update` 在大目录 worktree 下稳定 `<5ms`（较原同步递归扫描提速 100x+）；Codex 热探活/读历史/首消息握手 `10–20ms` 级；
  2. 全仓 TypeScript LOC 因生成层裁剪净减 `>55%`，Provider 域手写冗余收敛且目标函数 `CRAP < 10`、DRY 克隆归零；
  3. CE-1 至 CE-11 全部清零，P1–P8 属性测试与 `pnpm metrics:mutate` 核验通过（`apps/desktop` 零测试文件新增）；
  4. 3 份核心状态机 TLA+ 规约 TLC 模型检验零反例；
  5. `pnpm run check && pnpm test` 与桌面 4A 实页验收全绿。
- **本轮实测收口状态**：Phase 0–3 生产代码开发（`codex/gpt-6.2-astra`）与 4B 测试/属性测试/变异/有界模型检验（`antigravity/gemini-4-hydrogen`）均已在工作树完成，全仓 `pnpm run check && pnpm test`（38 文件 / 271 测试）全绿；完整量化实测对比已登记至 [provider-runtime-hardening.md](../../work/provider-runtime-hardening.md#验收证据)。
- **待人工确认项**：
  1. 桌面 4A 实页验收（设置页读写与项目运行模式过滤、非支持图片降级文件上传、真实 Codex 会话与热复用）；
  2. 是否授权对当前工作树按语义拆分提交、推送并创建合入 `milestone/m1.5` 的 PR（使用 `Refs #283`）。
