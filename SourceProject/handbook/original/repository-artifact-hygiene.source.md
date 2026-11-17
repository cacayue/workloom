# Repository Artifact Hygiene

## Purpose

本标准定义仓库根目录、计划工件、验证证据和工具运行产物的归属。目标是让生成器拥有稳定输出路径，让根目录检查可以在本地和 CI 中复现。

## Root contract

仓库根目录承载少量入口文件、源代码目录、治理目录和固定工具目录。新的报告、日志、截图、临时文件先按下表选择归属，再写入文件系统。

`docs2/` 按主题承担现行正文、冻结材料及历史文档；原 `docs/` 根已按 [#467 迁移索引](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/2026-11-07-directory-retirement/README.md)退役。迁入原件保留 Phase、审批和历史身份；[落位决定](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/decisions/engineering/2026-10-20-current-documentation-docs2.md)记录范围，结果沿原计划维护。

根目录检查包含 tracked、untracked 和 ignored 项。`.gitignore` 负责版本控制过滤，`node scripts/verify-root-hygiene.mjs` 负责发现越界的根级名称。

固定工具目录按职责保留：`.agents`、`.codex`、`.gos`、`.pi`、`tools`。`.codebuddy`、`.opencode`、`.claude`、`.sisyphus`、`.artifacts`、`docs`、`openspec`、`.delivery-gates`、`.gstack` 九个项目根已退役，根卫生检查拒绝其重建；用户目录下的全局宿主不在此范围。

`.agent_context`、`.multica`、`.worktrees`、`tmp` 和缓存目录属于运行时边界。门禁运行记录归 `.gos/work/delivery-gates/`，浏览器运行状态归 `.gos/work/gstack/`，报告归 `test-reports/`；生成文件按各自工具契约管理。

受保护的证书、密钥和本地 secrets 由安全流程负责。根目录检查仅跳过这些名称的清理判定，不读取、不移动、不删除其内容；当前仓库的 `openiddict.pfx` 保持原位置。

## Artifact ownership

| 产物 | 固定归属 | 生命周期与负责人 |
| --- | --- | --- |
| 实施计划、实施报告 | `docs2/plans/<active-or-archive>/<task>/` | 任务 owner 生成；任务完成后随计划包归档 |
| 活动 AIDLC planning 与授权 | `.gos/rd/aidlc-docs/initiatives/<id>/`、`.gos/rd/initiatives/<id>/` | 变更 owner 分别维护规划与批准/checkpoint；由 [manifest](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.gos/rd/aidlc-docs/manifest.json) 路由 |
| OpenSpec 历史变更 | `.gos/rd/aidlc-docs/archive/openspec/<archive-id>/original/` | 历史原文及分类按 [OpenSpec 迁移入口](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/references/openspec-history.md) 查证；原命令只用于具名历史 ref 复现 |
| 迁入参考规格 | `docs2/references/specifications/`（230 份 OpenSpec 规格 + 2 份后端参考规格）；五份 CRUD 在 `docs2/handbook/standards/crud/` | 原规格 owner 保留原义；活动 Contract 和实施授权沿 AIDLC refs；迁移明细见 [OpenSpec 入口](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/references/openspec-history.md) |
| 门禁、验证、测试证据 | `test-reports/<area>/<run-id>/` | 执行器写入；按 testing-standards 保留和清理 |
| 浏览器 QA 报告 | `test-reports/gstack/` | QA 执行器写入；报告引用 run 级证据 |
| GOS 工作与运行产物 | `.gos/work/`、`.gos/runs/`、`.gos/archive/` | GOS 生命周期管理；禁止落到根目录 |
| 临时文件 | `tmp/<run-id>/` | 当前运行 owner 使用；交接后清理 |

根目录保留入口型 README、治理文件、构建配置和锁文件。`CODEX-IMPLEMENTATION-REPORT.md`、`validation-output.log`、`htmlcov/`、`playwright-report/` 等直接落在根层的产物属于越界信号，临时内容使用 `tmp/<run-id>/`。

## Generation rules

1. 生成器先执行 `git rev-parse --show-toplevel` 获取仓库根目录。
2. 输出路径使用仓库相对路径或由根目录拼接的绝对路径，并在生成前创建所属目录。
3. 生成器使用明确的归属路径，避免依赖当前工作目录的 `../../some-output.log`。
4. 运行结束后，保留可复现的报告路径；临时目录使用 run id 隔离。

实施报告示例：

```text
docs2/plans/archive/2026-08-25-openapi-v1-pickup-simulator-touch-flow/CODEX-IMPLEMENTATION-REPORT.md
```

## Checks

### Agent attachment lifecycle

1. 首次写入前，从仓库根运行根目录检查并记录退出码、失败项，作为本次运行基线。
2. 仅下载当前任务需要的附件。输出固定为 `tmp/<issue-id>/<run-id>/attachments/<attachment-id>/`；`run-id` 使用宿主运行标识，缺失时生成本次唯一标识并在本次运行内复用。各标识只能作为单个路径段，拒绝空值、`.`、`..`、路径分隔符及符号链接逃逸。
3. 使用鉴权 CLI：`multica attachment download <attachment-id> --output-dir <上述目录>`。每个附件 ID 独占目录以隔离同名文件；先检查本次目录内已有文件与来源记录，确认完整后复用，失败或不完整下载须明确记录后重试。禁止覆盖其他运行的下载。
4. 在本次 `tmp/<issue-id>/<run-id>/` 中记录 Issue ID、run ID、附件 ID、原文件名与本地路径的对应关系；记录不得包含凭据或带鉴权参数的 URL。
5. 交接所需证据上传到对应 Issue，或存入已有规范指定的证据目录。确认交接成功后只清理本次拥有的临时文件；平台附件原件、既有目录和其他运行的文件均须单独授权才能清理。平台明确要求的评论正文文件可按平台指定路径临时创建，发布成功后删除。
6. 最终回复前再次运行根目录检查并与基线对照。修复本次新增越界项；对既有失败报告实际 FAIL、归属与后续处理，不扩大清理范围。平台评论流程应在正文中如实列出已完成验证；正文发布成功并清理后，完成最后一次本地检查。

这是 Agent 必须执行的本地收尾流程。CI 只能检查其工作区实际存在的文件；本地 untracked 目录通常不会进入 CI。当前检查器检查根级名称，不验证深层附件路径或阻止写入；宿主权限层的写入拦截属于独立能力。

从仓库根目录执行：

```bash
node scripts/verify-root-hygiene.mjs
```

CI 的 `dod-validation` 在 DoD 校验前执行同一检查，DoD 完整输出写入 `test-reports/dod/validation-output.log`。发现越界项时，检查输出该项的 tracked、ignored 或 untracked 状态，并以非零退出码结束。

文档路径变更后执行：

```bash
pnpm -C src/web verify:doc-map
```

本标准与 `AGENTS.md`、`.gitignore`、`standards/testing-standards.md`、`workflows/dod-ci-integration.md` 共同构成路径治理入口；具体测试证据格式以 Testing Standards 为准。

## Acceptance scenarios

- 合法入口、固定工具目录和受保护安全文件存在时，根目录检查通过。
- 把报告或日志写入根目录时，检查输出明确的失败项和归属提示。
- 把报告写入任务计划目录、把验证输出写入 `test-reports` 后，检查通过。
- DoD CI 产物从 GitLab artifact 下载后，路径仍能回指 `test-reports/dod/`。

## RD Harness 工件管理

### 按职责决定 Git 归属

本节统一 `rd-harness-auto` 的工件分类、保全与交接。AIDLC planning 与 RD Governance 的职责、原决策身份及测试选择继续沿既有合同；不新增阶段或批准渠道。

| 类别 | 入 Git | 本地与归档要求 |
| --- | --- | --- |
| 规则、模板、生成源、正式客户端 | 是 | 保留正常工作副本；Git 远端须可取得对应版本 |
| Initiative、决定、计划、Units、测试治理 | 是 | 保持原版本与批准关系；派生包不能替代授权 |
| 版本化评审候选、Stage Result、disposition | 是 | 保留候选/历史状态；分享前检查敏感信息 |
| 脱敏 checkpoint、分类清单、归档回执 | 是 | 只记身份、路径、状态与证据引用；不携带秘密值 |
| 原始 session、prompt、日志、失败输出、必要生成前快照 | 否 | 运行与恢复期间保留；被批准、验收、事故或续跑依赖时必须受限异机归档 |
| 无引用且已证明可重建的缓存、中间输出 | 否 | 可本地保留；清理仍满足下文条件 |
| 凭据、证书、Cookie、auth state、安全控制标记 | 否 | 沿获准安全存储与独立安全备份；禁止混入普通证据包 |

文件后缀和目录名称只提供分类线索。生成中间件的可重建性须有输入、生成器版本和实际重建依据；未知时保留。原始会话一律先按受限、未完成安全审查处理。脱敏副本另立身份，其字节和原生续跑能力须独立验证。

分类清单逐文件记录原仓库相对路径、职责类别、大小、用于归档传输及恢复完整性验证的 SHA-256、原 Initiative/run 和保全状态。已有生成源与冻结原文保持原归属；旧批准不随分类改写。缺失原件列明缺口、受影响消费者、owner 和恢复条件，不以摘要补造。

### 目录与历史兼容

| 目录 | 职责与 Git 策略 |
| --- | --- |
| `.gos/rd/aidlc-docs/initiatives/<id>/` | 正式规划；入 Git，现有 manifest 路由不变 |
| `.gos/rd/initiatives/<id>/` | 决策、timeline、checkpoint、正式评审和回执；入 Git |
| `.gos/runs/rd/<id>/<run>/` | 新增原始执行工作集；整个 runtime 根忽略 |
| `.gos/archive/rd/<id>/<run>/` | 本地归档缓存；忽略，仍处于单机故障域 |
| `test-reports/`、`.gos/work/delivery-gates/initiatives/<id>/` | 测试/Native/Browser证据与执行包；原 `.delivery-gates/` 路径保留历史身份，当前消费者使用迁入路径 |
| `.config/` | 受保护配置、会话、运行态及恢复材料；禁止作为普通工件读取或清理，按原 owner 与任务授权操作；入口见 [本地配置](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/README.md) |
| 旧 `.sisyphus/secrets/` 历史引用 | 根目录已退役；安全输入继续由原 owner 按原任务与[本地配置入口](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/README.md)查证，不由目录退役推断已迁移或授予清理权限 |

新执行把原始 session/prompt/log/snapshot 写入 RD runtime 根，Stage Result 使用明确的仓库相对引用。既有执行器仍使用原测试路径；改路径须与真实调用方成组验证。`.gitignore` 负责过滤，不提供保密或备份保证。

根 `.gitignore` 保留通用工具、构建与运行根规则；历史任务专属规则集中在 `.gos/rd/initiatives/.gitignore`，AIDLC 执行副本规则集中在 `.gos/rd/aidlc-docs/initiatives/.gitignore`，避免在根文件重复登记任务名。

历史混合目录按职责分类兼容。已确认仅承载隔离源码或工具缓存的具名子目录使用目录规则，自动覆盖其后续生成文件；TRX、LCOV 等明确原始测试格式可在具名 Initiative 的执行范围内使用受限通配。禁止整体忽略 `reviews/`、跨任务 `issue-*` 或在混合目录泛化忽略 Markdown、JSON、会话目录；版本化评审候选保持可见。其余含义混合、尚不能按目录裁决的文件保留精确例外。变更时同步分类依据及规则范围，并验证现有原件、同类新增文件会被忽略，新合法评审、授权、回执与版本化候选仍可见。逐文件分类清单用于原件身份和恢复盘点，不要求逐文件维护忽略规则。已跟踪文件继续由 Git 管理。

历史原件保留原路径和字节。旧 decision payload、planRef、evidenceRefs 保持身份；新增记录附归档回执或恢复映射。必须移动时先受限复制、验证、恢复到原相对路径并由实际消费者验收，随后才可申请源清理。

### 生成前与交接检查

在复制隔离源码、生成metrics/会话/日志前，执行 `node scripts/verify-artifact-hygiene.mjs --raw-dir <workspace> --formal-dir <governance-directory>`。该检查只读、不创建目录；原始根必须被所属Git仓库忽略，正式结果保持Git可见。Git外隔离临时根仍可用，符号链接按实际目标判断。新RD输出使用已有runtime根，普通测试沿test-reports；历史已分类忽略根只用于原任务的明确续跑。

交接执行 `node scripts/verify-artifact-hygiene.mjs --scope <task-directory>`，覆盖本任务暂存、未暂存和未跟踪路径；多个实际任务根分别检查。默认无scope只检查暂存差量，由lefthook消费；MR的documentation-check用 `--base-ref` 检查新增提交，不追溯无关旧文件。检查拦截治理目录中的工作副本、缓存、会话和原始测试结果，以及强制暂存的RD runtime/archive原件；明确版本化源码评审候选和正式记录继续可用。

检查失败先修实际生产者输出路径；原件保全、历史批准、产品验证与清理授权保持独立。此检查只覆盖明确结构/格式，不能代替敏感内容审查或归档恢复验收。

输出前缀为 `ARTIFACT_HYGIENE_PASS`、`ARTIFACT_HYGIENE_FAIL` 或 `ARTIFACT_HYGIENE_ERROR`；退出码分别为0（通过）、1（差量含原始执行工件）、2（参数、路径或Git检查错误）。工具只读取本机路径元数据与Git状态，不创建、移动、删除或上传文件；相同输入与状态重复检查结果一致。`test-reports/` 继续沿既有忽略与正式资料显式选择合同，已跟踪正式报告和截图仍可修订。

### 异机归档与恢复

异机目标未选定时，记录 `storage.status: PENDING_CONFIGURATION`（待配置），对象定位为空；上传、独立读回和恢复分别记录 `NOT_RUN`，`cleanup.status: BLOCKED`。不得用本地缓存、Git 忽略、上传意向或短期 CI artifact 代签异机备份。

归档顺序：停止原写入者并固化 checkpoint → 盘点引用闭包及安全分类 → 按相对路径复制原件 → 上传既有获准私有异机存储 → 独立下载读回 → 隔离恢复 → 接收方消费和交接。失败保留源及不完整副本，仅阻塞依赖该证据的交接/验收/清理。

一个运行包对应一份包内清单。清单含逐文件路径、大小、SHA-256、采集窗口及缺失项；字节一致与采集完整性分别裁决。Git 回执记录来源 Git/plan/run/attempt、清单引用、不可变对象位置与版本、包校验值、安全类别、owner、留存要求和读回/恢复证据。包先固化，回执单独入 Git，避免自身校验循环；更新生成新对象并保留旧版本。

上传前安全审查覆盖真实待传材料。只使用获准渠道和最小权限，不记录密码、访问令牌或临时签名 URL。普通包不包含安全输入；必须保留的敏感原件沿独立获准保管渠道处理，权限与恢复密钥负责人明确后才可传输。现有模式脱敏器不能证明原始 session 全量安全。

恢复前确认接收方可取得精确 Git 对象及 plan，未推送提交登记缺口。WIP 优先用已授权 checkpoint commit，否则保留绑定基线的 patch 与未跟踪清单。恢复到隔离目录，拒绝绝对路径、路径穿越、符号链接逃逸及覆盖现有 WIP；先验证对象/文件完整性，再按原路径重建消费者输入。

原生续跑使用原 session、显式执行器/模型与获准工作目录；新机器 PID 不承接旧机器存活状态。原生会话无法加载时记录 `BLOCKED`；在既有授权内从 Git/WIP 与交接重建会话时另记“重建恢复”，保护原会话和旧批准。恢复映射单独记录，不静默替换历史内容或模型。

凭据和 runtime 经各自获准渠道准备；保留 Native 一次性执行标记，禁止重复业务动作。重新校验当前工作树与授权绑定并编译执行包，漂移沿现有 Review 处理。历史 PASS 仅属于原候选/环境。分别交付“审计材料恢复”和“执行恢复”结果；同机隔离演练须标为同机，真实跨机器成功须有接收机器与实际消费证据。

引用闭包从当前 Git 记录、批准与续跑交接出发，包含被引用的 `test-reports/`、原字节备份及派生包所需输入。自动提取明确路径仅提供导航；别名、模板、历史缺失和未解析引用由 owner 复核。原 collector 明确省略的 stdout 保持原采集语义，不从摘要重造完整日志。回执不授予新执行权限。

### 留存、责任与验收

| 对象 | 留存规则 |
| --- | --- |
| Git 治理事实 | 随仓库历史保留 |
| 批准、验收、事故的唯一原始依据 | 不自动到期，随所属记录生命周期保留 |
| 未验收、有争议、续跑需要、归档或恢复失败 | 保全全部相关原件，暂停清理 |
| 已闭环的一般归档 | 建议 180 天；实际保留期须 owner 确认 |
| 已闭环本地缓存 | 建议在异机读回、恢复、接收方交接均通过后保留 30 天；须 owner 确认 |

实际保留期未确认时不得按建议期限清理。包按其中最高留存要求管理。到期只形成清理候选，实际删除还需授权；本规范不授予自动删除权限。任务明确要求“恢复验证前保留全部原件”时，覆盖缓存的一般清理建议。

- Root 负责分类、引用完整性、缺口和最终交接；Worker 负责完整采集及停止写入后的快照。
- Reviewer 独立核对原件身份、引用、差量和恢复证据；存储 owner 负责访问、密钥恢复、保留与可取回性。
- 仅在跨机器交接、源清理或消费必须归档的原始证据完成验收时要求对应归档；普通开发步骤沿原门禁继续。
- 清理前具备：独立读回通过、所需恢复通过、接收方实际消费、保留期届满及源清理授权。
- 归档/恢复实现须验证缺失、篡改、路径逃逸、权限拒绝及 WIP 冲突；未运行项明确 `NOT_RUN`。
- 既有 `archive_runtime_artifacts()` 是 delivery-gates 白名单内的本地移动；不得直接用于历史 RD 原件保全。现有 CI artifact 到期策略不能代替本节留存要求。

本标准负责政策。阶段合同和工具仅引用本节并落实各自使用点，不复制一套留存规则。阶段结果分别记录分类完成、归档配置、上传、读回、恢复和交接状态；阶段一盘点完成不能声明跨机器可恢复。
