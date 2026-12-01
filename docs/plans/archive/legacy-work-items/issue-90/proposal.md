# Workloom 反 AI Slop 治理提案

[Issue #90](https://github.com/cacayue/workloom/issues/90) · 2026-11-29 已确认采纳以下 5 项核心裁决，后续按独立子单分步实施；本提案落盘本身不直接修改源码或测试文件。

基于 `milestone/m1.3@868a92f0` 基线，四路 `codex/gpt-6.2-astra` 专项只读调研已全部完成并交叉印证（完整分报告见 [调研1：源码架构、复杂度与死代码审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-1-arch)、[调研2：过度防御、测试质量与注释审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-2-tests-defense)、[调研3：文档漂移与.agents资产冲突审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-3-docs-agents)、[调研4：Git演进、返工率与治理税审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-4-git-churn)）。

---

### 一、核心总评：先纠偏 4 个容易误判的直觉，再抓真正的 Slop 风险

用《No AI Slop 宣言》对照实测数据后，**如果直接按表面现象开刀（删大文件、清 `catch`、砍 `.agents` 行数、限 PR 行数），几乎都会打偏**：

1. **不是“普遍过度设计或复制粘贴”**：四个工作区 AST 静态依赖检查确认跨包逆向引用为 **0**；230 个手写函数的形态重复度检测（≥0.80）为 **0 对**；12 个服务端测试跑的是真实 Node 子进程、乱序 JSON-RPC、审批竞态与早到终态，**并非“Mock 自证”**。
2. **不是“`.agents/` 规则失控膨胀”**：`sync-skills.mjs check` 验证 67 个入口 100% 登记且无僵尸目录；75.9%（125,026 行）是 Playwright、Modern Web 与离线标准库三套按需参考手册。**真正的风险不是行数，而是少数上游同步入口自带越权写盘/改测试指令**。
3. **不是“全仓只增不删或流程提交泛滥”**：剥离生成物与锁文件后，39 个功能/重构提交的产品源码增删比为 **2.65:1**（`+21,428 / -8,097`）；纯归档/刷新提交在最近 120 个非合并提交中仅 **9 次（7.5%）**（11 月 29 日因逐单收口集中到 7/26）。
4. **Workloom 当前最真实的 Anti-Slop 缺口，集中在三类“静默失真”**：
   - **把错误或未执行解释成正常/已验收**（Codex `-32602` 误降级丢指令、进度脚本凭归档推导 `verified`、交付脚本把空检查算 `ready: true`）；
   - **生产代码替未消费路径或测试观察口持续付运行成本**（`codex-adapter` 双无界事件队列积压、`run-executor` 为测试保留 1,024 条完成缓存）；
   - **旧结论未标替代关系 + 高返工 UI 缺少合入前状态核验**。

---

### 二、四路深度审计详细证据清单

#### 维度 A：源码架构、运行债与死代码豁免（[调研1：源码架构、复杂度与死代码审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-1-arch)）

1. **生产级运行与契约硬伤（优先级最高）**
   - **无人消费的无界默认事件队列持续驻留内存**：[codex-adapter.ts:464-484](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L464-L484) 无条件创建默认无界队列并广播每个事件，而 [codex-adapter.ts:528-560](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L528-L560) 的 `subscribe()` 另建订阅队列；生产侧 [session-manager.ts:145-155](../../../../../apps/server/src/runtime/session-manager.ts#L145-L155) 只消费订阅队列，导致默认队列在会话存活期积压全部事件（含 [codex-adapter.ts:957-982](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L957-L982) 携带完整累积文本的增量帧）。
   - **跨包接口契约与宿主预期错位**：[session-runtime.ts:20-47](../../../../../packages/provider-core/src/session/session-runtime.ts#L20-L47) 将 `subscribeEvents` 定为可选，但 [session-manager.ts:145-155](../../../../../apps/server/src/runtime/session-manager.ts#L145-L155) 缺少它就直接拒绝启动事件泵——类型检查通过的实现无法在 Host 运行。
   - **生产执行器为纯测试接口维护状态缓存**：[run-executor.ts:197-233](../../../../../apps/server/src/runtime/run-executor.ts#L197-L233) 与 [run-executor.ts:688-708](../../../../../apps/server/src/runtime/run-executor.ts#L688-L708) 维护最多 1,024 条完成记录，仅供 `waitForAttempt` 使用（生产调用 **0 处**，[run-executor.test.ts:309](../../../../../apps/server/src/runtime/__tests__/run-executor.test.ts#L309) 等测试调用 **6 处**）。
   - **线程信号量锁表只增不减**：[session-manager.ts:90-104](../../../../../apps/server/src/runtime/session-manager.ts#L90-L104) 按 `ThreadId` 缓存信号量，[session-manager.ts:378-403](../../../../../apps/server/src/runtime/session-manager.ts#L378-L403) 关闭会话不回收，连 [session-manager.ts:420-426](../../../../../apps/server/src/runtime/session-manager.ts#L420-L426) 的读取未命中也会建锁。
2. **复杂度与局部重复定位（131 个源文件，53 个函数 `CC ≥ 10`）**
   - **最值得拆分的单函数**：[Threads.tsx:42-276](../../../../../apps/desktop/src/features/thread/Threads.tsx#L42-L276) 的 `Conversation`（235 行，`CC = 205`），把快照新旧、槽位可用性、模型/模式选择、可发送判定与草稿提升/消息发送副作用混在同一组件内。
   - **视图层混入高复杂度合并算法**：[conversation-stream.tsx:181-279](../../../../../apps/desktop/src/features/thread/conversation-stream.tsx#L181-L279)（`CC = 63`）在渲染组件内用 `findIndex` 合并历史与流消息，最坏复杂度达 $O(L \times (H + L))$，适合提纯为独立合并函数。
   - **隐蔽生命周期重复**：[codex-adapter.ts:908-918](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L908-L918) 与 [codex-adapter.ts:1065-1075](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L1065-L1075) 在正常/异常终结两处手工同步清理 `reasoning` 与 `message` 缓存表，后续新增逐 turn 状态极易漏清一处。
3. **[knip.jsonc:39-52](../../../../../knip.jsonc#L39-L52) 账本逐项核查（门禁 [check-knip.mjs:4-21](../../../../../scripts/check-knip.mjs#L4-L21) 对缺 Issue 号仅 `console.warn` 不阻断）**
   - **可直接移除豁免（4 项）**：`codex-adapter.ts`、`codex-driver.ts`、`session-manager.ts`、`run-executor.ts` 已全部接入生产链路，撤免后零报错。
   - **已接线但豁免掩盖了未用导出（2 项）**：[protocol.ts:54-68](../../../../../apps/server/src/providers/codex/protocol.ts#L54-L68) 与 [protocol.ts:94-138](../../../../../apps/server/src/providers/codex/protocol.ts#L94-L138)（3 个内部守卫函数 + 8 个类型多余 `export`）、[stdio.ts:25-30](../../../../../apps/server/src/providers/codex/_internal/stdio.ts#L25-L30)（2 个本模块内使用的辅助函数多余 `export`）。
   - **真正未消费的生成产物（1 项）**：[namespaces.gen.ts](https://github.com/cacayue/workloom/blob/1f11fecd59b9845df53645e53a6019027b11ab6c/apps/server/src/providers/codex/_generated/namespaces.gen.ts)（299 行，生产与测试 **0 引用**，由 [generate.ts:912-939](../../../../../apps/server/src/providers/codex/script/generate.ts#L912-L939) 产出）；其余 `meta.gen.ts` / `schema.gen.ts` 属上游全量生成表，`mock-app-server-peer.ts` 被 stdio 子进程测试按路径动态启动（非死文件）。
   - **疑似孤立公开契约字段**：[server-provider.ts:79-85](../../../../../packages/contracts/src/provider/server-provider.ts#L79-L85) 的 `installedVersion` 在全仓无任何生产读写（读写均走 `version`）。

---

#### 维度 B：过度防御、假绿窗口与测试/注释边界（[调研2：过度防御、测试质量与注释审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-2-tests-defense)）

1. **三处“把异常/缺省当正常”的高风险防御降级**
   - **Codex `-32602` 误降级且可能静默丢弃宿主指令**（与调研 1、ADR 0010 交叉命中）：[codex-adapter.ts:1199-1229](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L1199-L1229) 将**任意** JSON-RPC `-32602` 参数错误都判定为“不支持 `additionalContext`”并永久关闭探测；回退走 `thread/resume`（与 [ADR 0010:33-35](../../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md#L33-L35) 写的 `thread/start.developerInstructions` 不一致），且若 `resume` 也被拒，只记 warning 后继续 `send(false)`——**调用方拿到成功回合，却不知道宿主指令未投递**。
   - **JSON-RPC 守卫过宽把未知形状放行**：[protocol.ts:78-83](../../../../../apps/server/src/providers/codex/protocol.ts#L78-L83) 与 [app-server-client.ts:376-390](../../../../../apps/server/src/providers/codex/app-server-client.ts#L376-L390) 只要有合法 `id` 且无 `error` 就放行响应（缺 `result` 时以 `undefined` 完成并被下游 `as` 强转）；已知通知只检查 `params` 是对象，空 `{}` 越过守卫后会在下游读 `turn.id` 崩溃。
   - **交付脚本 `ready: true` 的空检查假绿**：[delivery.mjs:80-99](../../../../../scripts/delivery.mjs#L80-L99) 与 [delivery.mjs:342-363](../../../../../scripts/delivery.mjs#L342-L363) 将空 `statusCheckRollup`、`SKIPPED`、`NEUTRAL` 全部映射为 `pass`，实测三种输入均返回 `ready: true`。
2. **中风险边界掩盖与非空断言缺口**
   - **已知 `detached HEAD` 被旧分支名覆盖**：[thread-index.ts:100-110](../../../../../apps/desktop/src/features/thread/thread-index.ts#L100-L110) 写 `slot?.git?.branch ?? firstContext?.checkout?.branch ?? null`，当 `git.branch === null`（明确处于 detached HEAD）时会错误回退显示历史分支。
   - **SSE 畸形帧无声丢弃**：[use-thread-stream.ts:8-32](../../../../../apps/desktop/src/features/thread/use-thread-stream.ts#L8-L32) 对 JSON/Schema 校验失败直接 `return`，连接不断开也不触发 `refresh()`。
   - **DB 可空列与 TS 非空断言 `!` 脱节**：[thread-read-store.ts:9-20](../../../../../apps/server/src/persistence/runtime/thread-read-store.ts#L9-L20) 对 `startedAt` / `finishedAt` / `errorMessage` 用 `!` 强转，但 [schema.ts:48-64](../../../../../apps/server/src/persistence/runtime/schema.ts#L48-L64) 并未像 `attempt` 表那样加状态配对 `CHECK` 约束。
3. **测试假绿窗口与 4B 真实盲区**
   - **单位契约假绿**：[live-stream-hub.test.ts:52-114](../../../../../apps/server/src/runtime/__tests__/live-stream-hub.test.ts#L52-L114) 用 `"a".repeat(70_000)` 测“64KB 输出尾部”，但 [live-stream-hub.ts:84-93](../../../../../apps/server/src/runtime/live-stream-hub.ts#L84-L93) 实际是 `.slice(-65536)`（按 UTF-16 码元截断，输入中文实测保留 **196,608 UTF-8 字节**）。
   - **头号未覆盖 4B 盲区——SQLite 持久化与重启恢复**：[run-executor.test.ts](../../../../../apps/server/src/runtime/__tests__/run-executor.test.ts) 使用内存假实现且 `recoverPreviousProcess` 为空函数；[runtime-store.ts:40-75](../../../../../apps/server/src/persistence/runtime/runtime-store.ts#L40-L75)（事务回执重放）与 [execution-store.ts:27-108](../../../../../apps/server/src/persistence/runtime/execution-store.ts#L27-L108)（claim、状态机条件更新、进程崩溃恢复）当前 **0 真实 SQLite 测试**。
   - **桌面端复杂纯逻辑已超 4A 范畴**：[draft-store.ts:121-200](../../../../../apps/desktop/src/features/thread/draft-store.ts#L121-L200)（冻结命令重试、冲突处理）与 [conversation-state.ts:7-68](../../../../../apps/desktop/src/features/thread/conversation-state.ts#L7-L68) 已是高状态复杂度模块，仅靠双主题肉眼验收无法覆盖断线重放分支。
   - **注释缺口**：无系统性废话注释，但 [thread-read.ts:104-112](../../../../../packages/contracts/src/runtime/thread-read.ts#L104-L112) 未写清公开字段 `history: null` vs `[]` vs `unavailable` 的三态语义；[app-server-client.ts:20-37](../../../../../apps/server/src/providers/codex/app-server-client.ts#L20-L37) 把字节数误注为 `128Mib`。

---

#### 维度 C：文档漂移、`.agents` 冲突与记忆防污染（[调研3：文档漂移与.agents资产冲突审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-3-docs-agents)）

1. **四处会误导后续 Agent 的文档漂移**
   - **正式术语倒指已关闭讨论稿**：[glossary.md:3-11](../../../../product/glossary.md#L3-L11) 仍将 `Run / Attempt` 引向 [issue-5/proposal.md:47-64](../../2026-11-26-issue-5-runtime-persistence/proposal.md#L47-L64)，绕过了正式契约 [run.ts:9-22](../../../../../packages/contracts/src/runtime/run.ts#L9-L22) 与 [02-runtime-and-providers.md:222-229](../../../../architecture/02-runtime-and-providers.md#L222-L229)。
   - **发送幂等指纹文档漏写权限策略**：[02-runtime-and-providers.md:226](../../../../architecture/02-runtime-and-providers.md#L226) 未把请求的 `runtimeMode` / `interactionMode` 列入幂等指纹，而 [send-message.ts:6-20](../../../../../apps/server/src/runtime/send-message.ts#L6-L20) 已按 ADR 0010 纳入并抛 `commandConflict`。
   - **传输现状与 5 处断链**：[01-technology-stack.md:47](../../../../architecture/01-technology-stack.md#L47) 仍写“后续按需扩展事件流”（SSE 已上线）；[ADR 0010:4](../../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md#L4) 仍指向已归档的 `active/` 路径；[03-workbench-and-tools.md:71](../../../../architecture/03-workbench-and-tools.md#L71) 与 [08-references.md:149](../../../../architecture/08-references.md#L149) 仍指向迁移前的 `.agents/skills/mattpocock/…`。
   - **已关闭提案未收敛**：`#5`、`#35`（[issue-35/proposal.md:99-103](../issue-35/proposal.md#L99-L103) 末尾仍停在“询问是否授权启动 Step 1”）、`#43` 尚未按生命周期收敛为移交索引。
2. **“错误惯例自我强化”的现成活样本**
   - [2026-11-23-contracts-pure-ts-and-package-boundaries.md:19-43](../../../../lessons/engineering/2026-11-23-contracts-pure-ts-and-package-boundaries.md#L19-L43) 仍宣称 `contracts`“全面零运行时”，未标明已被 [ADR 0009:6](../../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md#L6)（受控引入 `zod` + `@orpc/contract`）修订。下一位检索 `docs/lessons/` 的 Agent 极易被旧结论误导。
   - 产品目标设计 [07-knowledge-memory.md:15-25](../../../../architecture/07-knowledge-memory.md#L15-L25) 已设计了可见性/效力分离、工作笔记晋升与退役屏蔽，但仍缺**“当底层依赖或契约变更时，如何触发旧经验退出默认召回”**的信号设计。
3. **`.agents/skills/` 5 类高风险指令冲突（且手改上游 `SKILL.md` 会被 [sync-skills.mjs:149-168](../../../../../scripts/sync-skills.mjs#L149-L168) 覆盖）**
   - [darwin-skill/SKILL.md:512-519](../../../../../SourceProject/skills/quarantined/darwin-skill/SKILL.md#L512-L519)（#119 已隔离至只读参考副本）：只读质量评估也会写 `.last-update-check`，优化模式自动建分支并提交；
   - [research/SKILL.md:3-12](../../../../../.agents/skills/thinking-and-planning/research/SKILL.md#L3-L12)：要求后台派发 Agent 并将调研直接写入仓库；
   - [to-spec/SKILL.md:17-19](../../../../../.agents/skills/thinking-and-planning/to-spec/SKILL.md#L17-L19) / [to-tickets/SKILL.md:58-63](../../../../../.agents/skills/thinking-and-planning/to-tickets/SKILL.md#L58-L63)：要求直接建单、打标签或写 `.scratch/`；
   - [diagnosing-bugs/SKILL.md:114-125](../../../../../.agents/skills/quality-and-rigor/diagnosing-bugs/SKILL.md#L114-L125) / [correct/SKILL.md:19-30](../../../../../.agents/skills/quality-and-rigor/correct/SKILL.md#L19-L30)：未核对写测试授权即要求补/删测试并改规则文件；
   - [arming-thought/SKILL.md:41-43](../../../../../SourceProject/skills/quarantined/arming-thought/SKILL.md#L41-L43)（#119 已隔离至只读参考副本）：错误地将用户指示排在宿主系统与安全约束之前。

---

#### 维度 D：Git 演进、返工热点与治理 ROI（[调研4：Git演进、返工率与治理税审计](t3-thread://v2/b9446422-5289-40c7-9c62-ead8a2a8263e/thread:delegated-task:command%3Amcp%3A4dd54057-dca5-4e52-b896-a9ed1876c52d%3Adelegate-task%3Aanti-slop-audit-4-git-churn)）

1. **最危险的“指标假绿”在进度投影脚本**
   - [sync-progress.mjs:105-130](../../../../../scripts/sync-progress.mjs#L105-L130) 在线凭“关联 Issue 全关且无活动计划”、离线凭“关联 Issue 全有归档计划”直接推导能力槽为 `verified`（已验落地），而 [archive-plan.mjs:15](../../../../../scripts/archive-plan.mjs#L15) 归档时并不修改 `verify_status`（如已归档的 [2026-11-27-issue-5-orpc-http-transport/PLAN.md:7](../../2026-11-27-issue-5-orpc-http-transport/PLAN.md#L7) 实际仍为 `unit-only`）。这直接把“流程走完”包装成了“结果已验”。
2. **短窗返工集中于桌面对话交互，根因是合入前缺状态级验收**
   - M1.1 收口后 24 个集成点新增 5,147 行产品源码，窗口内被删改 998 行（**19.4%**），其中 [Threads.tsx](../../../../../apps/desktop/src/features/thread/Threads.tsx)（296/568 行）与 [thread-sidebar.tsx](../../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx)（249/521 行）占全部回改的 **54.6%**。
   - 典型实证：`#60`（`12aa0603`）于 11 月 29 日 10:25 合入后，11:18（`4f0c6566`）修首屏未显示最新 Provider，11:21（`82ae37a3`）修空态、标签与侧栏并替换 `Threads.tsx` 刚合入的 56 行——说明静态检查全绿挡不住**首次打开、空草稿首发、刷新回读、收尾侧栏**四类端到端状态缺口。
3. **大变更审查盲点**
   - 39 个功能/重构提交中，产品源码改动 P90 仍达 **1,869 行**（如 `4539c9ac` 产品源码 `+1,962/-17`）；且像 `2955112d` 在单文件 `codex-adapter.ts` 内 `+1,055/-728`（净增仅 327 行），若按“净增行数”设限会漏掉最难审的状态机重写。

---

### 三、已采纳的 5 项核心工程裁决（2026-11-29）

以下五项已于 2026-11-29 由维护者确认采纳，作为后续拆单与实施的约束基线（保留备选与待核细节，不跳过子单各自的核验与授权）：

| # | 议题与背景 | 已采纳裁决 | 备选与实施前仍需核对项 |
| --- | --- | --- | --- |
| **1** | **宿主指令投递失败的契约（ADR 0010 vs `codex-adapter`）** | **必需宿主指令未确认投递时显式报错中止本轮派发**，禁止静默无指令继续执行；收窄 `-32602` 判定仅针对明确拒绝 `additionalContext`。 | 备选为“带告警继续执行”（已否决）。修改前须先实测确认新建会话（`thread/start`）与恢复会话（`thread/resume`）各自的回退通道能力，再统一修订 [ADR 0010](../../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md) 与实现。 |
| **2** | **进度与交付脚本“去假绿”口径** | **严格分离“已归档 / 无检查 / 已验证”三种状态**：[sync-progress.mjs](../../../../../scripts/sync-progress.mjs#L105-L130) 缺少验收证据时显示“已归档 / 待核验”，不再自动推导 `verified`；[delivery.mjs](../../../../../scripts/delivery.mjs#L80-L99) 将空检查 / `SKIPPED` / `NEUTRAL` 与“必需检查已通过”拆分表达。 | 备选为维持当前宽松推导（已否决）。不新增额外审批账本，直接修正现有投影与判定字段语义。 |
| **3** | **`codex-adapter` 双队列与 `knip` 账本清理** | **拆单分离处理**：优先单独立单修复 `codex-adapter` 无人消费默认事件队列积压及 `provider-core` `subscribeEvents` 契约对齐；`knip.jsonc` 4 条滞留豁免销账、`protocol.ts`/`stdio.ts` 导出收窄及 `check-knip.mjs` 缺 Issue 号升为阻断另单处理。 | 备选为合并在同一 PR 处理（已否决，避免把高风险并发队列改动与静态清理耦合）。涉及潜在外部消费面的 `namespaces.gen.ts` 与 `installedVersion` 须先确认兼容退出条件再决定停产/移除。 |
| **4** | **4B 测试授权的破冰边界** | **按具体高风险纯逻辑/持久化边界单独授权 4B**：针对 `apps/server/src/persistence`（真实 SQLite 事务回执重放、状态推进与崩溃恢复）及桌面端 `draft-store.ts` / `conversation-state.ts` 纯状态逻辑，在后续独立子单中明确授予写测试权限。 | 备选为全仓维持 4A 或全面铺开 UI 单测（已否决）。桌面排版与交互继续沿用 4A，但在高返工对话界面合入前补齐 4 类核心状态（首次打开、空草稿首发、刷新后 Provider 回读、收尾后侧栏与标签）的端到端验收。 |
| **5** | **外部同步 Skill 副作用的持久隔离** | **优先将携带越权副作用的上游入口移出默认发现范围**（如 `darwin-skill`、`arming-thought` 等高冲突项），保留只读参考副本，避免通过手改上游 `SKILL.md` 与 [sync-skills.mjs](../../../../../scripts/sync-skills.mjs#L149-L168) 持续拉锯。 | 备选为在 `sync-skills.mjs` 中给所有上游正文自动注入护栏头（次选，仅用于仍需保留在活跃目录的同步入口）。 |

## 工具函数与常量归口清单

全仓手写源码（144 个非测试文件）整体其实很克制，没有出现 `utils/common/helpers` 垃圾桶目录。但按符号与字面量交叉扫描后，确实存在 **4 大类散落或重复的工具函数与魔法常量**——其中一部分已经造成了前后端行为不一致或隐式耦合。

按本仓包边界（[check-repo-conventions.mjs](../../../../../scripts/check-repo-conventions.mjs) 约束 `desktop` 只依赖 `@workloom/contracts`、不依赖 `provider-core`），建议**按归属域就近收敛，不建全仓万能 `utils`**：

---

### 一、跨端同源契约层：应收拢到 `packages/contracts`

这组是目前最危险的“隐式双写”——前后端或开发脚本靠手写相同字符串/规则维持默契，改一端就会破另一端：

| 类别 | 当前散落位置 | 存在的问题与统一建议 |
| --- | --- | --- |
| **默认对话标题推导与占位常量** | - [runtime-store.ts:80-83](../../../../../apps/server/src/persistence/runtime/runtime-store.ts#L80-L83) `defaultTitle(prompt)`<br>- [draft-store.ts:57-60](../../../../../apps/desktop/src/features/thread/draft-store.ts#L57-L60) `draftTitle(draft)`<br>- [thread-index.ts:13-15](../../../../../apps/desktop/src/features/thread/thread-index.ts#L13-L15) `threadTitle(thread)` | **前后端算法已出现分叉**：三处都硬编码 `"新对话"`，两端都写了一遍 `/\r\n?\|[\n\u2028\u2029]/` 取首行，但服务端压平空白并截断 80 字符，桌面草稿未截断，首发落地瞬间标题会跳变。<br>**建议**：在 `packages/contracts/src/runtime/` 统一导出 `DEFAULT_THREAD_TITLE = "新对话"` 与纯函数 `deriveThreadTitle(prompt)`。 |
| **Zod 基础校验原语** | - `z.iso.datetime({ offset: true })` 重复定义 **8 处**（[attempt.ts:7](../../../../../packages/contracts/src/runtime/attempt.ts#L7)、[run.ts:8](../../../../../packages/contracts/src/runtime/run.ts#L8)、[thread-read.ts:9](../../../../../packages/contracts/src/runtime/thread-read.ts#L9)、[thread-live.ts:8](../../../../../packages/contracts/src/runtime/thread-live.ts#L8)、[thread.ts:9-11](../../../../../packages/contracts/src/runtime/thread.ts#L9-L11)、[send-command.ts:38](../../../../../packages/contracts/src/runtime/send-command.ts#L38)）<br>- `z.string().regex(/\S/)` 重复 **3 处**（[send-command.ts:14](../../../../../packages/contracts/src/runtime/send-command.ts#L14)、[thread-contract.ts:47](../../../../../packages/contracts/src/runtime/thread-contract.ts#L47)、[projects-contract.ts:20](../../../../../packages/contracts/src/workspace/projects-contract.ts#L20)） | [primitives.ts](../../../../../packages/contracts/src/shared/primitives.ts#L1-L5) 目前只有 `type IsoDateTime = string` 等空别名，没放对应的 Zod 原语。<br>**建议**：收口到 `packages/contracts/src/shared/primitives.ts`（`isoDateTimeSchema`、`nonBlankStringSchema`、`nonNegativeIntSchema`）。 |
| **绕过 oRPC 契约的 SSE 路由与本地端口常量** | - SSE 路径：服务端 [http-server.ts:28](../../../../../apps/server/src/transport/http/http-server.ts#L28) 正则硬匹配 `/^\/api\/threads\/([^/?]+)\/stream$/`，桌面端 [use-thread-stream.ts:9](../../../../../apps/desktop/src/features/thread/use-thread-stream.ts#L9) 手拼 `` `/api/threads/${encodeURIComponent(id)}/stream` ``<br>- 默认地址与端口 `127.0.0.1:3775` + `/healthz`：散落在 [http-server.ts:59](../../../../../apps/server/src/transport/http/http-server.ts#L59)、[vite.config.ts:6-15](../../../../../apps/desktop/vite.config.ts#L6-L15)、[dev.mjs:7-8,49](../../../../../scripts/dev.mjs#L7-L8) | oRPC 管住了普通 REST 路径，唯独 SSE 流路径和默认宿主端口靠三处手写同步。<br>**建议**：在 `contracts` 的 `thread-live.ts` 提供 `threadLiveStreamPath(threadId)`，在 `shared/health.ts`（或 `shared/host-defaults.ts`）导出 `DEFAULT_HOST = "127.0.0.1"`、`DEFAULT_SERVER_PORT = 3775`、`HEALTHZ_PATH = "/healthz"`。 |
| **跨端业务错误码字面量** | - 服务端 [runtime-errors.ts:1-8](../../../../../apps/server/src/runtime/runtime-errors.ts#L1-L8) 与 [workspace.ts:10](../../../../../apps/server/src/runtime/workspace.ts#L10) 定义 `"Runtime:WorktreeUnavailable"`<br>- 桌面端 [Threads.tsx:17](../../../../../apps/desktop/src/features/thread/Threads.tsx#L17) 手写 `const slotErrorCode = "Runtime:WorktreeUnavailable"` | 前端靠手抄字符串分支判断业务错误码，重命名时 TypeScript 无法报警。<br>**建议**：将公开业务错误码常量表上移至 `packages/contracts/src/shared/error.ts`（如 `RUNTIME_ERROR_CODES`）。 |

---

### 二、服务端内部（`apps/server`）：逐字复制的 Schema 与辅助函数

这组不需要暴露给前端，适合在 `apps/server/src/shared/`（或对应子域 `_internal/`）内统一：

1. **逐字一模一样的 Effect Schema 字符串原语**
   - [server-settings.ts:14-28](../../../../../apps/server/src/settings/server-settings.ts#L14-L28) 与 [codex-driver.ts:47-61](../../../../../apps/server/src/providers/codex/codex-driver.ts#L47-L61) 各写了一遍完全相同的 15 行 `trimmedString` 与 `trimmedNonEmptyString`（`Schema.decodeTo` + `SchemaTransformation.transform` + `Schema.makeFilter`）。
2. **`nowIso()` 与未知异常转消息函数多处重复**
   - `nowIso()`：[codex-adapter.ts:113](../../../../../apps/server/src/providers/codex/codex-adapter.ts#L113)、[codex-driver.ts:120](../../../../../apps/server/src/providers/codex/codex-driver.ts#L120)、[runtime-host.ts:23](../../../../../apps/server/src/runtime/runtime-host.ts#L23)、[run-executor.ts:714](../../../../../apps/server/src/runtime/run-executor.ts#L714) 各写一遍 `() => new Date().toISOString()`。
   - `cause instanceof Error ? cause.message : String(cause)`：重复出现在 [driver-registry.ts:54](../../../../../apps/server/src/providers/driver-registry.ts#L54)、[run-executor.ts:491](../../../../../apps/server/src/runtime/run-executor.ts#L491)、[thread-read.ts:24](../../../../../apps/server/src/runtime/thread-read.ts#L24)。
   - `isObject` 普通对象守卫：[protocol.ts:54-56](../../../../../apps/server/src/providers/codex/protocol.ts#L54-L56) 与 [generate.ts:387-389](../../../../../apps/server/src/providers/codex/script/generate.ts#L387-L389) 重复。
3. **未命名的流控/容量魔法数字（散落在行内）**
   - [http-server.ts:38,42](../../../../../apps/server/src/transport/http/http-server.ts#L38-L42)：SSE 背压断连阈值 `1024 * 1024`（1 MiB）与心跳间隔 `15_000`（15s）直接写在回调行内；
   - [live-stream-hub.ts:84](../../../../../apps/server/src/runtime/live-stream-hub.ts#L84)：合并窗口 `50`（ms）与尾部缓冲 `65536`（且前轮审计已发现码元 vs 字节歧义）；
   - [workspace.ts:19](../../../../../apps/server/src/runtime/workspace.ts#L19)：Git 子进程超时 `5000`（ms）内联硬编码（对比 `codex-driver.ts:19-22` 已规范提取顶部常量）。

---

### 三、桌面端内部（`apps/desktop`）：散落的存储键、菜单原语与文案表

1. **本地存储键（Storage Keys）命名风格不统一且散落三处**
   - `"workloom-theme"` 同时硬编码在 [index.html:11](../../../../../apps/desktop/index.html#L11) 与 [ui-store.ts:22](../../../../../apps/desktop/src/stores/ui-store.ts#L22)（连横线风格）；
   - `"workloom:draft-sessions:v1"` 写在 [draft-store.ts:41](../../../../../apps/desktop/src/features/thread/draft-store.ts#L41)（冒号带版本号风格）；
   - 右侧栏宽度边界 `320 / 400 / 680` 内联在 [ui-store.ts:29-30](../../../../../apps/desktop/src/stores/ui-store.ts#L29-L30)。
   - **建议**：在 `apps/desktop/src/lib/storage-keys.ts` 统一管理客户端持久化键名与布局默认常量（`index.html` 防闪白内联脚本保留字面量但加单行同源注释指向该文件）。
2. **Base UI `Menu` 弹出层样式常量跨组件复制（缺 UI 原语封装）**
   - [thread-sidebar.tsx:16-17](../../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx#L16-L17) 的 `menuPopupStyle` / `menuItemStyle` 与 [composer.tsx:13-14](../../../../../apps/desktop/src/features/thread/composer.tsx#L13-L14) 的 `popupStyle` / `itemStyle` 几乎完全相同（`max-h-[var(--available-height)] overflow-auto rounded-lg border border-hairline bg-surface ...`）。
   - `components/ui/` 已有 `button`、`dialog`、`tooltip`、`card`，唯独缺 `menu.tsx` 原语，导致业务组件各自拷 Tailwind 长串。
3. **日期时间格式化与状态中文映射散落在视图文件顶部**
   - 时间格式化：[sidebar-items.tsx:11-19](../../../../../apps/desktop/src/components/workbench/sidebar-items.tsx#L11-L19) 定义 `Intl.RelativeTimeFormat("zh-CN")` + `formatTime`，[conversation-stream.tsx:17,30](../../../../../apps/desktop/src/features/thread/conversation-stream.tsx#L17) 定义 `Intl.DateTimeFormat("zh-CN")` + `runElapsed`，[provider-format.ts:16-19](../../../../../apps/desktop/src/features/providers/provider-format.ts#L16-L19) 又包了一层 `toLocaleString("zh-CN")`。可抽到 `apps/desktop/src/lib/format-time.ts`。
   - 状态/权限标签映射：`provider` 域已抽了 [provider-format.ts](../../../../../apps/desktop/src/features/providers/provider-format.ts)（但 `STATUS_TONES` 仍留在 [providers-view.tsx:18](../../../../../apps/desktop/src/features/providers/providers-view.tsx#L18)）；而 `thread` 域的 `permissionCopy`（[composer.tsx:17](../../../../../apps/desktop/src/features/thread/composer.tsx#L17)）、`runLabels` / `nativeLabels` / `lossLabels` / `phases`（[conversation-stream.tsx:14-16,36](../../../../../apps/desktop/src/features/thread/conversation-stream.tsx#L14-L36)）、`threadStatus`（[thread-index.ts:17-26](../../../../../apps/desktop/src/features/thread/thread-index.ts#L17-L26)）分散在 3 个文件，其中“运行中 / 排队中”重复映射，可在 `features/thread/` 内收敛一份 `thread-format.ts`。

---

### 四、研发脚本层（`scripts/*.mjs`）：重复最多的工具孤岛

9 个 `.mjs` 脚本几乎各自写了头部的仓库定位与子进程包装，是全仓最明显的可收敛区：

- **仓库根路径 `ROOT`**：[sync-progress.mjs:5](../../../../../scripts/sync-progress.mjs#L5)、[archive-plan.mjs:5](../../../../../scripts/archive-plan.mjs#L5)、[sync-skills.mjs:8](../../../../../scripts/sync-skills.mjs#L8) 用两种写法各算一遍；
- **`git(...)` / `gh(...)` 同步执行器**：[delivery.mjs:11-12](../../../../../scripts/delivery.mjs#L11-L12)、[sync-progress.mjs:20,62](../../../../../scripts/sync-progress.mjs#L20)、[flow-context.mjs:181](../../../../../scripts/flow-context.mjs#L181)、[sync-skills.mjs:133](../../../../../scripts/sync-skills.mjs#L133) 重复 4 次；
- **正整数参数校验 `/^[1-9]\d*$/`**：[archive-plan.mjs:7](../../../../../scripts/archive-plan.mjs#L7) 与 [delivery.mjs:24](../../../../../scripts/delivery.mjs#L24) 重复；
- **里程碑编号正则 `M\d+(?:\.\d+)?`**：[flow-context.mjs:18](../../../../../scripts/flow-context.mjs#L18)（小写分支 `milestone/m1.3`）与 [sync-progress.mjs:26](../../../../../scripts/sync-progress.mjs#L26)（标题 `M1.3`）各自维护；
- **`REPO = 'cacayue/workloom'` 与 `EXP_STAGES`**：硬编码在 [sync-progress.mjs:6-9](../../../../../scripts/sync-progress.mjs#L6-L9)。
- **建议**：收敛一个 `scripts/_lib/cli.mjs`（含 `ROOT`、`git`、`gh`、`fail`、`isPositiveIntStr`），并在 [knip.jsonc:10-17](../../../../../knip.jsonc#L10-L17) 的 `project` 中包含 `scripts/**/*.mjs` 即可。

---

### 五、防 Anti-Slop 误伤提醒：哪些“同名函数”**不要**硬合并

扫描中还发现一批同名函数（如 4 处 `fail`、3 处 `publish`、2 处 `replay`、2 处 `unavailable`），**不建议**抽公共工具：
- [launch-thread.ts:15](../../../../../apps/server/src/runtime/launch-thread.ts#L15) 与 [send-message.ts:33](../../../../../apps/server/src/runtime/send-message.ts#L33) 的 `replay` 虽结构相似，但分别绑定建单与发消息的冲突校验语义，强行泛型化只会降低可读性；
- `codex-adapter` / `session-manager` 的 `fail` 是 Effect 领域错误构造，而 `scripts/` 的 `fail` 是 CLI `exitCode` 退出，跨层合并属于典型的“伪 DRY 过度抽象”。

---

后续收敛建议按**性价比与零破坏顺序**分两步拆单推进：
1. **先收 `packages/contracts` 跨端契约层**（`deriveThreadTitle` + `"新对话"`、Zod 基础原语、SSE 流路径函数、`RUNTIME_ERROR_CODES`、宿主默认端口常量）——直接消除前后端行为分叉与手抄字符串风险；
2. **再收端内小原语**（桌面端补 `components/ui/menu.tsx` + `lib/storage-keys.ts`，服务端合并 `trimmedNonEmptyString` + `nowIso`，脚本层抽 `scripts/_lib/cli.mjs`）。
