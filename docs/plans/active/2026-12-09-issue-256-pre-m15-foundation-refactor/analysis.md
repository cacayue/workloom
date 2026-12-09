# 分析范围：Workloom 遗留根源问题与 M1.1–M1.4 演进诊断

## 分析范围与基线

- **仓库基线**：`milestone/m1.5`（诊断基线 `9f0deef4`，落盘基线 `45d7c896`；`dev` @ `0184f01e`）。
- **样本覆盖**：
  - T3 历史线程（2026-11-24 至 2026-12-09）：检索近 200 条主线程，精读 23 条高信号线程（覆盖阻塞/失败、架构与测试讨论、全仓审查整改、迁移故障与 M1.4/M1.5 收口）。
  - Git 历史：近 361 笔提交与 M1.1–M1.4 全量合并范围（M1.1 121 提交、M1.2 10 提交、M1.3 172 提交、M1.4 104 提交），核对 20 篇 ADR、42 份归档计划及全部核心源码与 `scripts/`。
  - 外部方法论与参考对照：Lauren Tan（`@poteto`）《All Code Is Slop (Except Mine)》、《pstack》原始实现与《How I Use Cursor》；`opencode-rune` 4A 视觉眼睛路线；`global-operating-system`（GOS）测试标准与证据契约。

## 核心结论

### 观察（一手事实）
1. **体量失衡**：剔除 `codex/_generated/`（102,714 行）后，手写生产源码为 **23,152 行**（`contracts` 1,456、`provider-core` 518、`server` 9,490、`desktop` 11,565）；而 `scripts/`（非测试）4,250 行、`docs/` 12,953 行、`.agents/skills/` 164,262 行。近 361 笔提交中 174 笔（48.2%）触及治理/文档/技能/计划/门禁；M1.3 的 21 个归档计划包中有 12 个为 Governance。
2. **机械检查错位**：`flow-context.mts` 禁止切片改 `docs/plans/README.md`，而 `archive-plan.mts` 又硬要求 `## 当前计划` 已有登记行（导致 `#84/#246/#248/#251` 反复报错）；但 `archive-plan.mts` 却不校验 `verify_status` 非 `pending`，`check-repo-conventions.mts` 跳过 `docs/plans/archive/`，导致 M1.4 8 个能力槽中 6 个先合码归档后集中补跑实页验收。
3. **清理与门禁盲区**：`delivery.mts` 只认 `git branch --merged` 且仅清理 `.worktrees/` 空残留，无法识别 GitHub Squash Merge；`check-repo-conventions.mts` 在 16 天内经过 29 笔提交滚雪球到 **470 行**（25 条 `C*` 规则），却未对 `apps/server` 跑完整的 `guardImports`。
4. **验证最后一米断点**：[ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 确立了前端 4A 闭环，但第四层（真实 Host + 真实长对话）没有固化可复用取证脚本，导致大验收时手写一次性 `verify-m14.mts` 验完即删，`#226` 折叠逻辑上线即在 `#251` 推翻。

### 推断（归因判断）
- 反复出现的返工并非“缺少规范文档”，而是**高风险边界未下沉到架构/类型/运行时证据**，反而在低价值排版与脆弱正则上堆砌了过多规则。
- 若不在 M1.5（Pi 多驱动）与 M1.6（编排器）铺开前清理 6 个结构根因，后续新增 Provider、编排状态与持久化演进会沿现有穿层与热点文件成倍放大耦合。

### 未知（待执行期补齐）
- `projects.*` HTTP 路由在 M1.5/M2 阶段的目标访问模型（仅本机单用户 vs 需主体隔离）待业务拍板。
- 5 个冲突上游 Skill 在各宿主（T3 Code / Codex / Claude Code）中的实际自动发现路径需在 Step 1 实测确认。

## 源码调用链与证据锚点

| 根因域 | 关键源码 / 脚本锚点 | 暴露的结构缺陷 |
| --- | --- | --- |
| **Server 跨层与双入口** | `apps/server/src/persistence/runtime/queue-store.ts`<br>`apps/server/src/persistence/runtime/execution-store.ts`<br>`apps/server/src/persistence/runtime/runtime-store.ts`<br>`apps/server/src/runtime/thread-event-bus.ts`<br>`apps/server/src/transport/http/http-server.ts`<br>`apps/server/src/transport/http/routers.ts`<br>`apps/server/src/runtime/run-executor.ts` | `persistence` 反向值导入 `runtime/*`（14 处）；`thread-event-bus` 绕开 `runtime-ports.ts` 直连 `persistence/*`；`transport` 直连 `persistence` 与 `providers`；`RunExecutorShape` 并存生产入口（`dispatchClaimed`/`cancelRun`/`respondToRuntimeRequest`）与测试旧入口（`dispatch`/`interrupt`/`respondToRequest`）。 |
| **Desktop 状态热点** | `apps/desktop/src/features/thread/Threads.tsx`<br>`apps/desktop/src/features/thread/conversation-stream.tsx` | `Conversation` 接 16 个 props、混管 4 套互相覆盖的状态（`localDraft`/`draft`/`edit`/`threadUpdate` + `cooldown`/`requestedStop`）；历史与流合并未纯函数化；近 120 提交各修改 15 次。 |
| **契约与错误割裂** | `packages/contracts/src/index.ts`<br>`apps/desktop/src/features/thread/api.ts`<br>`apps/server/src/shared/runtime-errors.ts`<br>`apps/desktop/src/i18n/resources.ts` | `C2` 单桶导出成冲突热点（12 次/120 提交）；`C12` 禁 `.transform/.default/.optional` 逼出前后端手写 `=== "true"` 与响应体动态删字段；`RuntimeError` 硬编码 25 条中文，与 `RunExecutorError` 双体系并存。 |
| **SQLite 迁移脆弱** | `apps/server/drizzle/` | 历史迁移曾因事务内 `PRAGMA foreign_keys=OFF` 不生效及 `title NOT NULL` 拷贝旧 `NULL` 崩溃而被迫删库重置基线，缺少非空旧库回放护栏。 |
| **交付与门禁冲突** | `scripts/flow-context.mts`<br>`scripts/archive-plan.mts`<br>`scripts/delivery.mts`<br>`scripts/check-fast.mts`<br>`scripts/check-repo-conventions.mts` | `flow-context` 与 `archive-plan` 规则互殴；`archive-plan` 放行 `verify_status: pending`；`delivery` 不识 Squash Merge；`check-repo-conventions` 单文件 470 行耦合 25 条规则，且 `C17/C18` 过紧诱发绕行。 |
| **Skill 冲突与发现面** | `.agents/skills/sources.json`<br>`.agents/skills/quality-and-rigor/interrogate/SKILL.md`<br>`TODOS.md` | 5 个上游技能（`to-spec`/`to-tickets`/`diagnosing-bugs`/`correct`/`research`）自带越权写盘/改测试指令；`interrogate` 引用不在 7 项映射中的 `in-your-own-words`/`arena`。 |

## 根因与约束

1. **为什么口头红线必然失效**：代码库里已有的穿层或绕行写法比 `AGENTS.md` 中的文字更有传染性；只有把约束下沉到依赖检查、唯一端口、非空回放与实页证据包，才能让后续会话自动纠错。
2. **本仓硬约束边界**：核心包写测仍须遵守 4B 明确授权边界；桌面端继续遵守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 4A 不建断言套件；子工作区不写 `PROGRESS.md` 与 `docs/plans/README.md`。
