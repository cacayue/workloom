# P1 · 先确认测试能辨别什么

[总览](PLAN.md) · 下一步：[运行详情试点](02-run-details.md) / [用户旅程](03-journeys.md)

验证负责人先判断一个问题：哪条检查能在问题到达用户前报警？按行为追溯，不能凭文件名、测试数、代码行数或提交前缀删除测试。下面是已有调查，后续只复核变化的前提和仍有争议的样本。

## 基线与取样

`36caff82` 的已有全量运行：39 文件、333 项通过，其中 Server 147、Contracts 52、Provider Core 20、Scripts 114。Desktop 另走 4A。治理用例的数量不说明运行成本，也不代表该删多少。

从 HEAD 可达的 932 个非合并提交中，按当前四个 Vitest 项目的测试路径追溯。以 [#294](../../work/m1.5-guardrails-and-test-reshape.md) 合并点 `ca664094` 为界，此后 443 个非合并提交，104 个以 fix 标识，19 个同改测试，另有 7 个 test 提交。85 个未同改测试的 fix 含桌面修改、由旧测试发现的回归及其他改动，不能当成漏检率。

复核时用 `git log --no-merges --name-status ca664094..36caff82` 查范围，`git show <提交> -- <路径>` 读断言与实现差异，`git log -S '<行为关键词>' -- <目录>` 追迁移。路径为 `apps/server/src`、`packages/contracts/src`、`packages/provider-core/src` 下的 `*.test.ts` 和 `scripts/__tests__` 下的 `*.test.mts`。查工作项中的首次失败、独立退回或实测记录，区分新增、扩展、改期望和随功能退役。**同一提交不能证明先写测试；回放证明可检出，不能反推当时谁先发现。**

## 哪些保护是在暴露问题后补的

按工作项中的发现顺序归类。这里的“补”包括扩展旧例；一个提交可能同时修改其他测试，不把整份文件都归为事后新增。

- **独立审查或复验退回**：#344 只读分叉、#357 重启结算、#396 部分编辑、#405 旧格式重试、#406 混合点名、#409 未命中键仍查无关成员。下表可查原工作项、修复提交和实际回放的文件。例如 #357 先在 `2083ff18` 查到追问卡死，才在 `c0f994ef` 补结算回归；#409 则是强化原例，数量不变。
- **用户旅程失败后补服务端保护**：[#412 和 #404 的实机记录](../../work/m1.8-scenario-knowledge.md)对应下表的释放身份、归档根线程快照。补测没有代替实页验收。另有[原生提案](../../work/m1.8-f6-plan-dispatch.md) `844b355f`，在 codex-adapter-contract 补增量与终稿不一致、重开读回。
- **同一问题多次修正**：[`13a719aa`](../../work/m1.8-f3-b-target-resolution.md) 修未发出时的采用结算与队列内容往返，后有 #396 部分更新；`ea8710d2`、`ef0abf71`、`9f012d93` 分别先处理点名、重试、按键查账，才有下表 #406、#405、#409。按原反例区分每一轮，不能把首次修复当作后续边界也已覆盖。
- **审计后的保护**：[`e83dfcde` 撤权](../../work/m1.8-f5-c-working-board.md)查底稿来源与署名残留；[`bfd409ca` 成员插话](../../work/m1.8-f4-b-member-reuse.md)查换 Run 后不误发、未知投递有证据。这两组未做下表的隔离回放。

## 八组有原反例的历史回放

下表只计所列文件，通过数 / 执行数。A 是父版本，B 是修复版测试及夹具配相关旧生产实现，C 是修复版本。B 是隔离混合快照。用当时本机 Node 24.21.0、已安装依赖和独立临时目录回放，未复原各年代 CI 环境。B 中六组触发具体断言，一组仍通过，一组仅超时。定向样本不代表全仓。

| 来源与修复 | 文件简称 | A → B → C | 判读及处理 |
| --- | --- | --- | --- |
| [#357 重启结算](../../work/m1.7-f3c-delegation-decouple-followup-and-context.md) `c0f994ef` | delegation-store | 3/3 → 3/4 → 4/4 | 追问仍为 running 而非 interrupted。保留，不能据此宣称同例后半段也能抓错。 |
| [#406 混合点名](../../work/m1.8-f3-c-target-resolution.md) `54dd31a3` | orchestration-facade | 7/7 → 7/9 → 9/9 | 独立目标丢失、错误成员未被拒。保留两种后果。 |
| [#405 旧 Crew](../../work/m1.8-f2-c-execution-presets.md) `68fef4c8` | orchestration-facade | 10/10 → 9/10 → 10/10 | 名单不明的新受理返回 200 而非 409。保留已受理重放的正例。 |
| [#409 按键查询](../../work/m1.8-f6-b-request-key.md) `2404f17e` | orchestration-mcp-server | 2/2 → 1/2 → 2/2 | 首个失败是模型解析记录多出 5 项，命中定向读取约束；不等于实测了用户等待时长。 |
| [#412 插话](../../work/m1.8-queue-draft.md) `4a27efbc` | bdd-thread-workbench | 9/9 → 10/11 → 11/11 | 缺释放标记。保留 Host 断言，清稿另验。 |
| [#404 归档重开](../../work/m1.8-archive-recovery.md) `1cd81311` | delegation-control-plane-sse | 3/3 → 2/3 → 3/3 | 新订阅快照缺归档根线程。用户能否找回仍要从实页操作。 |
| [#344 只读分叉](../../work/m1.7-f3b-delegation-snapshot-readonly-and-sse.md) `c1707786` | delegation-control-plane-sse | 1/1 → 1/1 → 1/1 | 下游同样拒绝，409 仍是有效证据。若还要求无副作用，另查外部派发、新线程或写入，不能断言私有拦截顺序。 |
| [#396 部分编辑](../../work/m1.8-f2-b-execution-presets.md) `e71fa1d4` | thread-reference | 4/4 → 4/5 → 5/5 | 仅触发 5 秒超时。定位最后收到的事件、承诺未达的状态和夹具等待；不靠提高超时转绿。 |

B 的替换范围：#344 的 runtime-host.ts、#357 的 delegation-store.ts、#412 的 execution-store.ts 各一个文件；#409 为该提交修改的 Server 生产 TS，其余为修改的 Server 和 packages 生产 TS，均取第一父版本，不替换测试或夹具。

## 哪些变更不据此认定为失败后补测

- 其余四个同改测试的 fix：`49245194` 原生拒绝、`5d99531a` 底稿决定，只有同改线索；`76c10d0e`、`4db93033` 涉及旧责任协议，先对照 [#480 的撤项](../../work/collaboration-cleanup.md)，不要复活废弃行为。
- 七个独立 test 提交：`d73bd478` 扩展隔离派发与重放，`4cac2bb1` 扩展诊断响应，`0159116f` 补 [#455 跨入口互拒的证据](../../work/m1.10-f3b.md)，并非发现越权。`ee6b4a76`、`2a5bef8a`、`39691b43`、`42ab07ce` 同步工具列表、指纹或版本，另按[既有 MCP 方案](../2026-12-17-conversation-observability/07-host-access-and-mcp.md)审查。

## 如何决定保留、改写或退役

1. **先立正对照。** `25eb7efe` 引入、`07bf71c0` 迁移保留的[首次插话测试](../../../apps/server/src/persistence/__tests__/sqlite-persistence.test.ts)，在 #480 的 `09e9f2ce` 报错（10/11），`826a2d9e` 只改生产后 11/11。它是既有防线有效的样本。
2. **在行为和实现两个方向检查。** 目标行为变坏却不报警，先确认触发是否成立；外部结果不变却报警，先排除性能、隔离、协议等约束确实被破坏。例如 [#409](../../../apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts) 保留慢成员阻塞、查询独立返回、撤权拒绝和零写入；不要把内部调用顺序无条件当成长期合同。
3. **有替代证据才撤。** 逐项写原保护事实、触发、原失败、替代入口与正确对照。没有替代、合同冲突或未授权就保留并标缺口。获准后同片迁移调用方、删孤儿夹具；替代失效恢复原检查，不能放宽门禁。

**取样边界**：上述八组与两个对照用于校准判断，并非清理上限。全量范围见[实施单](../../work/m1.10-test-system-rebuild.md)和[执行基线](baseline.tsv)。#344、#396 保留原缺口，不能用 #454 的通过抵消。

## 参考方法如何落到本仓

依据 [pstack 镜像索引](../../../Reference/catalog/agent-skills/pstack/README.md) 固定提交 `3d02484`，下列路径相对其 `skills/`。借用判断方法，不安装或启用上游技能。

- `correct`、`principle-model-the-domain`：同类错误至少两次再评估通用机制，先从所有权和类型消除；当前正确且局部清楚的代码不引入新抽象。
- `principle-test-behavior-not-implementation`、`tdd`、`poteto-mode/playbooks/{bug-fix,refactoring}.md`：用真实旧错和行为等价改动双向校准。明确且便宜的回归才先红后绿，写测仍按本仓授权；纯重构先固定行为。
- `create-verification-skill`、`maintain-verification-skill`：地图记录用户入口、操作、终态和误判；源代码与实际操作交叉复核。复用五动词，不照搬强制分工、提交或发布流程。
- `interrogate`、`poteto-mode/playbooks/eval.md`：正式发现要有运行证据；新任务盲评与旧题回归分开。如何评估见 [P4](04-evaluation.md)。
