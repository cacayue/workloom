# 为什么先补入口，再补服务端方向锁与坏例验证

## 分析范围与基线

本次聚焦长期架构维护：让开发者在改代码前找得到现有实现与有效决策，让门禁在代码绕过入口时确实报错，让审阅者能按领域核查真实耦合与旧入口退役情况。核查基线为 `milestone/m1.3 @ 45f740e6`（已同步 `.mts` 迁移）。下文结合源码实查、双模型交叉审查及前序讨论（OpenChamber、OpenCode-Rune 与作者观点）整理结论，并明确区分观察、推断与未知。

## 核心结论

| 性质 | 核查结果 |
| --- | --- |
| 观察 | [架构总览](../../../architecture/README.md)描述目标架构，四个核心目录均无 `DOCUMENTATION.md`。读者无法从代码目录直接确认状态所有者与写入入口。 |
| 观察 | [决策索引](../../../decisions/README.md)已有 16 篇 ADR，修订关系存在分支（如 `0013` 修订 `0009/0010/0011`，`0014` 修订 `0008/0009`），不能按编号最大推定当前有效条款。 |
| 观察 | [check-repo-conventions.mts](../../../../scripts/check-repo-conventions.mts) 的 `guardImports` 只覆盖 `apps/desktop` 与 `packages/contracts`，完全不扫 `apps/server`，且同一检查器 `C7` 禁 `effect`（服务端合法使用 Effect）；脚本也不遍历 `docs/` 相对链接。 |
| 观察 | [check-fast.mts](../../../../scripts/check-fast.mts) 在纯计划/文档改动（`closeoutOnly`）时跑完 `conventions` 即退出（0.6s）；[workloom-guidance.mts](../../../../scripts/workloom-guidance.mts) 只把 6 组固定正则映射到指引卡；`.oxlintrc.json` 当前无 `@ts-ignore` 禁用规则。 |
| 观察 | 普通垂直切片按 [任务工作包说明](../../README.md) 只走 GitHub Issue，不建 `PLAN.md`。只在计划模板加检查，会漏掉大部分日常小需求。 |
| 观察 | `apps/server` 存在三条独立权限链、两套错误分类与 `runtime ↔ providers` 6 条跨目录导入；授权装配在 `main.ts` 与 `transport/http/routers.ts`，不在 `runtime/` 目录内。 |
| 观察 | 实测 `pnpm metrics:dry` 不带目录参数会返回空，带 `apps` 才报重复；`pnpm metrics:crap` 缺覆盖率时 CRAP 全为 `N/A`。`.local/ub-tools` 位于 `.gitignore`，跨机不可直接复现。 |
| 观察 | `git worktree list` 显示主仓外另有 `#170`、`#176`、`#172`、`#160` 四个附加工作区；`#176` 记录了切片分支用 merge 同步触发进度钩子冲突。 |
| 推断 | 重复造轮子与局部打补丁反复出现，一方面是查现行入口比就地新写成本高，另一方面是“找入口、禁绕过、证门禁没假绿”三件事混在一起，缺针对服务端边界的硬检查与坏例验证。 |
| 未知 | 本机 `.local/ub-tools/.venv` 的 `dryer` / `crapper` 在同步 `.mts` 后对目标目录的完整输出、`pstack::reflect` 实际使用频率、各附加 worktree 责任人与清理条件尚待后续切片核实。 |

## 源码调用链与证据锚点

- **双向依赖与策略归属**：[runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts) 从 `ProviderRegistry` 取得 `resolveAdapter`、`resolveFirstExecutionContext`、`readHistory`（1 条 `runtime → providers`）。反向上，[provider-registry.ts](../../../../apps/server/src/providers/provider-registry.ts) 导入 `resolveExecutionPolicy`、`RunExecutorError`、`RuntimeError`（3 条），[provider-host.ts](../../../../apps/server/src/providers/provider-host.ts) 导入 `RuntimeError`、`verifyNonGitDirectory`（2 条）。
- **三条独立权限链与硬编码**：[main.ts](../../../../apps/server/src/main.ts) 注入 `authorizeThreadAccess` 仅判 `scope !== "local"`，[routers.ts](../../../../apps/server/src/transport/http/routers.ts) 的 projects 路由未走该校验；[provider-registry.ts](../../../../apps/server/src/providers/provider-registry.ts) 调用 `resolveExecutionPolicy`（[policy-resolver.ts](../../../../apps/server/src/runtime/policy-resolver.ts)）时传了 `slotReadonly` 但未传 `hostCeiling`，且在同一文件硬编码 `driverKind === "codex"`；单次审批另在 [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) 校验活跃请求与 `allowedDecisions`。
- **双错误分类与取消语义**：[provider-registry.ts](../../../../apps/server/src/providers/provider-registry.ts) 同时抛出 `RunExecutorError` 与 `RuntimeError`（[runtime-errors.ts](../../../../apps/server/src/runtime/runtime-errors.ts)），而 [error-mapper.ts](../../../../apps/server/src/transport/http/error-mapper.ts) 仅映射 `RuntimeError`。取消链路上，[run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) 与 [execution-store.ts](../../../../apps/server/src/persistence/runtime/execution-store.ts) 将 Provider 投递 ACK（`acknowledged`）、活跃态对外状态（`requested`）、原生终态与 Host 重启清场（`hostRestart`）严格区分。
- **既有测试覆盖局限**：[run-executor.test.ts](../../../../apps/server/src/runtime/__tests__/run-executor.test.ts) 调用 `executor.interrupt` 而非生产 `host.cancelRun`；[policy-resolver.test.ts](../../../../apps/server/src/runtime/__tests__/policy-resolver.test.ts)、[runtime-store.test.ts](../../../../apps/server/src/persistence/runtime/__tests__/runtime-store.test.ts) 与 [execution-store.test.ts](../../../../apps/server/src/persistence/runtime/__tests__/execution-store.test.ts) 仅覆盖对应局部边界。
- **技能与门禁基线**：[来源清单](../../../../.agents/skills/sources.json) 锁定 `mattpocock @ 6f7f7831` 与 `pstack @ 0d2dc00d`。[同步脚本](../../../../scripts/sync-skills.mts) 按主题核对精确数量，先读目标 `SKILL.md` 的 `name` 再复制内容，且当前仅对 `wayfinder` 有专门适配逻辑。[设计流剧本](../../../../.agents/skills/workloom-guide/flows/design-and-plan.md) 当前允许 `architect` 叠加 `codebase-design`，与二选一约束冲突。

## 现有工具与技能

| 入口 | 用途或接入状态 |
| --- | --- |
| `pnpm flow` / `pnpm guidance` | 判定轨道；按关键词查指引或按路径跑既有检查（`guidance scan` 仅覆盖 6 组正则）。 |
| `pnpm metrics:dry` / `pnpm metrics:crap` | 查重复片段与函数复杂度；`dry` 须带目录并对照全量 `apps`，`crap` 缺覆盖率时仅看 `CC` 排序。 |
| `pnpm check:knip` / `pnpm skills:check` | 查全仓未用导出与依赖；核对技能目录、来源映射与技能内链接（不查 `docs/`）。 |
| `pnpm run check:conventions` / `pnpm progress:sync` | 执行仓库静态约束；同步进度视图。命令定义见 [package.json](../../../../package.json) 与 [.oxlintrc.json](../../../../.oxlintrc.json)。 |
| 已接入技能 | [技能索引](../../../../.agents/skills/SKILLS_INDEX.md) 已有 `grill-with-docs`、`codebase-design`、`architect`、`how`、`blast-radius`、`code-review`。[correct](../../../../.agents/skills/quality-and-rigor/correct/SKILL.md)（自带“历史坏例须让新检查失败”纪律）与 `poteto-mode` 均限用户显式调用；`poteto-mode` 保留现状、不升级、不入默认流。 |
| 本地有来源，待接入 | `Reference/agent-skills/matt-skills/skills/engineering/improve-codebase-architecture` 与 `pstack/skills/why`、`reflect`。已核对 `sources.json` 当前锁定 `ref`（`6f7f7831` / `0d2dc00d`）均包含前两项，无需升级 `ref`。注意锁定版 `improve` 含 `agents/openai.yaml`（`allow_implicit_invocation: false`，与本仓 `disable-model-invocation: true` 不同）且上游默认派子代理并打开浏览器，须由本地适配收口；`why` 锁定版无 `openai.yaml`。 |
| 不接入 | `create-verification-skill` 会在 `.agents/skills/` 顶层生成 `verify-<app>`，违反目录白名单；`maintain-verification-skill` 与现有 4A/4B 重叠且不授予写测权限。 |
| 暂缓 | 不引入 `brainmaxxing` / `meditate` 的私有目录与旧仓概念；以仓内 `correct` 四列表、`docs/lessons/`、`.agents/notes/` 与带过期触发条件的模块说明替代。 |

## 外部参考观点与本仓取舍

下列内容为前序讨论的工程归纳，不是作者原文引用。

| 来源 | 本仓如何使用 |
| --- | --- |
| Matt Pocock | 用小接口封装真实复杂性。做“删除测试”：删掉拟建封装后若没有复杂性散回调用方，说明只是转发壳，不建。判断是否共用看改一条规则要改几处。 |
| Uncle Bob、Mario Zechner | 高层规则不依赖底层细节。Workloom 管 Run/Attempt 与执行策略；Provider 适配层保留原生会话、协议与能力事实，不另建对话存储。 |
| Sandi Metz、Martin Fowler | 变化原因不同的相似代码先分开。渐进替换先立边界、再迁调用方、明确已迁/暂留/撤旧责任人与删除条件，防两套变三套。 |
| Lauren Tan、Birgitta Böckeler | 把重复评审意见沉淀为类型、Lint 或静态检查并清理坏例。严格分开三件事：Skill 找入口、门禁禁绕过、坏例验证门禁没假绿。 |
| Mitchell Hashimoto、Ryan Lopopolo | 同类故障复发时优先修工具与检查，靠仓内事实、可执行边界与日常小清理防止问题扩散。 |
| OpenChamber | 核心目录旁放 `DOCUMENTATION.md`，顶部维护已定立场表，把纠正沉淀为检查，交独立审阅者复核 diff。 |
| OpenCode-Rune | 存在非法状态组合的多阶段逻辑用显式状态机；改旧代码时顺手收口同范围缺陷；成对表做一致性校验。 |

## 根因与约束

仅补文档只能降低查找成本，不能阻止代码再次绕过入口；仅搬 6 条 import 而不厘清策略归属与方向门禁，容易做出无意义的转发壳。必须把“入口与日常 Issue 覆盖”、“服务端独立方向门禁 + 坏例验证”和“跨域只读体检（区分可逆小治理与 ADR 级契约重构）”分开交付、独立验收。
