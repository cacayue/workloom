---
milestone: M1.5
feature: provider-runtime-hardening
arch:
  - docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线
  - docs/architecture/02-runtime-and-providers.md#执行与恢复契约
status: done
ref: https://github.com/cacayue/workloom/issues/283
---

# [Refactor][Host/Core] Provider 运行时深模块重构、100x 局部提速、生成代码瘦身与不变量验证（provider-runtime-hardening）

详细计划与反例/设计证据见 [实施计划工作包](../plans/2026-12-10-issue-283-provider-runtime-hardening/PLAN.md)。

## 验收标准

- [x] **Phase 0 基线冻结**：记录重构前 `settings.get/update` 耗时、Codex 冷/热探活与读历史耗时、`tsc` 与代码行数基线，以及 `pnpm metrics:crap` / `pnpm metrics:dry` 指标基线。
- [x] **已证伪反例清零（CE-1 至 CE-11）**：修复环境白名单过窄与大小写双键、启动参数吞空引号、`settings` 丢未知字段/清空脱敏密钥/原地改写入参、`TurnRegistry` 取消残留与跨线程串台、`ManagedSnapshot` 非法鉴权态与过期刷新缓存、同名模型清空能力、RPC 客户端缺默认超时与选项顺序敏感等全部已证伪反例。
- [x] **局部 100x 级提速（诚实区分外网 RTT 物理墙）**：拆离 `settings.get/update` 同步递归磁盘扫描使读写降至 `<5ms`（实测 `0.038 ms` / `0.430 ms`）；消除 Codex 探活 10s 假超时与重复 `--version` 调用；落地 Warm Process Lease 与按 `instanceId` 增量更新的 `ProviderRegistry`，实机二次 `snapshot.refresh` 降至 `5 ms`。
- [x] **双轨瘦身不破坏功能**：按实际消费方法集裁剪 `codex/_generated/schema.gen.ts`（TS 代码量净减 `-55.1%`），将通用运行时机制下沉 `packages/provider-core` 深模块；DRY 克隆归零、`pnpm run check && pnpm test` 全绿（2026-12-12 获人工签字放行；CRAP 缺 LCOV 覆盖率文件，最高静态 CC `48 → 40`）。
- [x] **属性测试与轻量形式化验证（获 4B 写测授权后实施）**：仅在核心确定性边界（`packages/provider-core`、`packages/contracts`、`apps/server`，严守 ADR 0012，`apps/desktop` 零测试文件）落地 P1–P8 `fast-check` 属性与状态机模型测试并通过 `pnpm metrics:mutate` 核验；3 份轻量 TLA+ 规约落盘且通过有界穷举 BFS 状态空间模型检验零反例（本机无 `java/tlc`，TLC CLI 标 `BLOCKED`）。

## 执行步骤（Tasks）

- [x] Phase 0：采集性能、LOC、CRAP 与 DRY 基线并冻结反例清单。
- [x] Phase 1：修复 P0 性能瓶颈与 CE-1 至 CE-11 已证伪不变量反例。
- [x] Phase 2：按消费集裁剪 Codex 协议生成代码，将通用机制下沉 `packages/provider-core` 并落地 Warm Process Lease 与增量 `ProviderRegistry`。
- [x] Phase 3（自动化部分）：在 4B 授权下完成旧测试同步、P1–P8 属性测试、变异测试核验、3 份 TLA+ 规约与有界 BFS 穷举模型检验及全仓 L2 门禁（待桌面 4A 实页人工验收与提交/合入授权）。

## 验收证据

- **实测性能对比（同机工作树 `refactor/issue-283-provider-runtime-hardening`）**：
  - `settings.get` 中位数（4,000 文件 worktree × 11 次）：`61.399 ms → 0.038 ms`（**1,615×**）；`settings.update` 中位数：`53.158 ms → 0.430 ms`（**123×**）。
  - 本机真实 `createCodexDriver` 端到端探活（零手工代理覆盖）：原 `12,047 ms` 假超时 → 首次冷探活 **`2,577 ms`**（`ready`、`codex 0.175.0`、`authenticated`、8 模型）→ Warm Process Lease 二次 `snapshot.refresh` **`5 ms`**（**515×**）；同 PID 租约复用 `102.53 ms → 0.20 / 0.09 ms`。
  - `apps/server` 生产冷 `tsc --noEmit`：`25.86 s → 4.94 s`（**5.2×**）。
- **代码瘦身与静态质量指标**：
  - `apps/server/src/providers/codex/_generated/schema.gen.ts`：`101,802 → 15,544` 行（**-84.7%**）；全仓 TypeScript 系列源码：`157,772 → 70,856` 行（**-55.1%**）；全仓全部受跟踪物理行：`509,387 → 422,471`（-17.1%）。
  - `pnpm metrics:dry`：`1 对 → 0 对`（零克隆）；`pnpm metrics:crap`：无 LCOV（仅静态 CC），同范围最高 CC `48 → 40`。
- **4B 属性测试、变异门禁与模型检验（`apps/desktop` 零测试文件，严守 ADR 0012）**：
  - 落地 P1–P8 属性与状态机模型测试（`packages/provider-core/src/__tests__/`、`packages/contracts/src/__tests__/`、`apps/server/src/{settings,runtime,providers/codex}/__tests__/`），并在 P1 回归中额外捕捉修复 `buildProcessEnvironment` 前序 `undefined` 键边界缺陷。
  - `pnpm metrics:mutate`：`launch.ts` **37/38 (97.4%)**、`managed-snapshot.ts` **47/54 (87.0%)**、`turn-registry.ts` **10/13 (76.9%)**、`settings-service.ts` **39/81 (48.1%)**（核心透镜与秘密守恒变异体全部杀死）。
  - 形式化规约与检验：`packages/provider-core/specs/{ClientTermination,ManagedSnapshot,SettingsPersistence}.{tla,cfg}` 已落盘；本机无 `java/tlc`（TLC CLI 记 `BLOCKED`），已由 `state-machines.model.test.ts` 完成有界状态空间 BFS 穷举检验（`160 + 1,080 + 17 = 1,257` 个可达状态、`5,621` 条转移，Safety & Liveness **0 反例**）。
- **全仓 L2 门禁**：`pnpm run check && pnpm test` 退出码 `0`（`gov.mts all --no-cache`、`oxlint` 426 文件 0 errors、`check:knip`、全包 `typecheck`、`build`、`storybook:build`、`vitest run` **38/38 文件、271/271 测试全绿**）。
- **独立 Verifier 4A 实机验收（2026-12-12 · `milestone/m1.5 @ f92455af` · `codex/gpt-6.3-astra` · GAP）**：
  - 已通过：Codex `0.177.3` `authenticated / ready`（9 模型）、项目运行模式过滤（禁用 `Auto-edit` 与 Host 一致）、附件 POST 201 且 BMP 降级 `file`/PNG 为 `image`、定向 `pnpm metrics:dry` 零重复、3 次真实 Codex 对话全部成功（本机证据 `.local/verification/f92455af/REPORT.md`）。
  - **剩余反例与缺口（保持 `verifying`）**：① **已有线程权限切换未生效**：已完成只读首轮的线程选择 `Auto`，菜单关闭后仍显示 `Read only`（定位线索：`use-conversation-controller.ts:335–340, :115, :261`），须修复或明确锁定交互并按原路径复验；② 真实对话出现外部 `pencil` MCP 启动失败告警（`os error 2`，未阻断对话），进程热租约复用待在无告警环境补证；③ 桌面人工验收待签。
- **修复与原路径复验 PASS（2026-12-12 · `milestone/m1.5 @ 674b0f72` · `codex/gpt-6.3-astra`）**：已在 `draft-store.ts` 与 `use-conversation-controller.ts` 持久化单线程 `runtimeMode` 覆盖并优先于上轮 `lastContextRun`（保留 `slot.readonly` 守卫）。独立 Verifier 原路径复验：已有只读线程切换 `Auto` 后 UI 稳定保持，同线程续聊 Host 读回 `firstContext.policy.runtimeMode` 从 `read-only` 变为 `auto` 且两轮均成功；`pnpm run check && pnpm test`（19/19 文件、199/199 项）退出 0（本机证据 `.local/verification/674b0f72/REPORT.md`）。外部 `pencil` MCP 环境告警仍存在但未阻断对话。
- **人工签字收口（2026-12-12）**：用户明确签字确认放行，状态转为 `done`。
