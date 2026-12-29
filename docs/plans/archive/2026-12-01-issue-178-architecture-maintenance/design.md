# 三道防线、规则落点与切片 3A/3B 规范

## 目标与不变量

1. 每条业务规则只保留一个权威入口，其他位置引用它。
2. Workloom 拥有 Run/Attempt 生命周期与执行策略裁决；Provider 适配层保留原生会话、协议与能力事实，不支持的能力明确报错，不伪造兼容。
3. 同一时间最多推进一条治理切片；领域体检默认只读出报告，未经人工拍板不改代码。
4. 严守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 与**零测试改动**边界：不新增第二套测试运行器，不新增、修改或删除任何测试文件；不把邻近单测当作未覆盖生产路径的证明。
5. 每条新增静态门禁在验收时须完成一次临时坏例 CLI 探针（真实坏例报指定规则并退出非零 → 合法近邻放行 → 修复后全绿 → 清除临时坏例），并在验收结论中注明“缺持久回归反例（按授权未写测试）”。

## 架构与模块边界

| 防线 | 入口与载体 | 职责边界 |
| --- | --- | --- |
| ① 事前找入口 | `docs/decisions/README.md`、4 份 `DOCUMENTATION.md`、普通 Issue 与 `docs/plans/_templates/`、`.agents/skills/`、`pnpm guidance search` | 定位权威符号与生效决策，强制写清复用选择与撤旧责任人；只指引，不授予执行或写测权限。 |
| ② 事中禁绕过 | `pnpm run check:conventions`（含 `C22`–`C25` 与 `docs/` 断链）、`.oxlintrc.json`、`pnpm guidance scan`、`pnpm check:knip` | 用确定性检查拦截跨包相对路径、服务端反向依赖、无理由忽略与文档断链；只判边界，不代人判断相似代码是否应合并。 |
| ③ 事后防假绿与体检 | 临时坏例 CLI 探针、`metrics:dry` / `metrics:crap`、`improve` + `why`、仓内 `correct` 四列表 | 证明新门禁真能拦住坏例；按跨域范围输出只读体检报告交人决策；把批准后的错因沉淀为规则或清单。 |

切片落地后的全周期流程（未接入技能与未落地规则不作为当前验收依据）：

1. **开发前（同时覆盖普通 Issue 与计划包）：** 读目标目录 `DOCUMENTATION.md` 与 ADR 速查表；用 `how` 找现行实现、用 `why` 查历史理由；运行 `pnpm guidance search <关键词>`；设计时在 `architect` 与 `codebase-design` 中二选一不叠跑；按需填写下节「开发前四项检查」。**人工审阅点 1**：先审归属、四选一、外部工具判据与撤旧计划，再写代码。
2. **开发中：** 共用契约不抹平 Provider 能力差异；仅在多布尔字段存在非法状态组合且引发实际缺陷时，于同范围改为判别联合（不强改 `active.status` / `cancelRequested` / `interruptSent` 这类正交字段）。运行 `pnpm run check:fast`、`pnpm guidance scan`、`pnpm metrics:dry <目标路径>` 与 `pnpm check:knip`，契约变更用 `blast-radius` 查直接调用方。**人工审阅点 2**：提交前对照计划说明三项——是否走唯一入口、有无新增重复或死代码、旧入口是否按约推进退役。
3. **开发后与跨域巡检（切片 3B 首次试点范围：`apps/server/src/{runtime,providers,main.ts,transport/http}` + `persistence/runtime`）：**
   1. 跑明确命令获取客观热点：`pnpm metrics:dry apps/server/src/runtime --threshold 0.75 --min-lines 4`（同时跑一次 `pnpm metrics:dry apps` 对照防假阴性）、`pnpm metrics:crap apps/server/src/runtime --no-coverage`（注明无覆盖率时 CRAP 为 `N/A`，仅作 `CC` 复杂度排序）、`pnpm check:knip` 与 `pnpm guidance scan`。
   2. 用 `improve-codebase-architecture` 与 `why` 区分同一规则的重复实现与应隔离的协议差异。
   3. **人工审阅点 3**：输出只读领域报告，须逐项回答三个问题——授权裁决在哪（引用 `main.ts` / `routers.ts`）、错误分类有几套（引用 `provider-registry.ts` / `error-mapper.ts`）、装配层有无 provider 具体硬编码（引用 `provider-registry.ts` `codex` 判断），由人工勾选同意项并记录暂缓理由。
   4. 将勾选项拆独立单修复，并沿仓内 `correct` 在 `docs/lessons/` 或 `.agents/notes/` 登记四列表：**错误类别 / 强制机制 / 历史反例（含 commit 或 PR）/ 复跑命令**。
4. **定期维护核查（迁移 PR 验收与所属里程碑收口各查一次）：** 不另建仪表盘，直接查三项——按真实 diff 数改一条规则改了几处、按生产引用数旧入口还剩多少调用方、按 Issue/评审记录查同类架构问题是否复发。

## 接口契约与状态机

**1. 现行决策速查表（切片 1）：** 置入 `docs/decisions/README.md` 顶部，按存储、协议、运行时与流、恢复与进程、UI 与验证、治理 6 个领域列行；每行一句话写清生效条款并链接对应最新 ADR，保留历史列表。ADR 局部修订时，由该变更负责人在同一 PR 更新受影响行。后续可另单让 `pnpm flow` 在触及 `packages/contracts/`、SQLite schema 或 `runtime` 公开契约时提示核对 ADR（提示不代替决策更新）。

**2. 四份核心目录 `DOCUMENTATION.md`（切片 1）：** 每份不超过 120 行。顶部必填三项防过期元字段：`owner`、`last_verified_at`、`recheck_when`（列明触发复核的关键文件或 ADR）。正文固定四节：「职责与非职责」「拥有的状态与唯一写入入口（附权威符号锚点）」「依赖方向与外部契约」「不能破坏的约束」。无持久状态直接写无。同时将 `docs/` 相对链接校验并入 `check:conventions`。

| 目标路径 | 必须点名的权威问题 |
| --- | --- |
| `packages/contracts/DOCUMENTATION.md` | 哪些类型属共享线协议？消费方从何处导入？ |
| `apps/server/src/runtime/DOCUMENTATION.md` | 谁推进 Run/Attempt（点名 `runtime-host` / `run-executor` 符号）、谁裁决执行策略？ |
| `apps/server/src/providers/DOCUMENTATION.md` | 谁提供适配器与能力事实、能力不支持时如何明确报错？ |
| `apps/desktop/src/features/thread/DOCUMENTATION.md` | 哪些状态属本地草稿，哪些必须以 Host 读回为准？ |

**3. 开发前四项检查（切片 2，挂进普通 Issue 审阅入口 + 计划/设计模板）：** 同一任务只写一份，另一处链接过去；按需填写：

1. **归属模块与唯一入口**：列出目录、权威符号与直接调用方（仅跨模块或共享规则必填）。
2. **四选一实现选择**：在复用、扩展、外部适配、自建中选一项并说明现有方案为何不满足；选择外部工具或适配器时，必须补写**版本兼容、故障可诊断性、退出成本**。
3. **多阶段状态**：仅当存在互斥阶段与非法转换风险时，列出判别字段、允许转换与应拒绝转换；否则写不适用。
4. **旧入口退役**：若替代旧实现，列出**已迁调用方、暂留调用方、撤旧责任人与删除判据**；无替换写不适用。

**4. 只读分析技能合规接入（切片 2）：**

1. `sources.json` 当前锁定的 `mattpocock @ 6f7f7831` 与 `pstack @ 0d2dc00d` 已包含目标技能，无需升 `ref`。按锁定版本完整复制 `improve-codebase-architecture`（含 `SKILL.md`、`HTML-REPORT.md`；不照搬与本仓冲突的 `agents/openai.yaml` 隐式策略，统一按本仓 `disable-model-invocation: true` 约束）与 `why/SKILL.md`（排除符号链接）到 `.agents/skills/architecture-and-engineering/`。先准备带本仓名称的 `SKILL.md`。
2. 在 `sources.json` 追加 `from/to` 映射，保持许可证不变；同步更新 `.mts` 技能同步脚本的主题计数（仅接两项时对应主题 `14 → 16`，同步基线后重核）。
3. 在 `thinking-and-planning/mattpocock-adapter.md` 映射 `docs/product/glossary.md` 与 `docs/decisions/README.md`，明确禁止自动派子代理、写临时 HTML 或打开浏览器，默认只读出报告；核对重新同步后实际 `SKILL.md` 入口仍可命中本地适配。
4. 运行 `pnpm skills:check --write-catalog` 刷新 `CATALOG.md`，更新 `SKILLS_INDEX.md`，将 `workloom-guide/flows/design-and-plan.md` 改为 `architect` / `codebase-design` 二选一，并明确 `poteto-mode` 保持显式调用、不升级、不入默认流。

**5. 静态门禁规则 ID 与切片 3A 生产链路归属：**

| 规则 ID | 目标载体 | 检查内容与边界 | 坏例 CLI 探针（不写测试文件） |
| --- | --- | --- | --- |
| `C22` | `check-repo-conventions.mts` | 禁止 `apps/`、`packages/`、`scripts/` 用 `../../` 绕过包入口跨包导入；允许包内合法相对导入。 | 临时文件引入跨包 `../../` → 报 `C22` 退出 1；改回包名导入绿。 |
| `C23` | `.oxlintrc.json` 或 `check-repo-conventions.mts` | 禁用 `@ts-ignore`；允许 `@ts-expect-error` 且必须附非空原因。 | 临时文件写 `@ts-ignore` → 报 `C23` 退出 1；带理由 `@ts-expect-error` 放行。 |
| `C24` | `check-repo-conventions.mts` | `oxlint-disable` 须限定规则并附理由，禁无理由宽泛屏蔽。 | 临时文件写裸 `// oxlint-disable` → 报 `C24` 退出 1；写明规则与理由放行。 |
| `C25` | `check-repo-conventions.mts`（切片 3A） | **独立**的服务端目录方向规则：禁止 `apps/server/src/providers/` 导入 `apps/server/src/runtime/`；不复用拒 `effect` 的 `guardImports`。 | 先对当前 5 条反向导入跑命令 → 报 `C25` 退出 1，同时放行 `apps/server` 合法 `effect` 导入；3A 迁完后全绿。 |

切片 3A 生产链路归属与保真表（每条拟新增边界须通过“删除测试”：删掉它若没有规则重新散回调用方，则不建）：

| 符号 / 环节 | 现状归属 | 切片 3A 归属与动作 | 不得破坏的行为与核对入口 |
| --- | --- | --- | --- |
| `resolveExecutionPolicy` | 定义在 `runtime/policy-resolver.ts`，却在 `providers/provider-registry.ts` 调用 | 收归 `runtime` 侧调用；`provider-registry` 只返回模型、适配器与能力事实（`supportedRuntimeModes`） | 只读槽位请求更高模式须拒绝且不进入派发；核对 `policy-resolver.test.ts` 与生产调用链。 |
| `resolveFirstExecutionContext` | `providers/provider-registry.ts` 混合选模型、校验选项与裁决策略 | 拆分为 `providers` 选模型/校验选项返回事实 + `runtime` 执行策略裁决；列出全部调用方，本切片内一次性迁完并移除旧混杂入口（责任人：切片 3A 执行者） | `Runtime:ModelUnavailable` 等错误码与 HTTP/UI 映射（`error-mapper.ts`）不变。 |
| `RuntimeError` / `RunExecutorError` / `verifyNonGitDirectory` | `providers` 从 `runtime` 反向导入 | 共享基础设施下沉至独立非 `runtime` 模块或经装配注入，移除 `providers → runtime` 剩余反向导入；**不合并两套错误分类**（留 3B 报告决策） | `error-mapper.ts` 映射表不变，现有错误码快照不变。 |
| `recordDelivery` / `recordFact`（取消与重启） | `runtime/run-executor.ts` + `persistence/runtime/execution-store.ts` | 切片 3A **不改动**取消与重启逻辑，作为邻接行为保护对象 | 取消 ACK 仅记 `acknowledged`、活跃 Run 对外仍为 `requested`，与原生终态及 `hostRestart` 清场可区分；核对 `run-executor.test.ts`（注明其未覆 `host.cancelRun`）、`runtime-store.test.ts`、`execution-store.test.ts`。 |

## 长期真值提炼目标

各切片验收后：生效结论留在 `docs/decisions/README.md`；现行模块职责与符号锚点留在 4 份 `DOCUMENTATION.md`；开发前检查留在普通 Issue 模板/审阅规范与 `docs/plans/_templates/{PLAN,design}.md`；技能映射、适配与二选一路由留在 `.agents/skills/`；防复发四列表留在 `docs/lessons/` 或 `.agents/notes/`；静态规则留在 `scripts/check-repo-conventions.mts` 与 `.oxlintrc.json`。
