# Test Governance Contract

规范真相源：[Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E6%B5%8B%E8%AF%95%E9%80%89%E6%8B%A9%E4%B8%8E%E8%B5%84%E4%BA%A7%E6%B2%BB%E7%90%86) 定义意图、独立失败信号、测试层、资产清理、停止与执行授权。本文件只负责如何选择和记录。

授权失效与恢复边界统一遵循 [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md)。本文件只判断 Test Governance 语义和当前验证证据，不把机械 ref/格式变化自动视为新用户决定。

[RD Harness 套件架构](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/2026-09-01-ai-native-rd-skill-system/00-suite-architecture.md#canonical-object-schema-and-ownership) 保留 Profile、版本化对象、阶段所有权与 Execution Lane 的既有结构。测试选择策略统一消费 Testing Standards；阶段 Skill 声明 `produces`、`consumes`、`validates` 或 `escalates`。

### Governance Profile

| Profile | 适用范围 | 工件形态 | 默认执行 |
| --- | --- | --- | --- |
| `LOCAL_LIGHT` | 日常本地功能、明确缺陷和单个 Module 改动 | Test Intent、Test Change Set、Test Selection Result 作为一个 Stage Result 内的三个逻辑对象 | `AGENT_FAST` → `CHANGE_AFFECTED` |
| `GOVERNED_EXPANDED` | Contract 变化、认证、支付、Gateway、迁移、核心 Journey 和跨服务高风险 | 三个对象各自使用版本化 ref，并绑定 Review 授权 | 按风险使用 `CHANGE_AFFECTED`、`MAIN_FULL`、`NIGHTLY` 或 `RELEASE` |

Profile 在 STANDARD 的 Plan 入口确定。触发条件发生语义变化时升级到 `GOVERNED_EXPANDED`，并使当前 Test Change Set 重新进入 Review；仅有 commit、revision、JSON 格式或 ref 变化时，先按 Initiative Contract 比较语义。纯格式变化可沿用现有授权并记录当前证据；进度误写的受保护 ref 由 Review 恢复，不能改写旧 decision。

`rd-harness-auto` 的 `LIGHT` 是独立的交付模式：它不使用 `LOCAL_LIGHT` 代替 Initiative、Plan 或 Review。LIGHT 根据最终 diff 使用本仓库的 Focused/Affected/Full 选择规则，并在需要新增或修改测试时保留真实的回归依据；一旦需要版本化 Contract、授权 Unit 或受控 AIDLC 命令，升级到 STANDARD。

TDD 默认关闭：Test Asset Action 或缺陷修复本身不触发 TDD；只有任务或适用项目规则明确要求时，按 [TDD 启用边界](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#tdd-%E5%90%AF%E7%94%A8%E8%BE%B9%E7%95%8C) 执行。

### 三个逻辑对象

| 对象 | produces | consumes / validates | 必要字段 |
| --- | --- | --- | --- |
| Test Intent | Contract 负责新行为、Contract 变化和业务预期澄清；Plan 可为 confirmed bug、明确既有规则或预期清晰的 Test Card 创建 `LOCAL_LIGHT` intent | Review 校验依据与风险所有权 | `testIntentId`、`basisType`、`basisRef`、场景、业务风险、预期结果、`primaryLayer`、现有覆盖 refs |
| Test Change Set | Plan | Review 裁决并绑定开发授权 | `testChangeSetId/ref`、`testIntentRefs`、资产动作、计划命令、Change 与路径范围、unrun 风险 |
| Test Selection Result | Develop | Acceptance 按最终 diff 复核（触发时独立审查） | `testSelectionResultId/ref`、最终 diff ref、selected/run/unrun、精确命令、结果、失败分类、耗时、证据 refs |

`testGovernanceRef` 是开发授权统一消费的句柄：`LOCAL_LIGHT` 指向 `<planRef>#test-governance`，`GOVERNED_EXPANDED` 指向包含三个版本化对象 ref 的治理清单。该句柄复用现有 `planRef`，无需新增 hash。`unrun` 记录已计划且当前阶段未选择或未执行的稳定测试项、原因、触发条件和责任阶段。

### Canonical object schema and ownership

Test Governance 的 canonical 记录以一个 Change 为边界。`testGovernanceId` 是稳定逻辑主键，`revision` 是递增的语义修订号，`testGovernanceRef` 是授权时消费的具体版本引用，例如 `<testGovernanceId>@3`。版本引用承担可读版本定位，不承担 Git hash 的职责。

三个逻辑对象共享 `id`、`revision`、`owner`、`sourceRefs`、`validity` 元数据。`owner` 同时记录 `businessFactOwner` 与 `stageOwner`。

| 对象 | 生产者 | 必要领域字段 |
| --- | --- | --- |
| Test Intent | Contract / Plan | `basisType`、`basisRef`、场景、风险、`expectedOutcome`、`primaryLayer`、`existingCoverageRefs` |
| Test Change Set | Plan / Review | `testIntentRefs`、`assetActions`、`commands`、`scope`、`executionLane`、`unrunRisks`、E2E 准入字段 |
| Test Selection Result | Develop / Acceptance | `diffRef`、`selected`、`run`、`unrun`、`commands`、`results`、`failureType`、`duration`、`evidenceRefs`、`selectionDelta` |

`validity` 使用 `ACTIVE`、`SUPERSEDED`、`INVALIDATED`，并以 `supersedes` 或 `invalidatedBy` 保留替代和失效 decision ref。Test Governance 负责记录上表中的依据、预期、层级、资产动作、命令、范围、lane、E2E 准入及选择结果字段；是否构成语义授权变化统一按 Initiative Contract 判定。机械 JSON 格式变化保持原语义和 schema 约束并沿用授权；授权范围内的实现或测试结构缺陷沿用原 revision，并追加 Test Selection Result；Acceptance 的选择差异记录 `selectionDelta` 与 `unrun`。

Test Governance 的路径范围服从 Unit 的 `approvedScope.allowedPaths`。Domain Map `tasks[].paths` 和实际变更文件是任务执行与证据清单，分别核对并记录，不能扩大 Unit 权限。验证按受测候选、输入、依赖环境和断言范围判断有效性；同候选且断言匹配的完整结果可复用，历史 PASS 不能替代不同候选或环境的结果。

### Test Layer 选择

按 [标准：最低有效层与替身](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E6%9C%80%E4%BD%8E%E6%9C%89%E6%95%88%E5%B1%82%E4%B8%8E%E6%9B%BF%E8%BA%ABr3--r4--r6--r7) 选择 `primaryLayer`。将独立失败信号写入既有风险/场景记录；第二层记录 `independentSignal` 和 `whyPrimaryLayerInsufficient`。字段、对象版本与授权结构继续按上文维护。

### 正交维度

| 维度 | 枚举 | 用途 |
| --- | --- | --- |
| Test Layer | `STATIC`、`UNIT_COMPONENT`、`MODULE_INTEGRATION`、`CONTRACT`、`JOURNEY_E2E`、`EXTERNAL_MANUAL` | 表达风险主要由哪一层证明 |
| Execution Lane | `AGENT_FAST`、`CHANGE_AFFECTED`、`MAIN_FULL`、`NIGHTLY`、`RELEASE` | 表达测试在什么反馈周期执行 |
| Test Asset Action | `ZERO`、`ADD`、`MODIFY`、`MERGE`、`REWRITE` | 表达本次 Change 对测试资产的动作 |
| Test Card Evidence Tier | `Fast`、`Focused`、`Journey`、`External` | 沿用 Test Card 的证据裁决等级 |

`FOCUSED`、`AFFECTED`、`FULL` 是测试选择 Scope。Asset Lifecycle 的 `CORE/NIGHTLY/QUARANTINE/RETIRED` 状态由独立测试资产方案维护；本计划只消费已确认状态。

### 阶段责任链

```text
Accepted behavior / Rule / Contract / Confirmed Bug / Test Card
                              │
                              ▼
Contract or Plan ── Test Intent ──► Plan ── Test Change Set
                                                   │
                                                   ▼
Review ── validated set + planning commit + development authorization
                                                   │
                                                   ▼
Develop ── approved tests + business-flow-test + final diff ──► Test Selection Result
                                                   │
                                                   ▼
Acceptance ── selection reconciliation (independent when triggered) + evidence verdict
```

### 执行能力与验收交接

[business-flow-test](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/business-flow-test/SKILL.md)承接业务场景的准备串接、执行、
断言、证据及反馈。Develop在普通Acceptance交接前完成已选测试和本阶段required检查，
其中AIDLC executed verify由Develop执行；Acceptance复核绑定报告、选择及覆盖，
独立只读审查按项目、用户或风险触发。
缺口回原测试owner补验，产品/测试实现缺陷回连续Develop Worker，语义变化沿原Review。
原生单元/组件回归和完整门禁保持原入口；共享能力不改Test Intent或Test Change Set所有权。
直接验证已有流程使用原Issue/功能卡，无需构造STANDARD治理对象；LIGHT保持原精简记录。
同候选、输入和断言的有效结果可复用；跨候选的旧PASS不代签当前结果。

### 测试资产动作准入

1. 读取原始 AC/Rule/Reproduction，按 canonical 标准确认 Test Intent、Risk 和独立失败信号；先定位真实测试消费者/selection 与生产 caller，再搜索覆盖、依赖/mock seam 和重叠信号。
2. 按标准裁决复用或新增；新增将依据填入现有 `uncoveredRisk`、`nearestExistingTest`、`whyExistingCoverageInsufficient`、`expectedFailureMode`、`primaryLayer`，缺失返回 `NEEDS_CONTEXT`。
3. 清理时按标准记录 `KEEP/MERGE/DELETE/PROMOTE/DEMOTE` 裁决及替代信号，再映射到既有 Test Change Set 资产动作；两种枚举分别表示清理结论与工程动作，不改动现有 schema。纯 KEEP 且无需改测试可用 `ZERO`；其余按实际 diff 记录资产动作与裁决依据。
4. Review 核对范围与信号，Develop 按批准范围小批执行；缺陷回归提供修复前失败或等价故障变异证据。
5. 将实际选择、命令、run/unrun 与结果写入 Test Selection Result；Acceptance 按最终 diff 复核标准的停止条件和 required checks，风险缺口显式保留。

### 失败分类与断言权限

针对跨服务、启动或恢复意图，Review 与 Acceptance 检查测试实际经历的路径：

- Mock 的枚举、空值和 DTO 形状来自当前 Interface；恢复断言先触发真实失败，再恢复同一依赖并读回结果。
- 直接调用 handler、进程内 EventBus、持久化 Outbox 与 worker 自动投递分别记录。只消费到哪一层，证据就止于哪一层。
- 测试 Host 跳过的远程认证、种子或调度路径进入既有 `unrun`，注明恢复条件和责任阶段。启动前检查实际调用身份、凭据来源与数据库提交可见性；用户 API 令牌和机器启动凭据分别验证。
- 进程级环境变量用完恢复；共享环境或构建输出存在竞争时串行相关测试，保留首次失败。只对故障涉及的范围重跑。

验证证据关联 Git HEAD、相关 dirty 改动及命令结果。协调受测文件的写入者，在验证期间保持该范围稳定；同一 HEAD 和相同 dirty 文件名仍可能包含不同内容。源码对应关系不足时明确限制结论，并在范围稳定后补跑受影响检查。沿用现有 diff、checkpoint 和结果引用记录，无需新增内容 hash 或快照制度。

失败类型为 `BUSINESS_REGRESSION`、`TEST_DEFECT`、`EXPECTATION_OBSOLETE`、`CONTRACT_MISMATCH`、`ENVIRONMENT_DEFECT`、`FLAKY`、`UNKNOWN`、`NOT_APPLICABLE`。

- `BUSINESS_REGRESSION` 修复 Implementation，并保留修复前失败证据。
- `TEST_DEFECT` 允许修复测试结构，并记录缺陷证据。
- `EXPECTATION_OBSOLETE` 只由新 Contract、已批准 Decision 或明确需求变更授权；断言变更记录 `basisRef` 与 `expectationDelta`。
- `CONTRACT_MISMATCH` 返回 Contract 或 Review。
- `ENVIRONMENT_DEFECT` 与 `FLAKY` 记录可复现信息和隔离结果。
- `UNKNOWN` 返回 `NEEDS_CONTEXT`，停止自动修改测试或 Implementation。

### API 合同失败的诊断与交接

执行 [API 合同的入口与完整性](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#api-%E5%90%88%E5%90%8C%E7%9A%84%E5%85%A5%E5%8F%A3%E4%B8%8E%E5%AE%8C%E6%95%B4%E6%80%A7)。遇到合同失败，先记录 Schema 来源、测试目标、调用身份和失败 operation，沿实际 Gateway 路由、服务宿主与消费者核对访问入口；再区分路由未命中、认证/权限、业务拒绝和声明错配，提出最小修复。

Develop 复用现有合同执行器和 runtime reader，按批准范围修源并验证原失败及独立回归。Acceptance 回读总结果指向的当次各入口报告，核对预期/实际 operation、执行模式与失败状态；只有完整真实结果才能支持合同通过。缺口进入既有 Test Selection Result，READY、局部通过和历史报告各保留其范围。文档分组或 SDK 输入变化属于额外影响，按实际需求单独核对消费者，不由合同失败自动触发。

### Journey E2E 准入与执行

按 Testing Standards 的 Golden Journey 准入填写现有四项字段。Agent 优先复用适用 Test Card 与 `src/testing/runner/catalog-data.json`；缺少准入字段时保留为 `unrun`。

按 Testing Standards 第 1 节选择范围，再检查当前任务明确 E2E 授权和准入字段；缺授权记录 `NOT_AUTHORIZED` 与 `E2E_DEFERRED_BY_REPOSITORY_POLICY`，缺字段记录 `unrun`。获授权且准入完整后，先读取 dev-cli runtime 状态并消费控制面复用决定；同一 Test Change Set 复用已准备的 runtime、认证状态和测试数据就绪结果。每次 `test run` 接受控制面返回的 `runId` 并按其隔离证据；多个相关场景优先使用现有 registry scope，单个 Journey 风险使用一个 `criticalSpec`。

独立业务诊断使用 [标准：独立业务诊断与最终门禁](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E7%8B%AC%E7%AB%8B%E4%B8%9A%E5%8A%A1%E8%AF%8A%E6%96%AD%E4%B8%8E%E6%9C%80%E7%BB%88%E9%97%A8%E7%A6%81) 的显式入口，读取当次diagnostic结果；默认FULL、API合同完整性和Human要求保留。API/Browser准备依实际执行器选择，不以断言名称推断无浏览器依赖。

### 会员积分闭环的执行与恢复

`member-points-refund` 已在既有 registry 登记为显式选择的 `recorded-diagnostic`，
使用共享 recording runner 的顺序执行、summary 与 timing。它验证 API 业务事实；
UI、截图和录屏验收保持 `NOT_TESTED`。准备入口继续为 `66cafe-test-context-prepare`；
会员与运营复用各自 Profile，机器消费者和独立退款 Provider 使用同 run 的准备证据。

场景沿建单响应的 `orderId/orderNo`、支付尝试、checkout session、履约外部订单号、
原订单查询返回的退款决定推进。运营提交审批意图，系统产生结算事实，随后校验
原订单积分发放与关联回撤；Agent 不代替系统结算。关键写入前后持久化
`gate/member-points-refund-member-points-flow-debug.json`；成功写
`gate/member-points-refund-summary.json`。显式 `--diagnostic` 时上述文件写入同 run 的 `diagnostic/`，报告与录制上下文同步隔离，禁止覆盖正式门禁及 manual-latest。网络异常只输出脱敏类别和接口路径。

交易失败后先读这些锚点、原订单/支付/退款现状与错误报告，按实际状态恢复原订单。
请求超时且结果未知时用已记录的命令键、关联号和原查询入口核实；不得直接重跑整场。
该 spec 禁用 Playwright retries/repeat，registry 声明 `retryWholeScenario=false`，
gate 同时消费 CLI 和 `E2E_CRITICAL_SPEC` 的选择器并禁用整场 retry。它不进入默认 full 集。
实现维持普通返回值传递，首版省去持久断点、通用执行平台和自动新会话调度。

Q4=B 下只能交付代码、模拟 HTTP/隔离 fixture 的结果和真实运行缺口。真实凭据、
服务操作、交易写入、浏览器与 E2E 若已延后，保持延后；隔离 PASS 不改变功能卡
业务 verdict。范围内修复和对应回归继续执行，不重复询问已经确认的设计选择。

### 本地执行阶梯与核心指标

```text
Change
  └─ Profile
      ├─ LOCAL_LIGHT ────────┐
      └─ GOVERNED_EXPANDED ──┤
                              ▼
  basis → existing coverage search → Test Asset Action → one primaryLayer
                              │
                              ▼
              FOCUSED → CHANGE_AFFECTED
                              │
                 admitted E2E / Full trigger
                              │
                              ▼
                 failure classification
                              │
                              ▼
                Acceptance selection review
```

1. Develop 循环运行 `FOCUSED`，选择 `primaryLayer` 的最小相关测试。
2. 进入 Review/Acceptance 或交接前运行 `CHANGE_AFFECTED`，覆盖改动 Module 及直接消费者。
3. 仅在 E2E 准入字段完整且当前任务明确授权执行时运行受影响 `criticalSpec`；授权缺失记录 `NOT_AUTHORIZED` 与 `E2E_DEFERRED_BY_REPOSITORY_POLICY`，字段缺失记 `unrun`。
4. 依据 Testing Standards 第 1 节核对 FULL 触发与必需检查，按停止规则结束或记录 `escalationReason` 后扩大验证。

Stage Result 记录 `feedbackDurationMs`、`selection(primaryLayer + scope)`、`testAssetDelta` 和条件式 `escalationReason`；发生重试时追加 `retryCount`。前三个真实 Pilot 只采集观察数据，Pilot 完成后再决定 P50/P95、queue time、flake rate 和硬时间门禁。

### 执行能力成熟度

| 状态 | 判定 |
| --- | --- |
| `DEFINED` | Profile、对象、决策表、精确仓库命令和结果格式已定义 |
| `PILOTED` | 后续真实开发中依次完成一个前端 Module、一个后端 Module 和一个满足 E2E 准入的纵向切片，问题已回写 |
| `ENFORCED` | 对应 lane 具备选择器、结果工件和流水线裁决，并通过试点门槛 |

当前计划交付 `DEFINED`。Pilot 只从具备清晰 `basisRef` 的真实需求变更中选择；样本齐备前保持 `DEFINED`。

后端试点通过 `scripts/delivery-gates/shared/scripts/aidlc_delivery_adapter.py --backend-delta` 调用已有合同校验与后端差量裁决，参数见 handbook。
