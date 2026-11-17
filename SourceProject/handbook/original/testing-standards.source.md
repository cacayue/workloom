# Testing Standards（Source of Truth）

适用范围：前端单测、后端测试、运行态浏览器验收，以及延后 E2E 的 worktree 端口隔离流程。

## 测试选择与资产治理

本节是 Test Intent（测试意图）、Unique Failure Signal（独立失败信号）、Lowest Effective Layer（最低有效测试层）与 Stop Rule（停止规则）的唯一规范真相源。Agent 入口保留引用，rd-harness 保存执行步骤；历史计划保留其快照与批次证据。

### 前端行为的阶段交接

对涉及前端交互的改动，沿用 UI 或 Page UI 记录的可观察结果和既有验收项。按本次影响选择检查，并写入当前阶段已有产物：

| 阶段 | 执行与交接条件 |
| --- | --- |
| Contract | 涉及写入、权限或跨组件同步时，明确执行身份、数据由谁维护、成功后哪个消费者更新，以及从哪里读回结果。例如 SKU 写入后，父列表显示同一商品的新值。 |
| Plan | 将受影响行为映射到已有测试或检查。标明可准备的起始数据、操作与预期；已有覆盖足够则直接复用，有具体缺口才按下节规则补断言。 |
| Develop | 按交接选定的骨架实现。Bug 先记录可复现的对象、身份和操作序列，修复后按相同条件复验；检查受影响调用方，记录未运行项及原因。 |
| Accept | 按验收项关联证据：组件状态与事件用组件检查，用户路径用已授权的浏览器操作，持久化承诺按同一业务对象读回。局部失败从受影响的检查恢复；复用证据前核对其候选版本、相关差量、身份和数据条件。 |

视觉取证按目标区域选择视口。普通截图遗漏必要内容时，在同一会话定位实际滚动容器并分段采集；虚拟列表记录目标行身份，弹窗单独采集。保留原图，拼接时核对重叠、固定表头重复及漏行。多个视觉方案确需取舍时，可用有证据的评分辅助选择；各业务验收项仍按约定行为判定。

### 意图与新增准入（R1 / R2 / R5 / R11）

代码变化本身不构成新增测试的理由。新增前在既有计划或结果中回答：Test Intent 保护什么行为；Risk 指出可能漏掉的真实回归；Unique Failure Signal 提供什么现有测试无法可靠提供的信息；Existing Coverage 指向已有覆盖；Lowest Effective Layer 指定最便宜、稳定且足以观察行为的层级。Risk 或独立失败信号无法说明时默认不新增，已有可靠覆盖时默认复用。

Test Intent 优先来自 Acceptance Criteria、Business Rule、Bug Reproduction、安全/数据/兼容风险和既有回归证据。禁止只从新实现结构反推镜像测试。复杂或高风险任务使用独立 QA/Review Agent 时，应给其原始验收条件、规则和复现依据；本规则不强制启动第二 Agent。

跨层保留同一业务主题须说明各层独立信号及主层不足：例如 Unit 保护退款分摊计算，Integration 保护持久化与事件/账本结果，E2E 保护顾客完成退款链路。重复证明同一实现细节或可观察结果的测试进入 MERGE/DELETE 候选。Coverage、用例数、文件数和耗时用于发现盲区与衡量变化；它们不能单独证明质量或触发补测，禁止为追 coverage 添加镜像测试。

### TDD 启用边界

TDD（先写失败测试再实现）只在任务明确要求或适用项目规则明确启用时执行。默认关闭：Bug 修复、测试资产修改（`ADD`/`MODIFY`/`MERGE`/`REWRITE`）和新功能实现本身都不触发 TDD。

未启用时仍须记录原问题的输入、步骤与预期，完成后在同一场景复验，并运行当前 diff 的必需回归与 required checks。启用时保留完整红绿循环：测试必须因预期原因失败，再做最小实现使其通过。是否启用不改变新增测试的独立失败信号准入。

### 最低有效层与替身（R3 / R4 / R6 / R7）

每项风险指定一个 `primaryLayer`；每个意图选择最低且可靠的测试层，按风险需要升级；无需机械遍历 Unit → Integration → E2E。

| 行为或风险 | 首选层级 |
| --- | --- |
| 类型、依赖、结构、静态规则 | STATIC |
| 纯计算、policy、parser、状态转换 | Unit（UNIT_COMPONENT） |
| Vue composable、交互状态机、表单校验、错误恢复、权限/loading/disabled 转换 | Unit 或 Feature/Component（UNIT_COMPONENT） |
| 纯视觉、间距、颜色、圆角、简单布局、文案微调 | 默认不新增 Unit；视觉按需 Browser/Human |
| API + Application + 持久化、事务、租户、认证合同 | Integration / Contract（MODULE_INTEGRATION / CONTRACT） |
| 跨内部模块且可由 API/应用层稳定观察 | Integration |
| 登录、checkout、payment、refund、关键会员链路 | 满足下述准入的少量 Browser / E2E（JOURNEY_E2E） |
| 探索性页面、视觉、Console/Network、一次性复现 | Browser QA；外部设备或人工体验使用 EXTERNAL_MANUAL |

UI 测试应断言用户可见行为与稳定合同。`component.vm`、内部 class/DOM 结构和 DOM implementation snapshot 仅在它们属于显式合同时使用。UI 文件数、组件数、行数与 coverage 数字本身不决定测试数量。

纯领域逻辑可用 Unit；应用/持久化合同优先使用真实内部实现和受控真实依赖。外部系统、不可控 provider、第三方支付/消息/设备等所有权边界可 fake/mock。将内部 Repository/Application/DB/Tenant/Serialization 全部替换后仅检查调用次数，不能宣称真实集成覆盖；调用本身属于合同时，interaction test 才有独立价值。依赖选择仍受现有基础设施和成本约束，不强制连接完整 runtime。第 8.8 节的真实后端要求继续适用于 E2E。

长期 E2E 仅保护高价值或高回归代价、低层无法可靠证明、账号/数据/环境可稳定重建、失败可解释且维护成本值得的 Golden Journey。Browser QA/人工验收中的稳定、反复出现且值得长期保护的行为才可 PROMOTE → E2E。准入记录 `journeyRef/acceptanceId`、`seamRisk`、`whyLowerLayerInsufficient`、`criticalSpec`；缺字段保留 unrun。执行继续满足当前任务明确 E2E 授权、runtime/账号/数据前置及下文控制面要求。

### 停止与扩大验证（R8）

有界 Bug 修复先记录原问题的输入、步骤与预期，修复后重复同一场景，并对照修改前已读取的规范条款与现有参考检查实际 diff。三项证据齐备后立即报告“修复已验证，待人工验收”，停止追加测试和扩展修复；独立发现记录为后续事项。

扩大验证须给出具体失败、受影响调用方或适用门禁条款，说明它如何影响原问题或本次改动，以及最小补充范围和停止条件。追加测试还须满足上述独立失败信号准入。泛化风险、覆盖率提升、相邻问题和可选文档均不自动扩大本次范围；Human/Issue 明确授权的新增目标另行纳入。

本规则保留第 1 节的 FULL 触发条件、安全要求和必需检查，并按实际阶段适用：本地修复交接、正式提交/合并/发布分别报告状态。仅由正式交付阶段触发的检查在进入该阶段时执行。当前阶段必要检查受阻时，立即交接已验证范围、unrun 项、原因与所需信息，保持对应 verdict 为 BLOCKED；原场景通过不能代替未执行门禁。一般开发任务在选定意图及当前阶段适用检查通过后停止扩测。

### 清理裁决与安全删除（R9 / R10）

清理裁决统一采用 KEEP、MERGE、DELETE、PROMOTE（提升到更有代表性的集成/用户链路）和 DEMOTE（昂贵 E2E 下移到可靠低层）。每项记录 Test Intent/Rule、当前层级、独立失败信号、真实依赖/mocks、重叠覆盖、删除或合并的 replacement signal、before/after selection、focused verification 和 unresolved risk。

优先将“实现耦合 + 无独立失败信号 + 同一业务行为已在别处可靠覆盖”的测试列为 DELETE/MERGE 候选。删除前必须核查实际消费者、独有输入/断言及替代失败信号；功能退役须有退役依据和消费者迁移证据。仅凭旧、多、慢、mock、UI、snapshot 或“已有覆盖”不能直接删除。

按小批次执行：确认合同与当前源码/选择器 → 保存基线 → 先迁移独有信号 → 合并/删除 → 按相同选择口径验证并对账 → review。比较规则、层级、输入、断言、真实依赖、入口与配置；抽取共享 helper 后保留具有独立 endpoint/tenant/origin/baseURL/provider 风险的消费者/project 注册。删除前数量 − 已裁决删除数量 + 新增/展开变化 = 删除后数量；发现、跳过、未执行和执行结果分别记录。新增覆盖缺口阻断该批完成。沿用现有 helper 和记录载体，保持输入、动作、预期可直接阅读。

### 最小 Test Selection 记录

普通任务在既有计划/结果中简写：Test Intents；Existing Coverage；New/Changed Tests（none 或测试及其独立信号）；Verification Scope（FOCUSED、AFFECTED/REQUIRED、FULL 的 NOT_REQUIRED/REQUIRED 及原因、Browser 范围、E2E 的 NOT_AUTHORIZED/NOT_REQUIRED/AUTHORIZED 及依据）；Stop Condition 与未解决风险。复杂功能或清理任务展开上述字段。微小改动无需独立文档，也无需新 registry、schema 或编号服务。

## Assertion 与 Evidence Contract

### 可重复执行与历史证据

测试针对当前源码和本轮准备的数据执行，预期来自业务规则。正常执行不得依赖某次历史运行的固定日期、runId、镜像摘要、文件哈希、源码文件数量或规划审批提交。历史报告与批准记录保留原义，仅供追溯；源码修复和重构后重新执行测试并生成新结果。

证据有效性按受测差量、输入配置、依赖环境和断言范围判断：无关提交不自动使当前结果失效；运行态或依赖环境变化只使受影响的断言失效，阶段必跑检查照常执行。

fixture 或场景执行器负责准备、执行、断言和输出。manifest 是执行流程生成的工件，禁止要求操作者人工拼装它才能启动测试。环境地址、受测身份与必要凭据属于运行输入；版本、操作ID、原始请求响应、采集窗口和文件哈希由本轮流程记录。校验本轮来源、完整性及一致性，历史值不作为可执行资格。

Bug 修复先复现再用同场景验证；重构保留业务断言并更新测试接线；业务合同变化同步实现、调用方和预期。固定算法测试向量、schema 版本、真实权限/租户隔离及环境安全检查继续按其实际用途保留。已有 `source/runtime/all` 入口保持，不新增绕过开关；执行器尚未实现或真实依赖缺失时明确报告未执行，不能用历史结果或合成证据宣称通过。

以下四条不变量适用于各测试层，使用现有 verdict 与 Failure Type。记录复用任务结果、Task Card 或 run 工件。

- **I1 — Assertion → Scope → Evidence → Verdict**：每个 PASS/FAIL 绑定断言、范围、必要证据及证据充分性。来源、身份、revision/run 与观察窗口须匹配；证据缺失或不完整只阻断依赖它的断言，其他独立 DOM/readback 断言按自身证据裁决。产品 FAIL 需要对应产品断言失败证据；工具、环境、证据故障按已有 Failure Type 归类，未知原因保留 `unknown`。适用的 required validator ERROR/FAIL 必须阻断对应验收；可选报告生成失败单独记录。
- **I2 — Capture covers behavior lifecycle**：State（DOM、URL、最终业务值）采用 `action → inspect/readback`；Event（请求、Console、异常、WebSocket、性能事件）采用 `start capture → action + continuous drain → final drain / finish pending → validate`。按实际 adapter 能力等待待完成采集并保留来源与窗口。bounded history 淘汰的事件无法假定通过事后 pagination 恢复；`hasMore=false` 仅说明当前可读队列已读尽。容量与 cursor 语义以实际 driver 为准。
- **I3 — Artifact carries evidence; summary carries navigation**：大型或跨进程/跨会话证据按既有脱敏合同持续持久化，走 `raw evidence → artifact → validator → summary/index/failure subset/selected chunk → Agent`；工具返回与模型上下文只是观察/传递边界。按来源能力校验 count、sequence/cursor、窗口、continuity、truncated 与必需通道，并确认交接方能读取工件。hash 证明工件一致性；采集完整性另需窗口与丢失检查。原始计数、可解析 JSON、截图数量或摘要声明均不能独立证明完整观察。
- **I4 — Every attempt is traceable**：retry/recovery 保留 attempt number、original failure、failure reason、artifact refs、final result 和 flake/recovery marker，恢复后证据仅支持对应范围。沿用现有 `flakeSuspect` 和放行政策；各执行器尚未满足留痕合同时，在结果中显式记录缺口。

### 按 Test Intent 选择 Evidence Contract

以下 Evidence Contract categories 用于按 Test Intent 选择一个或少数适用的证据合同。沿用现有 Test Tier、verdict、schema 和流程；禁止将五类分类转成每任务必跑的五个阶段。执行前固定 assertion、scope 与 required/diagnostic evidence，结果出来后不得为放行降级 required。

| Evidence Contract category | 必要证据与适用边界 |
| --- | --- |
| Post-action state（操作后状态） | 同目标身份、页面与动作后的 DOM/URL/业务 readback；持久化断言追加刷新或重新读取。管理员身份正确等状态断言按这些证据裁决。 |
| Specified request completion（指定请求完成） | 动作前建立监听，关联指定 URL/方法/请求身份与响应，等待完成并检查所需响应语义或业务 readback；请求头观察和 HTTP 200 单独不足以证明业务完成。 |
| Complete-window no-error（完整窗口无异常） | 适用于“整个观察窗口不存在某类错误”的否定性断言，例如整个登录过程没有 Runtime Exception。明确通道、过滤条件、起止窗口、同页来源、drain/finish 与丢失可见性；必要窗口或通道不完整时保持 BLOCKED。 |
| Visual（视觉） | approved source、同身份/数据/viewport/DPR/font/theme 状态、实际图像与必要交互；结构 validator 通过不能代替实际看图。 |
| Collector correctness（采集器正确性） | 完整性验证使用独立生产端 expectedCount/sequence oracle、来源窗口、落盘连续性及结束证据，检查丢失、重复、污染、pending 和 early-close。压力数量来自该 collector Test Intent。 |

独立生产端 expectedCount/sequence oracle 的强制要求适用于 collector completeness 合同；普通业务状态断言按自身证据裁决，无需全页面事件总数。完整健康 assertion 继续要求完整窗口与必要通道。功能、健康、视觉分项记录，整体完成继续满足现有 required health、FULL、E2E、QA 与 Human gate；本分类不改变既有任务 AC 或授权。

### Browser collector 完整性补充

在 collector completeness 合同内，宿主 `truncated=false` 只代表未报告截断；完整性同时依赖独立生产端数量/序列、来源窗口和采集结束证据。仓库 `browser-capture-artifacts.mjs` 对未知序列、缺少独立起始边界和空采集保持 BLOCKED；pending 未完成时 dataLoss 保留 unknown，明确数量/序列缺口才报告已知损失。本地 eventIndex 仅证明落盘顺序。同一 Browser 断言的状态和事件证据必须绑定同一受测会话；独立页面实验仅证明自身范围。具体任务分工与恢复状态见 [#173 handoff](https://github.com/66cafe/66cafe_development/issues/173) 和 [#189 固定运行结果](https://github.com/66cafe/66cafe_development/issues/189#issuecomment-5707543826)。

### Agent 最小决策树

1. **assertion / scope / authorization 是什么？** 指定必要证据，按最低有效层选择检查。
2. **State 还是 Event？** State 检查最终值；Event 在动作前采集，过程中 drain，结束时完成待处理采集。
3. **evidence 是否需要 artifact？** 大型或跨进程/会话证据先持久化并验证，Agent 读取摘要和指定分块。
4. **evidence 是否足够支持该 assertion？** 充分时评估 PASS/FAIL；不足时该 Browser 断言记 BLOCKED，Task Card 按其既有状态与失败分类记录。
5. **是否发生 retry / recovery？** 留存各次尝试及原因、工件和最终结果，保留 flake/recovery 事实。

CDP 是 I2/I3 的实例：同页操作前启动 → 动作期间 drain/落盘 → final drain/finish pending → 校验窗口、来源、截断与可用计数/序列 → 返回摘要和工件引用。单次宿主实验的 buffer 容量仅属于该实验事实。

### 独立业务诊断与最终门禁

显式 `dev.py test run --diagnostic --critical-spec <diagnostic-enabled-spec>` 用于已授权且在现有场景 registry 声明诊断能力的单场景诊断；首版仅支持 `e2e/member-points-refund.real.spec.ts`。默认 `test run` 继续完整门禁；诊断不执行 strict-verify，不删除或放宽正式 FULL 的检查。诊断必须保留当前执行器需要的运行、依赖、身份及场景数据检查，且禁止整场自动重试。缺少必需前置、影响相关或未知时停止依赖动作。

诊断工件与 canonical `gate/gate-result.json` 隔离，结果仅证明选中场景，不能作为 FULL、页面或人工验收通过。首次诊断和失败诊断均不得覆盖历史正式门禁；控制面报告本次确定的 run 和诊断结果，不回退到 latest FULL。最终交付仍需当前阶段适用完整检查。

准备入口按实际执行器选择 `verificationSurface=api|browser`，缺省browser保留既有合同。API准备可省略不需要的前端/CDP/页面会话，但必须验证真实身份、租户、受保护资源和场景能力；依赖浏览器的执行器仍保留相应前置。API READY不能冒充页面READY。基础数据默认复用既有环境；任何重建都须在已有授权内，并留下清理回执。

交易执行前检查所有最新锚点；已有对象按状态恢复。请求结果未知先查询，禁止通过新订单掩盖原订单失败。修复后重验受影响代码、实例、身份或数据条件，保留其他有效证据；同一共享环境保持一个运行负责人。

### API 合同的入口与完整性

API 合同测试须明确 Schema 来源、请求目标、调用身份和预期 operation 范围。下载文档的地址不自动决定其中所有接口的访问地址；先核对宿主、Gateway 路由及服务间消费者。公开接口通过公开入口验证，内部集成接口通过获准的内部入口验证；保留原网络与权限边界。

- 多入口测试从同一份当次完整 Schema 分配规范化 `(HTTP method, path)` 集合，分组互斥且并集完整。保留响应、参数、共享定义和既有检查；新增接口自动参与当次范围核对，历史数量仅作比较。
- 每路须有当次执行的完整结果：子进程正常退出、报告可解析、实际 operation 与预期一致且无未验证项。总结果绑定 run 与独立 attempt；旧报告、缺报告、异常、跳过或 dry-run 均不得产生合同或 FULL 通过结论。前一路失败立即停止，后一路明确记未执行。
- 合同失败先区分路由未命中、认证/权限、业务拒绝与响应声明错配；从源合同或执行器修复。接口移出文档、降低检查或扩大公开路由不能作为消除测试失败的手段。
- 回归优先保护入口分配、操作范围和失败关闭的独立失败信号；真实合同通过、业务链通过、页面 QA 和人工验收分别裁决。合同生成的合成请求按实际副作用管理。

### 后端搜索回归

业务列表、树和选择器的查询变更遵循[后端搜索合同](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-standards.md#%E6%90%9C%E7%B4%A2%E7%AD%9B%E9%80%89%E4%B8%8E%E5%88%86%E9%A1%B5%E5%90%88%E5%90%8C)。按实际变更选择最低有效层，保留以下独立失败信号：

- 后端：匹配项位于旧首批/当前页之外仍可查到；组合条件先于分页生效；总数与结果一致；租户和权限范围保持隔离。树搜索包含允许查看的祖先上下文。
- 前端：真实查询参数包含已提交条件；搜索、重置与翻页一致；远程结果不会被本地二次过滤；选中项回显不丢失；旧响应不能覆盖新查询。
- 错误路径：请求失败显示错误，不能回退到缓存本地搜索，也不能伪装成空结果。

复用已有可靠覆盖；缺独立信号才补测试。仅断言请求被调用、仅扫描 `.filter()` 或仅观察搜索框变化，都不足以证明后端搜索。运行态检查继续遵循当前授权与证据合同。

## 默认验收策略：浏览器验收，E2E 延后

- 任务授权统一按 `CONSTITUTION.md` R6：范围内的相关测试、Browser QA、任务专属服务恢复和可恢复的隔离测试数据准备连续执行；先核对真实环境及副作用，共享资源写入不得仅凭 worktree 隔离推定安全。前置校验失败记录技术阻塞，保留可继续的独立检查。
- 用户任务或已确认计划明确包含 E2E 时，即满足当前任务明确 E2E 授权；后续同范围执行和有界失败修复沿用该授权，无需逐命令、逐次重批。仅要求普通修复或泛称“验证”不自动扩大为 E2E；用户明确延后、次数限制及禁止项持续有效。重试前读回上次状态，保留真实 ID 和 attempt；新增业务写入须核对原数量与副作用边界。
- 未获当前任务明确 E2E 执行授权时，E2E 状态记录为 `NOT_AUTHORIZED` 与 `E2E_DEFERRED_BY_REPOSITORY_POLICY`；获授权并执行后记录实际结果。
- `python tools/dev-cli/dev.py test run` 与 `pnpm -C src/web test:gate` 需当前任务明确 E2E 授权，保留为授权后的延后 E2E 能力。
- 已移除的 test-runner/worktree/worktree-id 脚本及 deprecated stubs 不作为人工入口或真值。
- 控制面文档校验要求根 AGENTS 引用本标准，并在本标准检查完整 E2E 命令、授权要求及退役入口规则；文件或规则缺失时失败关闭。实现入口为 `src/web/scripts/lib/dev-cli-control-plane-docs.mjs`。
- 纵向切片的完成验收按以下顺序执行：`runtime status` / `service health` → 浏览器确定性页面取证 → `gstack-qa-only` 范围化报告。Codex 默认使用 `gstack-browse` 独立 Chromium + 同页 CDP，记录 `driver=gstack-browse`；先读 `.agents/skills/gstack/browse/references/codex-browser.md`。自带 `@Browser`（`codex-browser-cdp`）仅在用户明确指定时使用，并读取实际暴露的工具/capability 文档。缺少执行器、CDP 或必需通道时记健康 `BLOCKED`，禁止静默回退；显式选择的其他执行器须满足相同证据要求。
- 选定的浏览器执行器负责身份、页面路由、关键交互、Console、Network、Runtime exception、计算样式和截图；`gstack-qa-only` 负责独立 QA 报告、截图目录、复现步骤和开放发现统计，页面操作复用选定执行器。Codex 分支按共享 reference 直接选择 gstack 的 `$B` 路径，跳过 Aside 优先探测；复用同页 `evidence` 持续采集，以内置 `cdp` 白名单命令补充诊断。页面事件来源标为 Playwright；原始 CDP 事件订阅须另有真实能力证据。专用 Cookie、pairing 和本地渲染保留各自用途与授权。
- 浏览器验收通过要求：目标页面与授权身份明确，实际浏览器执行器的证据齐全，`gstack-qa-only` 报告为 `PASS` 且开放发现为 `0`。具名人工决定可将 `ACCEPTANCE_READY` 提升为 `ACCEPTED`。
- 浏览器验收工件：Browse 截图存入 `test-reports/manual/{task-id}/browse/`；QA 报告与截图存入 `test-reports/gstack/`。任务证据同时记录 E2E 状态；未获当前任务授权时标记延后。

核心 Journey、认证、支付、Gateway、跨服务 Contract、迁移、发布或明确完整验收触发完整 Journey/Full gate 范围；E2E 执行仍同时满足当前任务明确授权与四项准入字段。本地已授权 E2E 默认选择受影响 `criticalSpec`。

### 基础 Browser Acceptance 协议

Browser Acceptance 属于现有交付验证阶段。输入复用 Issue AC、缺陷复现或已批准设计，写清目标路由、身份/数据前置、1–3 个关键用户路径及预期结果；结果写入既有 Stage Result、Issue handoff 或页面验收记录。

1. 从 `dev.py` 获取 runtime、endpoint、worktree 和 runId，记录被验证的 Git ref 与相关工作区差异。runId 表示运行实例，源码版本另行记录。
2. 选择实际可用的浏览器执行器，记录 driver、tab/session、目标路由和授权身份。对同一标签页，在被验证的导航、reload 或交互之前启用 Console、Network、Runtime exception 采集，记录起始 cursor 或采集时间。宿主要求先打开 HTTP(S) 页时，将首次打开记为准备动作，再采集正式 reload。
3. 执行用户路径，检查可见结果；涉及业务写入时按授权验证真实业务 readback，持久化属于预期时追加刷新检查。匿名页面没有请求只能证明该操作窗口的观察结果。
4. 加载或交互期间持续读取并保留同页健康证据，按相同过滤条件从返回 cursor 继续分页，及时排空缓冲区；页面达到预期状态后读取剩余事件，直到 `hasMore=false`。采集与页面操作并行，避免等待整个操作完成后才首次读取。记录采集窗口、错误、请求状态、事件完整性和未覆盖项。`truncated=true`、窗口缺失或必需通道不可用时，该范围的健康结果为 `BLOCKED`；缩小窗口复验只支持缩小后的范围。
   gstack 在新建 `about:blank` tab 后、正式导航前执行 `evidence start`；各命令固定同一 tabId，沿返回 `nextCursor` 持续脱敏落盘。页面终态及所需观察条件满足、请求收尾后 `stop`，再 final drain 至 `hasMore=false`。检查 window/source、序列/计数、重复、`missingWindow`、`overflowed`、`dropped` 和 pending；采集完整性合同继续适用独立生产端 oracle。当前 evidence 默认容量20000条，drain不清空内存；溢出或无法证明完整时保持健康 `BLOCKED`。窗口重启前保存旧证据，缩小窗口不得替代原完整断言。
5. 分别记录功能、健康、按需视觉结果。明确断言失败记 `FAIL`；前置条件或证据缺失记 `BLOCKED`；完整范围满足预期且没有未解释的新异常才记 `PASS`。整体完成仍满足 required checks、适用 QA 与人工验收要求。

失败先用同页 Console / Network / Runtime 证据定位，再沿现有源码、API 或 runtime 入口诊断。在既有 `Failure Type` 中按证据归类为业务回归、测试缺陷、环境缺陷或未知；记录症状、原因与恢复条件。修改须落在当前授权范围，修复后重跑相同验收路径。

Performance Trace 在性能任务、可复现卡顿/长任务/布局闪动或常规证据不足以定位浏览器根因时按需执行；请求失败优先核对请求与后端关联日志。长期 E2E 晋升沿用本标准的 Test Intent、独立失败信号和准入规则。

设计敏感页面追加 `rd-harness-page-ui` 的 `runtime-visual-evidence.md`：以 approved 设计为输入，在同状态与明确尺度下比较结构、必要几何和实际图像；基础健康和视觉发现共用一份验收结果。

## 1) 测试分层与最小验证链

开发循环默认使用 Focused/Affected 测试。Agent 先执行 `git diff --name-only`，依据改动文件选择最小相关测试，并在报告中标注 `FOCUSED`、`AFFECTED` 或 `FULL`。

前端选择：单个测试文件运行该文件；单页面/功能 Module 运行相关目录；共享包、请求层、路由、权限、构建或 TypeScript 配置运行受影响包及直接消费者；影响范围无法确认时升级前端全量。后端选择：单服务运行该测试项目，单应用服务/测试类追加过滤；共享模块、Gateway、Auth、迁移、跨服务契约运行相关服务集合；影响范围无法确认时升级后端全量。

### 验证组合与 Verdict 分离

先确定 Change Set 要证明的行为与风险，再用依赖、所有权和实际影响证据选择最低充分的验证范围。`Test Change Set` 在执行前计划选择；`Test Selection Result` 记录每个相关 Validation Module（现有能力的逻辑称呼）的 `selected` / `unrun`、原因、范围、命令和证据；执行后的 `run`、结果与 `selectionDelta` 不得反向改写事前选择。未知影响保守升级，不能凭感觉排除跨 Module 验证。

| 现有 Validation Module | 适用选择依据 | 裁决对象 |
| --- | --- | --- |
| focused、affected、backend-module、backend-full、backend-build | 后端改动行为、直接消费者、共享影响及本批治理要求 | Asset、Module/Affected、Backend |
| inventory、taxonomy、delta/governance、architecture、contract | 测试身份/分类/资产动作或架构/契约风险 | 对应 Asset、Module/Affected、Domain |
| frontend-focused、frontend-related、frontend-unit、frontend-check | 前端改动或有证据的前端消费者影响；全仓交付门禁 | Frontend 或 Repository Delivery |
| browser、e2e | 用户运行态/Journey 风险及各自准入、授权 | 相关 Domain 或 Repository Delivery |
| repository-delivery-gates | 提交、push、MR、merge、release 的正式仓库策略 | Repository Delivery |

这些 Module 不自行决定执行时机，也不形成 Registry、额外 schema 或新 runner。后端测试资产修改通常选择 focused、affected/module、适用的 governance 与分类/身份检查；是否选择 backend-full 由风险及当批已批准要求决定，不自动要求 frontend-full。后端生产或契约改动按影响路径增加 contract、前端 affected；前端组件改动选择 frontend-focused/related 及适用 unit，不自动要求 backend-full。正式交付另按现行仓库门禁组合已验证 Domain 与跨域检查。

在现有 `Test Selection Result` 与 `Stage Result` 中分别报告四层结论：**Asset Verdict**（改动资产、身份和治理 delta）、**Module/Affected Verdict**（本 Module 与实际受影响消费者）、**Domain Verdict**（本次 Backend 或 Frontend 范围）、**Repository Delivery Verdict**（完整仓库门禁）。下层 PASS 只证明其声明范围；全仓门禁偶然通过也不能替代资产语义审查。Domain 可 `PASS / ACCEPTED` 而 Repository Delivery 为 `BLOCKED`；后者不自动改写已通过的下层 Verdict。

跨 Module 失败先按证据标记 `INTRODUCED`、`RELATED`、`UNRELATED` 或 `UNKNOWN_RELATION`。前两者阻塞/判失败其影响到的 Validation；`UNRELATED` 可保留已证明的 Domain PASS，但仍阻塞要求该检查的 Delivery；`UNKNOWN_RELATION` 不猜测因果，Delivery 保持 BLOCKED，已有下层 PASS 不自动变成当前修改的 FIX。保留失败命令和证据；不得用跳过、改断言、延长 timeout 或反复重试制造通过。

前端增量示例：

```bash
pnpm -C src/web exec vitest run --dom path/to/file.test.ts
pnpm -C src/web exec vitest run --dom apps/<app>/src/<module>
pnpm -C src/web exec turbo run typecheck --filter=@vben/<package>
```

后端增量示例：

```bash
dotnet test path/to/Specific.Tests.csproj
dotnet test path/to/Specific.Tests.csproj --filter FullyQualifiedName~<name>
```

共享基础包、全局配置、依赖锁文件、构建脚本、认证、Gateway、数据库迁移、跨服务 API 契约或多个应用/服务受影响时，升级为完整门禁。提交前、合并前和用户明确要求全量验证时执行当前阶段的完整门禁。它们是 Repository Delivery 的 required checks，或有相应影响风险时的 Domain 验证要求；门禁失败仍阻塞交付，不能因 Domain PASS 豁免。

### 源码回归与运行态验收的交付阶段

源码回归包含确定性规则、契约和可控集成测试，仍保留隔离 PostgreSQL/Redis 等必要依赖。依赖当前部署、真实身份、业务动作及其原始证据的 Native 验收放入专用 `.Native.Tests.csproj`，无条件声明 `BackendTestExecution=runtime`；普通回归不得初始化该运行态 fixture。跨周期等业务边界优先复用可控时间测试；运行态只保留低层无法可靠观察的真实权限、事务及消息交付等信号，并记录覆盖对照。

| 阶段 | 必需后端集合 | Native 未执行时 |
| --- | --- | --- |
| 开发 | FOCUSED / AFFECTED，按独立失败信号选择 | 记录 unrun、原因和负责验收的任务 |
| 工作分支提交、推送 | 完整源码回归 `--execution source`，其余构建/前端/治理检查保持 | 可记录 `E2E_DEFERRED_BY_REPOSITORY_POLICY`；不得宣称业务验收完成 |
| MR、受保护分支合并、相关功能发布或业务验收关闭 | 本地完整集合 `--execution all`；提交当前源码、环境与实际结果证据 | 缺少、失效或不匹配的运行态证据阻塞；影响未知同样阻塞 |

`--execution runtime` 可单独执行已授权的运行态验收；fixture 负责准备、执行与断言，结果使用既有 TRX/run 工件，绑定相应版本、环境、身份、业务对象及实际动作。manifest 如有需要仅作自动输出的索引，启动不要求人工拼装证据。缺少真实依赖或执行证据时保留阻塞，不能手工拼接旧运行或改写受保护绑定。运行态与浏览器是否实际执行分别记录，源码重构通过不代表 #264 验收完成。

runner 默认 `all`；发现全集保持完整，执行分类只改变显式选择。未知/重复/条件分类、Native 项目漏声明和空集合均拒绝。报告分别标记 `FULL_SOURCE`、`RUNTIME`、`FULL`，列出发现项目、选中项目、unrun 与运行态状态；`FULL_SOURCE` 只能证明完整源码集合，不能用于完整运行态 inventory/验收遥测。测试迁移保留 Intent 与断言对照，任何覆盖或阶段语义变化通过新 Test Change Set revision 和已有用户审查授权落位。

工作分支提交/推送命令：

```bash
pnpm -C src/web check
pnpm -C src/web test:unit
dotnet build src/backend/backend.Master.slnx
python scripts/backend-tests/run_all.py --execution source
```

`backend.Master.slnx` 当前承担完整后端 build，但不包含全部测试侧项目。后端 composite runner `scripts/backend-tests/run_all.py` 按当前 revision 和 runner 的发现规则动态确定测试侧项目；实际项目清单、数量和结果以当次运行工件为准。发现的项目集合仅表明 runner 的选择范围，产品应有测试的覆盖充分性仍按 Test Intent 判断。默认 4 路并发；warm 集合目标 120 秒，105 秒仍有 pending 时输出项目级 Top 5 预警。每项目的 passed/failed/skipped、退出码、墙钟、TRX 与脱敏日志写入 `test-reports/backend/runs/<run-id>/composite/`。已知失败只做精确归因，任何失败仍保持非零退出。

2026-10-15 起按用户明确决定，测试只在本地机器执行；GitLab CI 移除 frontend-test、backend-test、e2e-test，保留文档、DoD、构建与发布检查。CI 通过只证明其实际检查通过；MR 合并前仍须人工核对当前源码对应的本地完整测试及运行态结果，缺失或失败继续阻塞。证据使用 runner 的 TRX/summary 和场景输出，不能把已取消的 CI 测试标为通过。

直接运行 runner 时，每个项目自行 restore/build。使用 `--no-build --no-restore` 前，先完成 Master build 以及 solution 外五项目的 build。

只读测试清单与遥测入口为 `scripts/backend-tests/inventory.py`，命令与数据契约见 `scripts/backend-tests/README.md`。它消费完整 runner 的 TRX/summary 并独立运行 adapter discovery；生成物写入 `test-reports/backend-inventory/`，不改变测试范围或 gate。缺少 CI 历史时明确标记 unavailable。

分类只消费 adapter trait、既有专用项目约定及程序集继承元数据；证据冲突记录 `Mixed`，不足保留 `Unknown`。`phase_telemetry.py` 可包装本地 restore/build/composite 命令，既有 CI 样本保留历史语义，遥测写入故障不得改变子命令退出码。Job wall、完整测试命令墙钟与 per-test duration 总和分开记录；没有独立边界的 discovery/report 与脚本外 artifact 阶段保留不可观测状态，禁止估算。

Focused/Affected 结果只能支持对应范围的通过；完整用户路径仍按适用的 Full gate 与运行态验收裁决。

涉及网关、端口或纵向切片时，必须追加默认浏览器验收。E2E 命令仅在用户或任务明确授权后执行。

### 1.1 Frontend check runtime budget / timeout classification

`pnpm -C src/web check` 是全量前端综合验证链，按 `src/web/package.json` 顺序执行 circular、depcheck、typecheck、cspell 与治理脚本。Agent 执行该命令时，外层 timeout 必须设置为至少 `480000ms`。

184 秒级外层中断应分类为 `ENV_TIMEOUT` / `TOOL_TIMEOUT`，先执行分段复核，再给结论：

```bash
pnpm -C src/web run check:circular
pnpm -C src/web run check:dep
pnpm -C src/web run check:type
pnpm -C src/web check:cspell
pnpm -C src/web run verify:api-client-ownership
pnpm -C src/web run verify:request-query-governance
pnpm -C src/web run verify:crud-workspace-governance
pnpm -C src/web run verify:dev-cli-control-plane-docs
```

若分段全部通过，报告 verdict 为 `PARTIAL_VERIFIED_BY_SEGMENTS`，并记录原始全量命令的 timeout 秒数与分段结果。没有实际 error 输出时，不得把外层 timeout 写成代码失败。

报告格式：

```text
Frontend check:
- command: pnpm -C src/web check
- result: TIMEOUT at <seconds>s / PASS
- if timeout: segmented rerun result
- slow segment: <check:circular/check:dep/check:type/...>
- verdict: PASS / FAIL / ENV_TIMEOUT / PARTIAL_VERIFIED_BY_SEGMENTS
```

### 1.2 延后 E2E control plane / repo-native verdict unit 契约

- `python tools/dev-cli/dev.py test run` 是显式授权 E2E 的控制面与 orchestration owner。
- `pnpm -C src/web test:gate` 是 repo-native verdict unit，由 `dev-cli` 或 CI 调用。
- `dev test run` 负责 runtime prepare、stack lifecycle、gate artifact discovery 与 fail-closed 编排；repo-native unit 负责 verdict / probe / artifact 产出。
- 当前 gate scope：
  - `full`：默认完整关键 gate。
  - `login`：登录与认证框架 canary，支持 `--critical-spec e2e/login-auth-canary.recording.spec.ts` 显式诊断覆盖。
  - `login-host`：Host admin 登录 canary，tenant context 必须为空。
  - `login-tenant`：Tenant admin 登录 canary，必须解析 tenantName 到 tenantId，并验证 `__tenant` 与登录态 tenantId 一致。
  - `tenant-isolation`：Host/Tenant context canary，验证 Host session 不带 `__tenant`，Seed tenant session 的 `tenantId`、`__tenant` header/cookie 与 TenantRuntime 一致，并通过 `GET /api/abp/application-configuration` 做最小真实 tenant-aware 只读 API probe；同时可通过 Product Category readonly business probe 读取 Host/Tenant settings snapshot 与 `GET /api/product/categories?settingsSnapshotId={snapshotId}&countryCode={countryCode}`，但在缺少稳定 delete/cleanup contract 时必须保持 `canWrite=false` / `canDelete=false` 并报告 blocked/missingContracts；dynamic lane 可接入 tenant management Adapter，使用 Host auth state 调用 `/api/saas/tenants` create/list/delete contract；缺少 dynamic tenant admin password 时必须报告 blocked/manual cleanup，不得伪装成功；当前不声明完整业务数据继承链路。
  - `host-tenant-data`：Host/Tenant data lifecycle 兼容 scope，执行 `e2e/tenant-isolation-canary.spec.ts`；Product Category lifecycle 的 write/cleanup blocked 语义由 focused `e2e-host-tenant-data-lifecycle.test.ts` 承载，并输出 blocked/missingContracts。
- Registry `migrationStatus: quarantine` 资产可以执行 parser/list 巡检，默认 `full` 与 critical scope 均跳过；显式 `--critical-spec` 请求保持 fail-closed。未登记的 spec path 在 resolver 阶段直接拒绝，避免将陈旧路径交给 Playwright。
- 当 `dev test run --json` 触发 runtime bootstrap 时，结果会额外暴露本次 runtime contract decision；当前已实现并可见的 decision 包括
  `reused-existing-band`、`selected-new-band`、`rotated-explicit`。
- `python tools/dev-cli/dev.py test debug`、`python tools/dev-cli/dev.py test report` 与
  `pnpm -C src/web test:e2e:critical` 仅用于诊断、缩小问题范围和读取产物，**不能**替代最终放行结论。
- 历史 `scripts/test-runner.ps1` / `scripts/test-runner.sh` / `scripts/worktree.ps1` /
  `scripts/worktree-id.ps1` 已移除；任何文档、自动化或 skill 都不得再把它们当成可用入口。

延后 E2E 获得授权后的推荐执行方式：

```bash
python tools/dev-cli/dev.py test run
```

在 `tools/dev-cli/dev.py` 不可用时，才回退到：

```bash
pnpm -C src/web test:gate
```

## 2) 延后 E2E 获得明确授权后的 Playwright + worktree 标准流程

授权后的标准链路（由 `dev test run` 编排，并执行 repo-native gate units）：

1. `backup:port-config` — 备份当前端口配置
2. `prepare:run-namespace`
3. `prepare:port-map`
4. `test:backend:minimal-stack`
5. `test:strict:verify`
6. `test:dependency-probe`
7. `test:e2e:critical`
8. `stop:owned-ports:strict`
9. `restore:port-config` — 还原备份的端口配置

### 2.1 认证态复用约定（Playwright Auth State）

- 生成目录：`src/web/playwright/.auth/`
- 文件约定：`src/web/playwright/.auth/{app}.admin.json`
- Git 策略：该目录只存运行期生成的 `storageState`，必须被 `.gitignore` 忽略，禁止提交。
- 失败策略：setup project 缺少凭据、未完成重定向、未成功落盘 auth state 时必须 fail-fast，禁止静默回退到测试体内再做一次 UI 登录。
- Host/Tenant 登录 canary 的账号 Profile 必须区分：
  - Host admin 使用 `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`。
  - Seed tenant admin 使用 `E2E_TENANT_ADMIN_EMAIL` / `E2E_TENANT_ADMIN_PASSWORD`，例如 `CN` tenant 的 `admin / 123456` 只能来自 env 或显式 profile。
  - Tenant credential 缺失时如需诊断性回退到 Host credential，测试 Module 必须显式记录 warning，不得把回退结果标记为 seed tenant credential。
- `auth-state.setup.ts` 保持 Host-only；它传 `tenantName: ''` 是正确语义，不得改成随 tenant env 变化。
- Tenant lifecycle / session helper 的默认行为必须来自 runtime/config/dev-cli 链路；不得硬编码 seed tenant ID，不得把 seed tenant credential 写成全局默认。Dynamic tenant management Adapter 只允许创建 `e2e-` 前缀租户，create 使用 Host auth state，cleanup 仅在 delete contract 可用时标记为 `delete-tenant`；delete 失败必须作为 warning 暴露给 lifecycle/canary。

### 2.2 项目接线规则

`src/testing` 专属设计、开发与执行按 [`docs2/testing/Agents.md`](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/testing/Agents.md)；不维护执行器单元/自测链，实际业务录屏后人工验收。本节保留运行配置与认证接线约束。

- 根配置：`src/testing/playwright.config.ts`（仅供测试执行器内部使用；业务场景由 `src/testing/runner` 显式选择）
  - 每个前端 app 都有一个 `setup-{app}` project，用于生成对应 auth state。
  - 每个前端 app 都有一个依赖该 setup 的 `{app}` project，并通过 `use.storageState` 复用登录态。
  - `ui-login-canary` 保留为显式真实 UI/OIDC 登录冒烟，不复用预制登录态。
- App 配置：`src/testing/apps/*/playwright.config.ts`（旧 Web 配置已撤除）
  - 本地聚焦运行统一采用 `setup` + `chromium` 两项目模式。
  - `chromium` 默认消费对应 app 的 `storageState` 文件。

### 2.3 用例分类

- 认证业务流：默认复用 project 级 `storageState`，禁止在每个 `beforeEach` 里重复走一次 UI 登录。
- UI 登录冒烟：保留少量显式 canary，用于覆盖真实 OIDC 重定向、登录页交互、token 落盘与登录后 UI 证据。
- 未登录/负路径：必须显式重置认证态，例如：

```typescript
import { EMPTY_STORAGE_STATE } from "../../src/testing/apps/e2e/auth-state";

test.use({ storageState: EMPTY_STORAGE_STATE });
```

## Credential Bridge（凭据桥接）

凡 agent 需要执行 `dev.py test run` 或任何依赖 E2E client credentials 的操作时，按以下流程自动获取凭据：

1. `http_client.py` 在 `resolve_bearer_token()` 中按需读取 `.config/services.json` 的 `environments.local.variables`，仅补充未显式设置的机器身份字段；用户认证按需读取 `testing.json`。目录职责和格式见 [本地配置入口](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/README.md)。
2. agent 不直接猜测凭据文件状态；先执行当前控制面提供的只读凭据预检并确认 `auth.status == "passed"`。`dev.py test-data preflight` 已于 2026-11-04 删除。
   `auth-probe` 在取 token 后还须通过当前 runtime 的受保护 `/api/saas/tenants?MaxResultCount=1` 读取；空 `items` 可通过，重定向、拒绝或异常结构失败，显式 token 同样检查。该资源可用于首次数据初始化前；所选租户、业务权限及实际机器消费者的验证在各自准备完成后执行，不能用 E2E 客户端代替服务间身份。真实凭据探测被当前任务延后时保持未运行。
3. 本地开发 runtime（token endpoint 为 `localhost` / `127.0.0.1` 且非 CI）允许 `http_client.py` 使用后端 seed 同步的 development-only `E2E_TestData` secret，并在 evidence 中标记 `credentialSource=development-default`、`productionSafe=false`；CI 或非本机 token endpoint 必须使用真实 secret。
4. 若门禁失败且 evidence 含 `setupHint`，按 `setupHint.nextCommand` 恢复；在 `services.json` 的 `environments.local.variables` 维护字符串字段 `E2E_TEST_DATA_CLIENT_ID` 与 `E2E_TEST_DATA_CLIENT_SECRET`；显式进程环境继续优先，禁止整份配置导入 shell。真实 secret 来源：IdentityServer Admin UI → Clients → E2E_TestData → Client Secret。
5. agent 不得在缺少凭据或门禁失败时绕过、静默跳过或把 focused tests 当作验收通过；必须 fail-closed 并保留 preflight evidence。

## Settings 快照机器读取

快照 HTTP 返回默认隐藏支付签名密钥（包含嵌套对象/数组中的六种既有别名）。公共 payload 为投影，`payloadHash` 始终标识原始存储快照；禁止用投影内容重新校验该 hash。显式 snapshots、conventional settings-query 和 tenant 初始化返回均消费同一输出过滤器。

Order 读取支付签名密钥使用显式专用机器客户端，申请 `SettingsService` scope，配置 `SETTINGS_SERVICE_CLIENT_ID`、`SETTINGS_SERVICE_CLIENT_SECRET`。Compose 将同一 ID 映射到 Identity 注册及 Settings 的 `AuthServer:MachineClientIds`，Order 使用该身份；OAuth 凭据与支付签名密钥分别保管。租户快照读取由租户 Feature `Settings.TenantSnapshotReader.Enabled` 唯一判定：显式关闭优先，新建租户创建时写入开启，存量未配置按关闭处理。Host 在租户“管理功能”中查看与开关；全局 `SecretReaderClientId` 仍由 `SETTINGS_SNAPSHOT_SECRET_READER_CLIENT_ID` 显式配置，且不能绕过租户开关读取租户快照；全局/Org 非租户快照由全局 reader 读取。旧 `ScopedSecretReaderTenantId/_TenantIds` 静态白名单和 `SettingsSnapshotSecurity.InitializedSigningReader` 授权链路已退役。机器令牌须无用户 subject；配置缺失保持公共投影。Compose 使用 `RemoteServices__SettingsService__UseCurrentAccessToken=false`，消费者令牌不会转用于原始密钥读取。

`python tools/dev-cli/dev.py --json business-data preflight`／`verify` 使用独立 reader 令牌，只读目标租户最新快照及其固定 ID；`verify` 同时确认目标租户的读取授权 Feature 已开启，未开启时给出 Host 启用动作；缺项非零，禁止重定向，回执仅有身份、状态、快照 ID/hash。Order health、CLI 替身和 focused tests 各自独立，真实支付仍需支付事实、订单状态、金额/币种及回执证据。

共享物理库由一个 Owner 生成、保管并串行初始化，其他开发机复用同一密钥；独立库分别配置。同一 Identity 库复用同一 client ID 时 OAuth 凭据保持一致；不同部署也可显式登记各自 reader ID。正常运行只携带 OAuth 配置，初始化输入仅在 Owner 准备时使用；已有不同签名值或客户端凭据冲突须报错。

明确批准的测试密钥替换使用 Settings Host 一次性 `--replace-test-signing-secret <tenantId> <expectedGlobalSnapshotId> <expectedTenantSnapshotId> <secretFile>`，仅 Linux Development。安全文件为当前执行者所有的普通文件、0600、32随机字节的Base64表示；命令不携带 `E2E_PAYMENT_WEBHOOK_SIGNING_SECRET` 初始化输入。先核验目标库/Owner、共享影响、无待迁移与越界seed；预期ID保护，同事务生成全局和目标租户后继版本，保留其他字段及历史快照/hash/支付事实。维护完成退出，再按控制面正常重启并创建新交易验证。其他租户既有版本保持，未来首次初始化继承新全局值；原有终态会话保持。

凭据只从获准仓库外安全文件/环境注入。WT4 本机验收可复用已有 `E2E_TestData` 的 SettingsService 权限，沿用 Credential Bridge 本机 development-only 限制；部署须配置受控机器客户端及安全凭据。使用 dev.py 仅重建受影响服务，验证匿名/消费者投影、伪造机器身份拒绝、真机器原值、完整快照 hash、租户 ensure 幂等和新订单模拟支付；证据仅记录状态、ID/hash及密钥存在布尔。

## OrderBenefits 服务间凭据

Order 创建新订单前通过 Benefits HTTP proxy 读取租户积分策略；Identity Host 承载 Benefits API。`OrderBenefits` 使用 `client_credentials` 申请 `BenefitsService` scope，种子授予 `Benefits.PointPolicy.ReadForOrder` 和优惠券预留权限。配置、种子与调用真值分别见 `src/backend/host/_infra/docker/containers/backend-services.yml`、`OpenIddictDataSeeder.EnsureOrderBenefitsClientAsync` 和 `OrderCreateAppService.BindPointPolicyAsync`。

本地 Compose 使用 Development 环境。未设置 `OpenIddict__Applications__OrderBenefits__ClientSecret` 时，Identity 种子使用开发默认凭据，Order 的 `IdentityClients__Benefits__ClientSecret` 使用相同默认值，沿用 `E2E_TestData` 的开发配置模式。显式设置该变量时，两端使用提供的安全凭据。客户端 ID、scope、业务权限和租户准入按现有配置执行。

非 Development 环境须从获准的安全存储向 Identity/Order 注入同一凭据；Identity 缺少密钥时跳过该客户端种子。开发默认值仅适用于本地开发；正式凭据不得打印或写入仓库。

启动或凭据变化后，通过 `dev.py stack up --backend-services identity,order` 受控重建，镜像检查遵循 runtime 启动入口。重建后验证 Identity/Order 健康、客户端种子完成，以及机器令牌申请与租户策略读取成功；显式注入时检查两端配置非空。失败时记录 BLOCKED 与脱敏证据。

## 券关联订单：当前用户令牌

券资产列表通过 Order 的批量引用合同（`IOrderReferenceLookupAppService.GetManyAsync`）读取业务单号，原始输入最多 100 个 ID，校验后去重。Identity 的命名远端 `Order` 配置 `UseCurrentAccessToken=true`，由 ABP Web 客户端转发当前登录用户令牌。代理注册保持 `asDefaultService:false`，避免覆盖本地结算使用的 Order 应用服务。

业务单号和“查看订单”均使用现有 `Order.Operations.Read`。仅有券查看权限的账号仍可读取券与账户信息，订单号为空且不发起远端查号；已获订单读取权限却缺少当前用户令牌时明确拒绝，不回退到机器身份。下游 401/403 保留授权失败语义，网络/依赖故障保持不可用错误；租户过滤、缺失单号和缺订单的原合同不变。

本链路不再创建专用 `OrderReferenceReader`，CI 无需 `ORDER_REFERENCE_READER_CLIENT_SECRET`。种子仅幂等退役历史同名客户端及其 host 域 `C/Order.References.Read` grant，其他客户端与授权保持原状。更新 Order 和 Identity 后验收用户令牌的 audience、权限及原订单读取结果；滚动更新中的新旧调用协议切换需协调，旧版本消费者依赖原机器身份，禁止宣称无缝兼容。旧凭据从活动受管配置移除前应保留私密恢复输入，仅用于必要的版本恢复，不复制到报告或 CI。

## 3) Artifacts 路径（必须可回放）

### Gate retry attempt 留存

`critical-e2e` 每次执行完成后、下一次 retry 或 cleanup 前，将 canonical run directory 的文件快照保存到 `test-reports/web/runs/{runId}/attempts/{sequence}/`；sequence 在同一 run 内独占分配，重用 runId 时继续分配新目录。该目录包含 `result.json`、失败时的 `failure.json` 和 `evidence/` 副本，保存执行编号、时间、退出码、分类、既有脱敏器处理后的日志及 source/path/size/hash 映射。hash 用于核对副本一致性；快照中可能包含前置步骤或旧输出，不作为文件生产者身份或 Browser capture 完整性的证明。

最终 verdict 继续由现有 `gate/gate-result.json` 持有；对应 step 保留 `attempts` 数量，新增 `finalAttempt`、`recovered`、`attemptRefs`（相对 run directory）与 `persistenceErrors`。失败包的每个 attempt 也附带 `artifactRef`。从既有 artifact-index 的 canonical gate 引用可继续导航到各次证据；恢复成功沿用现行 `flakeSuspect` 和放行政策。

快照写入失败会停止 retry、执行原有 cleanup 并保留 gate 失败及错误原因；未完成的目录不能当作已保存证据。原始副本维持本地受限证据边界，不投影到 `manual/latest`。本实现覆盖 gate 层 `critical-e2e` retry；Playwright 内部 retry、run directory 外的 legacy 工件、Browser 完整性和 CI 交付仍需分别验证。

- Gate 产物目录：`test-reports/web/runs/{runId}/gate`
- 关键文件：
  - `gate-result.json`
  - `failure-packet.json`
  - `failure-evidence.json`
  - `dependency-report.json`
  - `artifact-index.json`（派生索引，便于枚举/读取；不是 verdict source）
- Playwright HTML 报告：正式门禁为 `test-reports/web/runs/{runId}/playwright-report/index.html`；独立诊断为同 run 的 `diagnostic/playwright-report/index.html`，应用报告及附件也隔离在 diagnostic 内。

### 3.1 Device-owned Fulfillment OpenAPI V1 验收规则

适用于 `Coffee.Order -> Coffee.Device ProductionExecution -> JobCommand -> Device dispatch/reconcile policy -> Coffee.FulfillmentIntegration IFulfillmentChannelAdapter -> OpenAPI V1` 的本地闭环。`Coffee.Device` 持有执行状态、重试、轮询和恢复；`Coffee.FulfillmentIntegration` 提供厂家协议 Adapter 与传输实现。

`mock-http` 已关闭：履约 Adapter 必须设置 `FulfillmentChannels__Mock__Enabled=false`，共享 Mock 的 canonical `/mock/*` endpoint 必须设置 `CanonicalMockHttp__Enabled=false`。历史 `dev.py test-data` 曾默认解析为 `openapi-v1`（该命令已于 2026-11-04 删除，仅保留历史 manifest 供回放）；运行时 capability 不可用时仍 fail-closed。当前默认履约 lane 是 `openapi-v1`；`mock-mqtt` 和 JTYH 继续各自保持独立验证边界。

履约 binding 的公开契约固定为 `/api/device/fulfillment/binding`。Controller、Gateway root/catch-all 路由和 `touch-full-chain` test-data 必须使用同一前缀；`/api/fulfillment/binding` 已移除。每次调整该契约时，执行 `pnpm -C src/web exec vitest run scripts/__tests__/gateway-evidence.spec.ts` 与 `python -m pytest tools/dev-cli/tests/test_mock_webhook_bootstrap.py -q`。

运行顺序：

```bash
python tools/dev-cli/dev.py stack up --rebuild-backend-images device --json
```

`dev.py test-data` 系列命令已于 2026-11-04 删除，数据集不再由测试链自建。#428 独立页面供给方案已于 2026-11-06 取消；环境由 owner 提供，业务数据随获授权的业务操作准备并回读。缺少所需数据时保持 `BLOCKED`，交原数据 owner 补齐前置；禁止用新租户或手工 SQL 掩盖原对象故障。

`rebaseline` 与 `verify` 随 `dev.py test-data` 一并删除。原先由 `verify` 承担的“dataset 级只读裁决”改为：由被测场景自身的只读断言（如 `goods-readonly`、`sellability`）与运行态健康检查共同证明，订单履约状态收敛仍属独立检查。

最后一个命令的 `status=passed` 只在 OpenAPI V1 verifier 写入的全部适用 run-scoped check 均为 `passed` 时，才可声明 `TOUCH_TO_OPENAPI_V1_E2E=PASS`。至少回读以下业务事实：

1. `touch-fulfillment-execution-created`：Device execution 已创建，`dispatchCount >= 1`，且 `externalOrderId` 非空。
2. `touch-fulfillment-job-command-created`：该 execution 至少有一条 Device `JobCommand`。
3. `openapi-v1-*` order observation：同一外部订单号可由 OpenAPI V1 Mock admin/readback 查到。
4. `openapi-v1-*` terminal/reconcile observation：Device execution 已完成适用的 polling 或 callback 状态收敛。

Verdict source 是被测场景自身 run-scoped 的结果文件；历史 `test-data-verify.json` 与 `test-data-manifest.json` 仅用于回放 orderId、attemptId、channel 和设备绑定。Docker 内必须关闭 Mock HTTP Adapter：

```text
FulfillmentChannels__Mock__Enabled=false
CanonicalMockHttp__Enabled=false
```

Device Dispatch 与 Reconcile Background Worker 对 `ExecutionAttempt` 的状态转换必须走显式 Repository 持久化操作，并在独立 UoW 内完成。外部 HTTP 成功日志、Mock 响应或测试替身都不能替代上述四条数据库和查询证据。

MQTT 验收使用独立 verdict。`TOUCH_TO_MOCK_MQTT_E2E=PASS` 需要 broker 连接、发布、ACK 或 push observation、Device 状态收敛及对应 run-scoped artifact；缺少任一项时报告 `BLOCKED`。JTYH 真实验收还需要厂商环境、真实凭据/白名单和厂家响应证据；callback 需要签名校验与 ingress/outbox 投递证据。2026-07 的 Mock HTTP run 仅保留为历史证据，不参与当前 verdict。

2026-07-26 MQTT 运行证据：`run-wt3-2026-07-26T10-52-58-199Z` 的 `mock-mqtt` verify 已通过租户投影、设备/渠道绑定、订单支付、execution、JobCommand、broker publish/receive/ACK 和 Device reconcile；`dispatchCount=1`、`queryCount=1`。Artifact：`test-reports/web/runs/run-wt3-2026-07-26T10-52-58-199Z/gate/test-data-verify.json`。

Device / FI 的 runtime DbContext 配置与 EF design-time factory 必须使用同一个 `MigrationsHistoryTable`。变更模块 migration 配置后，执行以下命令；目标 migration 必须显示为已应用，不能显示 `(Pending)`：

```bash
dotnet ef migrations list --project src/backend/services/Coffee.Device/src/Coffee.Device.EntityFrameworkCore/Coffee.Device.EntityFrameworkCore.csproj --startup-project src/backend/services/Coffee.Device/src/Coffee.Device.HttpApi.Host/Coffee.Device.HttpApi.Host.csproj --no-build
dotnet ef migrations list --project src/backend/services/Coffee.FulfillmentIntegration/src/Coffee.FulfillmentIntegration.EntityFrameworkCore/Coffee.FulfillmentIntegration.EntityFrameworkCore.csproj --startup-project src/backend/services/Coffee.Device/src/Coffee.Device.HttpApi.Host/Coffee.Device.HttpApi.Host.csproj --no-build
```

`TOUCH_TO_MOCK_MQTT_E2E=PASS` 后，零调用者的 `MqttMockSubscriber`、`IMqttMockSubscriber`、`MockMqttSubscriberOptions` 已完成删除。`MqttMockDispatcher` 与旧 Device direct-execution API 仍由 `ExecutionAttemptAppService`、`FulfillmentController` 和相关测试调用，继续标记为 `DEFERRED`，直到完成 caller 迁移和独立 API 退役验证。

### 3.2 Recording evidence layout（录屏证据布局）

E2E 录屏证据统一使用 run-scoped evidence layout。每段录屏固定产出 `video.webm`、`video-metadata.json`、`summary.json`。

Canonical evidence（agent / gate / validator 源）：

```text
test-reports/web/runs/{runId}/manual-context/{scenarioId}/{segmentId}/
  video.webm
  video-metadata.json
  summary.json
  screenshots/
```

Manual latest mirror（人工检查入口）：

```text
test-reports/manual/latest/
  index.json
  {scenarioId}/
    {segmentId}/
      video.webm
      video-metadata.json
      summary.json
      screenshots/
```

规则：

- `test-reports/web/runs/{runId}` 是 dev-cli E2E 的 canonical evidence root。
- `test-reports/manual/latest` 是人工检查 mirror，由 runner 在 canonical publish 后自动同步。
- `test-reports/manual/latest/index.json` 指向最新人工查看录屏，并回指 canonical 路径。
- agent / gate / Task Card automation 继续读取 canonical run-scoped artifacts。
- Mirror publish 失败默认不阻断 E2E；设置 `E2E_REQUIRE_MANUAL_LATEST=1` 可将 mirror 失败提升为 E2E 失败。

Mirror metadata 必须包含：

```json
{
  "runId": "...",
  "scenarioId": "...",
  "segmentId": "...",
  "criticalSpec": "...",
  "manualMirror": true,
  "manualVideo": "test-reports/manual/latest/{scenarioId}/{segmentId}/video.webm",
  "canonicalVideo": "test-reports/web/runs/{runId}/manual-context/{scenarioId}/{segmentId}/video.webm",
  "canonicalMetadata": "test-reports/web/runs/{runId}/manual-context/{scenarioId}/{segmentId}/video-metadata.json",
  "canonicalSummary": "test-reports/web/runs/{runId}/manual-context/{scenarioId}/{segmentId}/summary.json"
}
```

Scenario 作者应在 `video` 配置中声明 `segmentId`（例如 `segmentId: 'success-alipay'`、`segmentId: 'default'`）。Runner 自动解析 canonical 路径并执行 mirror publish。未声明 `segmentId` 的旧 scenario 继续使用 `manualEvidenceDir` fallback，并发出 `deprecation` annotation。

### 3.1 延后 E2E 的 Repo-local test control plane（诊断/准备层）

- 入口：`pnpm -C src/web run test:control`
- 只读 lane：`read runtime-status`、`read gate-runs`、`read gate-artifact`、`read failure-summary`、`read auth-state`、`read playwright-report`
- 有副作用 lane：`mutate refresh-auth-state`、`mutate run-failed-step`、`mutate run-playwright-spec`、`mutate refresh-artifact-index`
- 推荐入口是 `python tools/dev-cli/dev.py test debug` / `report`，而 `test:control` 保持 repo-local 诊断/准备控制面。
- 该控制面只提供延后 E2E 的读取、诊断和准备动作；默认对人验收使用本标准选择的浏览器（Codex 默认 `gstack-browse` + 同页 CDP）和 `gstack-qa-only` 范围化报告。
- canonical failure read order：`failure-packet.json -> failureEvidencePath -> failure-evidence.json`
- 跨服务接口错误使用 `python tools/dev-cli/dev.py logs trace --run-id <runId> --correlation-id <id>`；`--order-id`、`--attempt-id`、`--external-order-id` 可替代关联键。`--live` 将当前 Docker Compose 日志固化到同一 run 的 `backend-logs/` 后再检索；结果写入 `test-reports/web/runs/{runId}/diagnostics/`。
- Agent 使用 `python tools/dev-cli/dev.py agent trace` 的同一参数集，稳定输出 JSON。默认最多返回 1,000 条关联行，并在 `truncated=true` 时保留总匹配数。

## 4) 延后 E2E 的清理策略

- 必须使用受控停止：`stop:owned-ports:strict`
- 禁止全局 kill-port；仅清理当前 worktree owned 进程。
- **端口还原**：测试完成后自动还原当前 runtime 目录中的备份端口配置（支持 `E2E_RUNTIME_DIR`），确保环境不受污染。

## 5) 延后 E2E 的并行端口策略

- `WT_ID` 取值 1..10。
- 当前端口真相源是 runtime contract，落盘为 `.config/runtime/port-map.json`；
  `port-map.env` 只是镜像，不是独立真相源。
- 端口不是简单由 `WT_ID + service-slot-map` 直接决定；实际语义是：
  runtime 先为当前 worktree 选定或复用一个稳定 band，再在该 band 内结合 `WT_ID` / slot 派生各服务端口。
- 同一 worktree、同一 `WT_ID`、且尚未执行 `runtime release` 前，默认复用现有 band；允许出现“新 `runId` + 旧 band”。
- `runtime release` 与 `stack down` 会让 current runtime contract 失效；失效后下一次 `runtime prepare` 才会按“首次 prepare”重新选择 band。
- `runtime prepare --rotate-band` 是显式例外入口，用于强制切换到新的 band。
- `runtime prepare --json` / `stack up --json` / `test run --json` 在发生 bootstrap 时会暴露本次 contract decision，
  便于区分“复用已有 band”还是“显式 rotate”。
- `WT_ID` 来源顺序为：环境变量 `WT_ID` -> worktree 根目录 `.worktree-id`。
- 新建 worktree 时，优先使用 `dev-cli runtime` 管理 `WT_ID`，避免多 worktree 冲突：

```bash
python tools/dev-cli/dev.py runtime allocate
python tools/dev-cli/dev.py runtime status
python tools/dev-cli/dev.py runtime release
```

- `allocate` 会基于 `git worktree list`、各 worktree 的 `.worktree-id` 与 `.config/runtime/worktree-registry.json` 选择空闲 ID，并写入当前 worktree 的 `.worktree-id`。
- `release` 会删除当前 worktree 的 `.worktree-id`，并从 registry 中移除当前路径占用，同时使当前 runtime contract 失效。
- `python tools/dev-cli/dev.py runtime allocate|claim|release|status` 是唯一受支持的 WT_ID 生命周期入口。

## 进程生命周期验证

生命周期分类与操作约束由 [Engineering Behavior Standard §1.8](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/engineering-behavior-standard.md#18-%E5%91%BD%E4%BB%A4%E4%B8%8E%E8%BF%9B%E7%A8%8B%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9Fmust) 维护。本节只定义证据；测试授权继续沿当前任务及本标准的测试选择规则。

持续服务至少记录：宿主 owner、工作树/服务身份、监听 PID、启动时间、日志与精确停止入口。Linux 核对监听进程和启动主进程的实际 cgroup 与所属服务单元一致；unit 的 active 状态须结合实际进程和协议健康判断。启动命令结束后，在独立调用中复查 PID、端口归属、HTML/资源或相应协议健康。

首次宿主接入或启动机制改变时，选择无业务副作用的隔离进程验证：启动方退出后仍存活；重复启动不产生第二实例；停止只影响目标实例。跨 Agent 回合存活必须在真实回合边界后回读，不能用函数返回或同回合等待替代。未完成时报告 `LIFECYCLE_UNVERIFIED`，标明已完成的宿主归属/CLI退出检查与下一次回读责任人。

复用已验证的同一宿主机制时，引用原机制证据并核对当前实例，避免每次重复搭建生命周期测试。用户注销存活和宿主重启自启只在明确需要时分别验证。协议健康、浏览器打开、登录成功和业务流程分别报告；未运行的层级保留未验证状态。

## 6) 延后 E2E 的复现方式

获得 E2E 授权后的失败复现优先使用：

```bash
python tools/dev-cli/dev.py test run
```

若 dev CLI 不可用，则回退到：

```bash
pnpm -C src/web test:gate
```

按 `failure-packet.json` 中 `reproCommand` 与 `traceIds` 回放；若存在 `failureEvidencePath`，优先读取 `failure-evidence.json` 中的 correlation 与 recommendation 摘要。

若需要 repo-local 调试控制面，可使用：

```bash
pnpm -C src/web run test:control read failure-summary --latest
pnpm -C src/web run test:control mutate run-playwright-spec --app backoffice-admin --spec e2e/gateway-routing.spec.ts
```

上面的 mutate lane 仅用于诊断收窄；最终对人放行入口仍以 `python tools/dev-cli/dev.py test run` 为准。

## 7) 正反例

✅ 正例：

```bash
WT_ID=3 python tools/dev-cli/dev.py test run
```

✅ 正例（由 dev-cli 先分配并准备 runtime）：

```bash
python tools/dev-cli/dev.py runtime allocate
python tools/dev-cli/dev.py runtime prepare
python tools/dev-cli/dev.py test run
```

✅ 正例（直接使用底层权威命令作为回退）：

```bash
WT_ID=3 pnpm -C src/web test:gate
```

❌ 反例：

```bash
pnpm -C src/web test:e2e
 # 直接跑 e2e 且未准备 run-namespace/port-map，导致环境不稳定
```

## 8) Real API E2E Testing（真实 API 端到端测试）

### 8.1 Database Verification Pattern（数据库验证模式）

**禁止直连数据库**。使用 Playwright `request` context 通过后端 API 验证数据库状态。

```typescript
// ✅ 正例：通过 API 验证数据库
const { response, data } = await request.get(
  `${cfg.saasServiceOrigin}/api/saas/tenants/${tenantId}`,
  { headers: authHeaders(token) },
);
expect(response.status()).toBe(200);
expect(data).toHaveProperty("name", expectedName);

// ❌ 反例：直连数据库
// const result = await db.query('SELECT * FROM SaasTenants WHERE id = ?', [tenantId]);
```

### 8.2 Async Operations Polling（异步操作轮询）

对于异步操作（如 TenantFacts 创建），使用轮询模式验证：

```typescript
// 轮询最多 30 次，每次间隔 1 秒
for (let attempt = 0; attempt < 30; attempt++) {
  const response = await request.get(url, { headers: authHeaders(token) });
  if (response.ok()) {
    return { response, data: await response.json() };
  }
  if (attempt < 29) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
```

### 8.3 Complete Verification Chain（完整验证链）

每个 CRUD 操作必须验证完整链路：

1. **Network Verification（网络验证）**：

   ```typescript
   const responsePromise = page.waitForResponse(
     (response) =>
       response.url().includes("/api/saas/tenants") &&
       response.request().method() === "POST" &&
       response.status() === 200,
     { timeout: 30_000 },
   );
   ```

2. **Database Verification（数据库验证）**：

   ```typescript
   const { response, data } = await querySaasTenant(request, token, tenantId);
   expect(response.status()).toBe(200);
   expect(data).toHaveProperty("name", expectedName);
   ```

3. **UI Verification（界面验证）**：
   ```typescript
   await page.waitForTimeout(2000); // Wait for list refresh
   const tenantRow = page.locator(`table tr:has-text("${tenantName}")`);
   await expect(tenantRow).toBeVisible({ timeout: 10_000 });
   ```

### 8.4 Evidence Collection（证据收集）

测试失败时必须收集所需证据，具体类型按断言和采集配置选择。能力边界：

- **Screenshot**：每个关键步骤留存截图，证明对应身份、状态与视口的画面；完整用户路径另需操作与业务证据。
- **Video**：记录操作和阅读时序；可读性与覆盖范围通过 metadata、抽帧及适用人工检查确认。
- **Playwright Trace**：提供执行轨迹及配置采集的调试信息；`retain-on-failure` 保留失败尝试，`on-first-retry` 在首次重试采集，首次执行的轨迹需按实际配置判断。
- **HAR**：由独立 `recordHar` 配置生成的 HTTP archive；Trace 配置本身不产生独立 HAR。只有实际生成、保存的 HAR 才能作为该类证据。
- **DOM/readback**：证明特定时刻的页面或业务状态；API JSON 标注为 API readback，直接数据库查询才标注为数据库快照。
- **Performance snapshot**：证明所读取指标的时点/窗口；长任务等事件断言按 I2 预先采集。

能力语义参考 [Playwright recording options](https://playwright.dev/docs/test-use-options#recording-options) 与 [recordHar](https://playwright.dev/docs/api/class-browser#browser-new-context-option-record-har)。证据充分性统一按上文 Assertion 与 Evidence Contract 裁决。

```typescript
// 保存 API readback
fs.writeFileSync(
  path.join(evidenceDir, "tenant-create-db-saas-tenant.json"),
  JSON.stringify(tenantData, null, 2),
);
```

### 8.5 Test Cleanup（测试清理）

必须在 `afterEach` 中清理测试数据：

```typescript
test.afterEach(async ({ request }) => {
  if (testTenantId && authState) {
    try {
      await request.delete(
        `${cfg.saasServiceOrigin}/api/saas/tenants/${testTenantId}`,
        { headers: authHeaders(authState.accessToken) },
      );
    } catch (error) {
      console.warn(`[cleanup] Failed to delete test tenant:`, error);
    }
    testTenantId = null;
  }
});
```

### 8.6 Authentication Infrastructure（认证基础设施）

认证基础设施拆分为两层：

1. `auth-state.setup.ts`
   - 每个 app 的 setup spec 负责执行一次真实登录并持久化 `storageState`
   - 运行入口由 Playwright project dependency 驱动，不单独改写 gate 命令
2. `fixtures/auth.setup.ts`
   - 仅保留显式 UI 登录、登出、切号，以及读取当前页认证态的辅助能力
   - 适用于登录 canary、需要主动清空后再次登录的异常场景

认证业务流推荐：

```typescript
import { getCurrentAuthState } from "./fixtures/auth.setup";

test.beforeEach(async ({ page }) => {
  await page.goto("/saas/tenants", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  const authState = await getCurrentAuthState(page, { allowEmptyTenant: true });
});
```

显式 UI 登录只保留给 canary 或需要主动重建会话的场景：

```typescript
import { login } from "./fixtures/auth.setup";

const authState = await login(page);
```

### 8.7 Evidence Directory Structure（证据目录结构）

```
test-reports/web/runs/{run-id}/
├── gate/
│   ├── gate-result.json
│   ├── failure-packet.json
│   ├── failure-evidence.json
│   ├── dependency-report.json
│   ├── artifact-index.json
│   ├── tenant-create-01-form.png
│   ├── tenant-create-02-filled.png
│   ├── tenant-create-03-success.png
│   ├── tenant-create-04-list-refresh.png
│   ├── tenant-create-db-saas-tenant.json
│   └── tenant-create-db-tenant-fact.json
└── playwright-report/
    └── index.html
```

### 8.8 Mock API Migration（Mock API 迁移）

**禁止使用 Mock API**。所有 E2E 测试必须使用真实后端：

```typescript
// ❌ 反例：Mock API
// await page.route('/api/saas/tenants', (route) => {
//   route.fulfill({ json: mockData });
// });

// ✅ 正例：Real API
const responsePromise = page.waitForResponse((response) =>
  response.url().includes("/api/saas/tenants"),
);
```

### 8.9 参考实现

- **Auth Fixtures**: `src/web/apps/backoffice-admin/e2e/fixtures/auth.setup.ts`
- **Auth Setup Projects**: `src/web/apps/*/e2e/auth-state.setup.ts`
- **Tenant context canary**: `src/web/apps/backoffice-admin/e2e/tenant-isolation-canary.spec.ts`
- **Access business E2E migration record**: `docs2/plans/2026-09-02-test-asset-cleanup/reports/2026-09-03-access-governance-e2e-retirement-execution.md`
- **API Helpers**: `src/web/apps/backoffice-admin/e2e/helpers/tenant-e2e.ts`

### 8.10 Real API Spec Naming Convention

Real API E2E specs MUST use the `.real.` filename convention:

- `{page}-management.real.spec.ts` — real API acceptance spec
- `{page}-management.spec.ts` — mock-only UI smoke (if needed)

The `.real.` convention is recognized by `classifySpec` in
`tools/pi-call/src/services/e2e-spec-inventory-service.ts` and takes
precedence over mock-signal false positives.


## Test Governance — shared contract

本节是测试治理稳定条款的唯一规范入口；设计计划与阶段技能引用本节，不另立规范。

## Governance Profile

| Profile | 适用范围 | 工件形态 | 默认执行 |
| --- | --- | --- | --- |
| `LOCAL_LIGHT` | 日常本地功能、明确缺陷和单个 Module 改动 | Test Intent、Test Change Set、Test Selection Result 作为一个 Stage Result 内的三个逻辑对象 | `AGENT_FAST` → `CHANGE_AFFECTED` |
| `GOVERNED_EXPANDED` | Contract 变化、认证、支付、Gateway、迁移、核心 Journey 和跨服务高风险 | 三个对象各自使用版本化 ref，并绑定 Review 授权 | 按风险使用 `CHANGE_AFFECTED`、`MAIN_FULL`、`NIGHTLY` 或 `RELEASE` |

Profile 在 Plan 入口确定。触发条件发生变化时升级到 `GOVERNED_EXPANDED`，并使当前 Test Change Set 重新进入 Review。

### 三个逻辑对象

| 对象 | produces | consumes / validates | 必要字段 |
| --- | --- | --- | --- |
| Test Intent | Contract 负责新行为、Contract 变化和业务预期澄清；Plan 可为 confirmed bug、明确既有规则或预期清晰的 Test Card 创建 `LOCAL_LIGHT` intent | Review 校验依据与风险所有权 | `testIntentId`、`basisType`、`basisRef`、场景、业务风险、预期结果、`primaryLayer`、现有覆盖 refs |
| Test Change Set | Plan | Review 裁决并绑定开发授权 | `testChangeSetId/ref`、`testIntentRefs`、资产动作、计划命令、Change 与路径范围、unrun 风险 |
| Test Selection Result | Develop | Acceptance 按最终 diff 独立复核 | `testSelectionResultId/ref`、最终 diff ref、selected/run/unrun、精确命令、结果、失败分类、耗时、证据 refs |

`testGovernanceRef` 是开发授权统一消费的句柄：`LOCAL_LIGHT` 指向 `<planRef>#test-governance`，`GOVERNED_EXPANDED` 指向包含三个版本化对象 ref 的治理清单。该句柄复用现有 `planRef`，无需新增 hash。`unrun` 记录已计划且当前阶段未选择或未执行的稳定测试项、原因、触发条件和责任阶段。

### Canonical object schema and ownership

Test Governance 的 canonical 记录以一个 Change 为边界。`testGovernanceId` 是稳定逻辑主键，`revision` 是递增的语义修订号，`testGovernanceRef` 是授权时消费的具体版本引用，例如 `<testGovernanceId>@3`。版本引用承担可读版本定位，不承担 Git hash 的职责。

三个逻辑对象共享 `id`、`revision`、`owner`、`sourceRefs`、`validity` 元数据。`owner` 同时记录 `businessFactOwner` 与 `stageOwner`。

| 对象 | 生产者 | 必要领域字段 |
| --- | --- | --- |
| Test Intent | Contract / Plan | `basisType`、`basisRef`、场景、风险、`expectedOutcome`、`primaryLayer`、`existingCoverageRefs` |
| Test Change Set | Plan / Review | `testIntentRefs`、`assetActions`、`commands`、`scope`、`executionLane`、`unrunRisks`、E2E 准入字段 |
| Test Selection Result | Develop / Acceptance | `diffRef`、`selected`、`run`、`unrun`、`commands`、`results`、`failureType`、`duration`、`evidenceRefs`、`selectionDelta` |

`validity` 使用 `ACTIVE`、`SUPERSEDED`、`INVALIDATED`，并以 `supersedes` 或 `invalidatedBy` 保留替代和失效 decision ref。依据、预期结果、主要 Test Layer、Test Asset Action、命令、Scope、Execution Lane、E2E 准入字段或 `approvedScope` 发生语义变化时，当前授权标记 `INVALIDATED`，Plan/Review 生成新 revision、planning commit、ref 和授权记录。授权范围内的实现或测试结构缺陷沿用原 revision，并追加 Test Selection Result；Acceptance 的选择差异记录 `selectionDelta` 与 `unrun`。

### Test Layer 决策表

| Test Layer | 主要证明的风险 | 进入条件 | 升级信号 | 职责边界 |
| --- | --- | --- | --- | --- |
| `STATIC` | 类型、依赖、结构与静态规则 | 风险可由编译、lint、schema 或静态分析完整判断 | 需要执行行为或状态变化 | 只证明静态性质 |
| `UNIT_COMPONENT` | 纯领域规则、状态转换、组件交互与确定性映射 | 依赖可由稳定输入或轻量 fake 表达 | 数据库、消息、HTTP、权限中间件或真实 Module 装配决定结果 | 聚焦一个 Implementation 单元或组件行为 |
| `MODULE_INTEGRATION` | Module 内 Application、Domain、Repository、数据库与消息 Adapter 协作 | 风险位于真实 Module Seam 或持久化语义 | 跨进程 Interface 兼容或跨 Module 用户结果成为主风险 | 聚焦一个 Module 的真实装配与 Seam |
| `CONTRACT` | HTTP/Event/DTO/schema、错误、权限和消费者兼容 | 生产者与消费者可通过版本化 Interface 独立验证 | 需要证明完整用户结果或真实运行态编排 | 聚焦 Interface 兼容与失败语义 |
| `JOURNEY_E2E` | 跨 UI、runtime、API 与持久化的核心用户结果 | E2E 准入字段完整且低层测试无法证明目标风险 | 外部硬件、人工体验或正式环境成为主风险 | 聚焦少量核心 Journey verdict |
| `EXTERNAL_MANUAL` | 第三方、设备、人工体验和正式环境观察 | 自动化环境无法稳定提供目标事实 | 可重复确定性行为已经形成 | 聚焦外部与人工证据 |

每项业务风险只指定一个 `primaryLayer`。第二层测试需要 `independentSignal` 与 `whyPrimaryLayerInsufficient`，说明它提供的独立失败信号。

### 正交维度

| 维度 | 枚举 | 用途 |
| --- | --- | --- |
| Test Layer | `STATIC`、`UNIT_COMPONENT`、`MODULE_INTEGRATION`、`CONTRACT`、`JOURNEY_E2E`、`EXTERNAL_MANUAL` | 表达风险主要由哪一层证明 |
| Execution Lane | `AGENT_FAST`、`CHANGE_AFFECTED`、`MAIN_FULL`、`NIGHTLY`、`RELEASE` | 表达测试在什么反馈周期执行 |
| Test Asset Action | `ZERO`、`ADD`、`MODIFY`、`MERGE`、`REWRITE` | 表达本次 Change 对测试资产的动作 |
| Test Card Evidence Tier | `Fast`、`Focused`、`Journey`、`External` | 沿用 Test Card 的证据裁决等级 |

`FOCUSED`、`AFFECTED`、`FULL` 是测试选择 Scope。Asset Lifecycle 的 `CORE/NIGHTLY/QUARANTINE/RETIRED` 状态由独立测试资产方案维护；本标准只消费已确认状态。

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
Develop ── approved test actions + final diff ──► Test Selection Result
                                                   │
                                                   ▼
Acceptance ── independent selection review + evidence verdict
```

### 测试资产动作准入

1. Test Intent 依据来自已接受验收、当前业务规则、版本化 Contract、confirmed bug 或适用 Test Card；实现代码只提供调查证据。
2. Plan 先搜索相关测试、Test Card、Contract 和核心 Journey，再选择 `ZERO/MODIFY/MERGE/REWRITE/ADD`。
3. `ADD` 必须记录 `uncoveredRisk`、`nearestExistingTest`、`whyExistingCoverageInsufficient`、`expectedFailureMode` 和 `primaryLayer`；字段缺失时返回 `NEEDS_CONTEXT`。
4. Review 批准的风险覆盖完成后，Develop 停止生成测试。
5. 缺陷回归测试提供修复前失败或等价故障变异证据。

### 失败分类与断言权限

失败类型为 `BUSINESS_REGRESSION`、`TEST_DEFECT`、`EXPECTATION_OBSOLETE`、`CONTRACT_MISMATCH`、`ENVIRONMENT_DEFECT`、`FLAKY`、`UNKNOWN`、`NOT_APPLICABLE`。

- `BUSINESS_REGRESSION` 修复 Implementation，并保留修复前失败证据。
- `TEST_DEFECT` 允许修复测试结构，并记录缺陷证据。
- `EXPECTATION_OBSOLETE` 只由新 Contract、已批准 Decision 或明确需求变更授权；断言变更记录 `basisRef` 与 `expectationDelta`。
- `CONTRACT_MISMATCH` 返回 Contract 或 Review。
- `ENVIRONMENT_DEFECT` 与 `FLAKY` 记录可复现信息和隔离结果。
- `UNKNOWN` 返回 `NEEDS_CONTEXT`，停止自动修改测试或 Implementation。

### Journey E2E 准入与执行

`JOURNEY_E2E` 必须同时记录 `journeyRef/acceptanceId`、`seamRisk`、`whyLowerLayerInsufficient` 和目标 `criticalSpec`。Agent 优先复用适用 Test Card 与 `src/testing/registry/catalog-data.json`；缺少准入字段时保留为 `unrun`。

本地默认只运行受影响 `criticalSpec`。核心 Journey、认证、支付、Gateway、跨服务 Contract、迁移、发布或明确完整验收触发完整 Journey/Full gate。条件式 E2E 先读取 dev-cli runtime 状态，并消费控制面返回的复用决定；同一 Test Change Set 复用已准备的 runtime、认证状态和测试数据就绪结果。每次 `test run` 接受控制面返回的 `runId`，证据按该 `runId` 隔离；多个相关场景优先使用现有 registry scope，单个 Journey 风险使用一个 `criticalSpec`。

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
3. E2E 准入成立时运行受影响 `criticalSpec`。
4. 共享基础包、全局配置、依赖锁文件、构建脚本、认证、Gateway、迁移、跨服务 Contract、多应用/服务、提交/合并前要求或用户明确要求触发 `FULL`。

Stage Result 记录 `feedbackDurationMs`、`selection(primaryLayer + scope)`、`testAssetDelta` 和条件式 `escalationReason`；发生重试时追加 `retryCount`。前三个真实 Pilot 只采集观察数据，Pilot 完成后再决定 P50/P95、queue time、flake rate 和硬时间门禁。

### 执行能力成熟度

| 状态 | 判定 |
| --- | --- |
| `DEFINED` | Profile、对象、决策表、精确仓库命令和结果格式已定义 |
| `PILOTED` | 后续真实开发中依次完成一个前端 Module、一个后端 Module 和一个满足 E2E 准入的纵向切片，问题已回写 |
| `ENFORCED` | 对应 lane 具备选择器、结果工件和流水线裁决，并通过试点门槛 |

成熟度必须按具名范围和实际证据裁决；局部后端试点不提升其他模块、前端或 E2E 的成熟度。

### Backend Phase 3: actual delta gate

本节保留 Coffee.Idempotency、Settings、Device 三模块 pilot 的历史证据。当前 MR 差量入口在本地使用显式 `BACKEND_TEST_CHANGE_SET`，由 delivery adapter 将声明的 Base/Head 与测试资产动作对账到当前源码动态发现的测试项目。pilot 资料用于审计与回放，当前裁决以显式变更集、当前发现和实际证据为准。

复用清单：

| 已有能力 | 缺口 | 最小位置 |
| --- | --- | --- |
| Test Intent / Change Set 与 adapter | 声明未对账真实 Base/Head | adapter 校验合同；`scripts/backend-tests/validate.py` 裁决差量 |
| discovery / inventory / taxonomy | 单次观测未绑定版本与源码差量 | inventory 可限定项目；保留全量默认；相同 helper 分别发现两侧 |
| Layer trait / ABP 基类 | 试点 SQLite fixture 未进入证据 | metadata 中记录真实 IClassFixture 类型；taxonomy 累积已审查具体 fixture |
| 历史 backend-test job | 已于 2026-10-15 取消 CI 测试 | 本地执行完整 runner 与差量校验并提交证据，CI 保留其他检查 |

`primaryLayer` 表达风险，taxonomy layer 表达实际证据，action 表达测试资产动作，三个维度不可互相替代。
`UNIT_COMPONENT` 对应 Unit、`MODULE_INTEGRATION` 对应 Integration、`CONTRACT` 对应 Contract。
STATIC 的 Architecture 证据只证明结构；它不能替代业务 Integration/Contract。
JOURNEY_E2E 不由本后端 inventory 裁决；EXTERNAL_MANUAL/Other 不构成自动业务覆盖。

后端 Change Set 的 action 可附 `evidence`：复用 basisRef、intentRef、expectedOutcome，补 reason、searchScope、coverageRefs、real/fake dependencies 与 reviewRef。
ZERO 必须有覆盖；同一行为不足优先 MODIFY；独立未覆盖风险才 ADD，并沿用原 admission 字段。
identityMappings 使用既有 test_id 的 oldId→newId 和 oldSource→newSource；既有身份算法与非碰撞 ID 保持稳定。
限定例外（[Human 决定修订 #319](https://github.com/66cafe/66cafe_development/issues/319)）：同一项目内 FQN 与截断 display 相同、没有显式 test_id 的原始发现记录，可将已有非空且可区分的 Adapter ID 加入身份输入。显式 replay test_id 保持原值；缺失或重复的 Adapter 身份、最终重复 test_id 继续拒绝。此例外只消歧真实发现碰撞，不减少或合并参数化 case。
未来碰撞组成员变化若使已有有效 test_id 改变，仍须显式 identityMappings 与等价审查；原基线因碰撞无法形成有效唯一身份时，保留失败、原始 Adapter 对账及消歧证据，不编造 oldId 映射。
纯身份变动需要可核对等价证明，参数化 case 集合必须一致。删除需替代覆盖或行为废止证据。
语义审查仍检查 Oracle、搜索充分性、真实依赖和删除安全；字段非空不代表通过。

历史自动门禁范围覆盖 Coffee.Idempotency、Settings、Device 三模块及治理输入，沿 worktree → test-flow → dev → test 逐段检查。当前本地差量门禁读取 `BACKEND_TEST_CHANGE_SET`，将声明的测试资产动作绑定到当前动态发现项目；该变更集范围属于差量合同，业务测试选择仍由当前 inventory 与 runner 裁决。
源码映射保守到文件；无法映射的测试支持文件、项目/共享构建配置变化影响整个试点。
新 Unknown/Mixed、已分类退化、未声明增删改、伪 ZERO、缺失或不可比基线均拒绝。
未相关修改的旧 Unknown 保留；注释/格式/分类元数据豁免只在 token 等价且声明理由后成立。
fixture 与 trait 冲突保留 Mixed；不能通过删除旧 Unknown 抵消新增 Unknown。
新增固定等待需 issue/reason；skip 必须带 issue/reason；quarantine 需 owner/expiry，且不计自动覆盖。

两侧记录 SHA、source tree、assembly digest、配置、SDK、adapter digest、分类器版本与工具 digest。
本轮 v2→v3 补充编译后 class trait 读取及已审查的 Coffee.Idempotency SQLite fixture 证据，保留既有规则；两侧均使用 v3 重新发现，分类变化单独审核。
缺失产物就真实构建/发现；不复用历史 #216 快照，不为差分跑两次全量业务测试。
`--head-built` 仅用于同一执行环境已构建当前 checkout 的产物；本地默认重建。

```bash
export BACKEND_TEST_CHANGE_SET=<current-change-set-path>
python scripts/delivery-gates/shared/scripts/aidlc_delivery_adapter.py --backend-delta \
  --base <actual-base-sha> --head <actual-head-sha> \
  --change-set "$BACKEND_TEST_CHANGE_SET" \
  --output test-reports/backend/phase-3/delta
```

执行前必须工作树干净；输出目录必须为空。入口复用原 schema 校验，产物为 base/head inventory 与 delta-report.json；退出码 0=通过、1=违规、2=证据或合同阻断。
MR 使用实际 diff base，Head 使用实际 checkout SHA；合并后 test 使用 before/after SHA 独立取证。
正常 MR 自动触发文档和 DoD 检查且无重复来源分支 push pipeline；测试在本地执行，MR 不满足 release job 规则。
validator 拒绝、job 失败、merge checks 阻断必须分别取证。项目设置仅由 Maintainer 修改。
只有具名范围真实合并阻断且已落库才能 ENFORCED；等待合并或缺少 merge checks 时仍为 PARTIAL。


### Backend Phase 4：显式执行组与 Shadow

rd-harness 日常执行继续消费已批准 Test Change Set：查现有完整 inventory → `run_all.py --inventory <dir> --list-groups` → 用 `--group <Module> --preview` 固定范围 → 显式组运行 → 回写 Test Selection Result。实际参数、来源校验和完整示例见 [backend runner](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/scripts/backend-tests/README.md)。配置必须与 inventory 相同；没有选择参数仍 FULL，局部通过不能豁免 Required FULL。

Shadow 仅使用 `--shadow-base <sha>` 在 FULL 之前固定建议，在同一 composite 内记录 FULL_PROJECTION。仅已审阅的哈希测试文件局部变化可建议单项目；shared、fixture、TestBase、治理/CI/构建配置及未知路径回退 FULL。独立组运行与投影分开记录；本地完整门禁仍执行全部 active tests。此能力不授权 Selected gate、Nightly、合并或发布。

Phase 5.1：当前源码没有 inventory 时，可先执行 `inventory.py --prepare` 重建并完整发现；DISCOVERY_READY 只证明当前 source/configuration 的发现完整，执行状态为 NOT_EXECUTED。随后由现有 group runner 提供开发反馈，最终 Required FULL 与 本地完整测试要求保持，CI 仅保留非测试检查。旧 FULL-derived READY 合同不变。

Phase 5.1 工具交付的 delta 工具现于本地使用显式 `BACKEND_TEST_CHANGE_SET`，其声明覆盖当前源码动态发现的测试项目与资产动作。三模块 pilot 的 ZERO 与 Phase 4 身份迁移映射保留为历史证据，不重复用于迁移后的比较；后续涉及测试资产变化时必须更新当前变更集，不能豁免 delta 校验。

Phase 5.2：`inventory.py --prepare --previous <inventory>` 在 `--no-incremental` build 后，可按当前 build 产物、项目配置、discovery tool、SDK/runtime、环境摘要和 helper SHA 复用完整 catalog；旧执行结果不可复用，证据不完整或发生变化时重新发现或 fail closed。`projectDiscovery` 保留每个项目的 fingerprint 与 disposition，结果仍为 `DISCOVERY_READY` / `NOT_EXECUTED`；Selected 反馈不能替代 Required FULL。
