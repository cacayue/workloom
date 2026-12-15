---
type: dev-plan
issue: 347
related_issues: [348]
milestone: M1.7
track: delegation-ui-surface
status: active
code_status: implemented
verify_status: passed
prs: [367, 368, 369]
created_at: 2026-12-13
updated_at: 2026-12-15
---

# M1.7 Wave 3 · 委派任务行、成员导航与完整子会话

[F4-A.6 审阅入口与实测记录](../../work/m1.7-f4a-delegation-ui-story-and-signoff.md#验收证据) · F4-A.6 已获人工签字，#348 复用同一套组件接线。

## #347 如何与 Wave 2 并行

原稿基线 11a7d360，已备份后快进到 milestone/m1.7 @ 63960d84，使用 Wave 1 已合入的目标发现、追问、写权限和异步结算契约。原报告抽屉只作为参考，不作为完整子会话的验收样例。

| 时点 | 可展示的操作 | 验收读回 |
|---|---|---|
| 现在 · B2、G1、G6 | 选择并清除本次目标；连续派发两项，中间再插入普通消息；另演示拒派 | 默认模型不变；只合并相邻成功项，隐藏已匹配的重复工具行，失败保留原位与下一步，不虚增成员 |
| 现在 · G2、G3、G4 | 从活跃列表切换两个同模型成员，在右侧并排查看并关闭，窄屏单栏返回；结束后从历史打开 | 逐个核对父级原指令、成员工具、回复、变更和后续对话；追问展示排队或插话，旧结果仍可追溯；原生观察不出现输入框 |
| 检出样例 · G3 | 查看两个成员对同名文件的差异 | 检出、基线与变更分别匹配，切换不残留上个成员的内容 |
| 子快照样例 · G5 | 在父行发现两个待办，定位原问题并回答，再由有权用户处理审批 | 活跃数与待办数分开；只移除已处理项，重复答复不重复执行，Agent 无代批入口 |

上表按实际契约分批制作 Story。缺字段时记录上游缺口，不把拟议字段写进 fixture；受影响场景补齐前不提交整组签字。正常态只给任务名、单一状态和必要时间，展开后能追溯父子交互与成员内部过程。人工评审记录候选版本、Story ID、双主题与窄屏截图、反馈和复验结论；未解决反馈保留在 #347。只有用户明确签字且所需真实契约可用，#348 才开始接线。

## 目标边界与授权

- **对应本地工作项**：
  - 切片 1（先行，停在人工 UI 签字闸门）：[F4-A · `@Agent` 入口、任务行、成员导航与完整子会话同构 UI 及页面级 Story](../../work/m1.7-f4a-delegation-ui-story-and-signoff.md)
  - 切片 2（依赖 `F4-A` 人工签字）：[F4-B · 签字后真实路由与 Host 接线、双流订阅及 4A 实页验真](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)
- **设计方案（F4-A.6 已签字）**：
  - **1A（成员悬浮卡与并排对话）**：成员问题与审批使用正式对话的 `composerLead` 和 `RuntimeRequestDock`，在输入框上方按来源原地处理，消息流仅保留只读记录。宽屏在右上角展示 280px 成员卡，打开任务后保留原对话，右侧并排展示成员对话。窄屏改用弹出列表与单栏返回。两侧复用消息流与完整编辑器，按会话保存草稿和滚动位置。
  - **2A（按任务展示可用性）**：按实际目标、权限、工作区及驱动能力判断。F4-A 仅用经过契约校验的 props，F4-B 接真实服务。新范围按 M1.7 的 B2、G1–G6 验收；原稿不算签字。
- **明确不做（Non-Goals）**：
  - 不另建工作流引擎或隔离巡检面板；不向无子线程的记录提供虚假导航。
  - 不在 `apps/desktop` 新增或维护自动化断言测试套件（desktop 固定 4A 实页验证）；
  - 不在 `F4-A` 阶段调用或修改真实 Host API、数据库或后端业务逻辑；未获 `F4-A` 人工签字不得进入 `F4-B`。

## 设计与分析索引

- 里程碑验收口径：[docs/milestones/M1.7.md](../../milestones/M1.7.md)
- 架构规范：
  - [docs/architecture/03-workbench-and-tools.md](../../architecture/03-workbench-and-tools.md#composer-只编辑对话输入)
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#三区-ui-职责分工)
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#实施验收场景目标)
- 前置契约与控制面基线：
  - [packages/contracts/src/runtime/delegation.ts](../../../packages/contracts/src/runtime/delegation.ts)
  - [docs/plans/2026-12-13-m1.7-f3-delegation-contracts-and-api/PLAN.md](../2026-12-13-m1.7-f3-delegation-contracts-and-api/PLAN.md)
- UI 设计与验证流程：
  - [.agents/skills/workloom/workloom-ui-design/SKILL.md](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md)
  - [.agents/skills/verify/USER-JOURNEYS.md](../../../.agents/skills/verify/USER-JOURNEYS.md)

## 开发前四项检查

1. **归属与模块化边界**：
   - **Composer 触发与目标胶囊（`apps/desktop/src/features/thread/`）**：扩展 `composer-trigger.ts` 与 `composer-trigger-menu.tsx` 支持 `@` 菜单「执行者 / 文件」分组；新增独立的委派目标胶囊纯展示组件，草稿态归属 `draft-store.ts`，与主线程默认模型选择器（`model-preferences`）严格解耦。
   - **原线程内联委派卡（`apps/desktop/src/features/thread/`）**：新增独立的纯展示/同构组件挂载于 `conversation-stream.tsx` 对应 `parentRunId` 下，不把委派卡片逻辑内联塞进已较大的流渲染文件。
   - **成员视图**：按任务在右侧打开同一套聊天组件，保留返回、活跃与历史导航；订阅按线程隔离。
   - **契约依赖**：F1 任务树、F2 目标与来源、F3 通信与快照、F5 授权环境。契约缺口由相应 Feature 补齐，不用伪造字段绕过。
2. **实现选择与关键权衡**：
   - **共用编辑器**：复用 `UnifiedComposer` 的模型、权限、主操作与编辑控件。只按真实权限和运行状态调整可用操作，不为成员另建简版输入框。
   - **复用 F3 双流 SSE 与单库控制面**：父线程走现有 `/api/threads/:parentThreadId/stream` 接收 `delegationUpdated`；子线程仅在侧面板或主视图选中时按需订阅 `/api/threads/:childThreadId/stream?afterSeq=...`，父子各自维护独立 `throughSeq`；桌面读结果严格走 `threads.readDelegationResult`（服务端 `readonly_view`），绝不触发父消费核销。
   - **2A**：目标可用性区分托管与原生、可发送与可写。禁写能力只用于要求只读的任务。
3. **多阶段状态与非法转换**：
   - **任务结果与会话状态**：
     - 活跃态：`queued` / `starting` / `running` / `blocked`（按当前尝试的提问或审批显示等待原因，不直接展示阻塞码）/ `recovering` / `awaiting_restart_continuation` → 允许一键取消；
     - 已结算态：停止计时并撤下取消，任务按本次运行显示已完成、已取消、运行失败或已中断。成功后可追问的成员显示空闲，仅观察成员保留已完成。
     - 结果交接：待读取、处理中、已消费、中断可重读及读取时间只用于后台恢复，不改变成员状态、任务结果或对话内容。
     - 只读核验只提示异常，不显示正常态标签；开发变更提供 Diff 入口。
     - 未派发留在原消息，不计为成员，优先说明下一步，技术码按需查看。
   - **交互**：托管成员可续写，原生观察显示返回入口。提问和审批按真实权限呈现。取消防连点，以服务端裁决为准。
   - **独立计时**：父唤醒消费 Run 与子 Run 各自按本 Run `startedAt` 独立计时，禁止继承旧 Run 的起始时间。
4. **旧入口退役**：
   - 本切片为 M1.7 首次开放的 `@Agent` 委派 UI 表面，无旧委派 UI 路径需退役；`F4-A` 阶段不生成临时一次性草图留仓，直接产出同构 TSX 并在 `F4-B` 原位接线复用。

---

## 实施步骤

### 切片 1：F4-A（同构 UI 与页面级 Story，停在人工签字闸门）

1. **设计规范与原语对齐**：对照 `ui-design/DESIGN.md`、`docs/product/glossary.md`、`apps/desktop/src/i18n/` 与 `apps/desktop/src/components/ui/`，确定委派卡片/抽屉的术语、徽章色与 i18n 键值（不写死裸颜色与原生 `<select>`）。
2. **Composer `@Agent` 分组菜单与目标胶囊**：扩展 `composer-trigger.ts` / `composer-trigger-menu.tsx`，支持「执行者 / 文件」分组与 2A 能力可用性提示；新增本次委派目标胶囊组件（可清除、不改变主线程模型）。
3. **原线程任务行、成员导航与完整子会话**：
   - 任务名优先，匹配去重、同轮相邻分组、独立计时、父行运行数与待办定位；
   - 从成员进入独立聊天流，验证同模型不同任务的指令、工具、回复与变更不串台，无子线程时仅展示摘要，嵌套与远端不作为本期派发能力。
4. **独立计时核对**：检查并收口 `turn-run-details.tsx` / `conversation-stream.tsx` 的 Run 计时逻辑，确保唤醒 Run 与子 Run 均独立计时。
5. **页面级 Story 与签字包取证**：
   - 编写经 `@workloom/contracts` 校验 fixture 驱动的 `*.stories.tsx`，覆盖全状态矩阵、双主题（Obsidian / Vellum）与 `400×900` 窄屏；
   - 执行 `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build` 与 `pnpm ui:inspect --story <id> --snap --tree`；
   - **停在人工签字闸门**，等待评审人签字后再进入 `F4-B`。

### 切片 2：F4-B（签字后 Dev 接线与 4A 实页验证）

1. 核对 F1、F2、F3、F5 对应真实能力；接入发送、提问、审批和取消。
   - 复用 F2 目标发现结果，分别判断目标可达性与任务权限；不能仅凭只读能力禁用开发目标。
2. **会话导航接线**：任务行和成员列表打开右侧会话，窄屏切换当前对话，返回时恢复原草稿与阅读位置。问题和审批按子线程、尝试和请求标识分别处理。
3. **Composer 与控制面 API 接线**：
   - 接线 `draft-store.ts` 与 `threads.send` / `threads.launch` 透传 `delegationTarget`（发送后清空本次目标，不改主线程模型）；
   - 接线 `listDelegations`、`readDelegationResult`（只读查看，不核销）与 `cancelDelegation`。
4. **双流同步与主侧栏防御**：
   - 补齐 `thread-reducer.ts` 对父快照 `delegations`（含 `notDispatched`）的同步；
   - 实现切换到成员对话时的按需 SSE 订阅（`/api/threads/:childThreadId/stream?afterSeq=...`，独立 `throughSeq`，最后一个视图离开时退订）；
   - 按父子关系过滤主侧栏，不能用文件权限推断成员身份。
5. **4A 实页验真与 L2 门禁**：
   - 补齐 M1.7 委派 4A 旅程卡并执行真实页面交互取证（覆盖并行开发、原成员追问、原生观察、提问审批、真实复核、取消与拒派、中断重读与独立计时）；
   - 运行 `pnpm run check && pnpm test` 全绿。

---

## 验收与旅程映射

- **变更与验收条款**：[M1.7.md F4](../../milestones/M1.7.md) & [09-orchestrator.md 实施验收场景](../../architecture/09-orchestrator.md#实施验收场景目标)
- **旅程卡片与缺口**：[F4-B 旅程与实页记录](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md#验收证据)已覆盖真实派发、追问、取消及未派发。原生提问与单次审批、双流断线恢复、权限拒派和消费中断后重读均已实测。原生代理投影按 M1.7 范围延后，观察视图仅计 Story 验证。
- **分层验证位置**：
  - `F4-A`：Storybook 全状态矩阵 + `pnpm tokens:check` + `pnpm run check:fast` + `pnpm storybook:build` + `pnpm ui:inspect` 截图与 a11y 树 + **人工 UI 签字**；
  - `F4-B`：4A 实页端到端取证（真实 Host + 浏览器）+ L2 全量门禁 `pnpm run check && pnpm test`。
