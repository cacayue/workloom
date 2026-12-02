# 五项维护取舍与零测试验收边界

## 背景与约束

需要裁决五件事：现行模块说明放哪、如何查有效 ADR、如何接入外部技能、切片 3 如何划界、以及新增门禁怎样证明没假绿。所有选择须保持轻量、复用现有命令、不建第二套工具链，并严格遵守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 与用户已拍板的**零测试改动**边界。

## 备选方案对比矩阵

| 问题 | 方案 | 收益 | 成本与风险 |
| --- | --- | --- | --- |
| 模块说明 | 集中扩写全仓现行架构文档 | 便于单文件通读 | 容易与目标蓝图混写，维护面过大易过期。 |
| 模块说明 | 四个核心目录就近写 `DOCUMENTATION.md`（带防过期元字段） | 从代码目录直达状态所有者与权威符号 | 须在目录符号变更时同步，并靠 `docs/` 断链门禁防失效。 |
| 有效 ADR | 每次从历史逐篇追查 | 能看到完整演变过程 | 存在分支修订，极易误按最大编号读错生效条款。 |
| 有效 ADR | 在决策索引顶部维护 6 领域生效速查表 | 一次定位生效条款与对应 ADR | 修订 ADR 时须同一 PR 同步顶表；顶表不得另造规则。 |
| 外部技能 | 运行上游安装脚本或全量导入 | 上手步骤少 | 绕过 `sources.json` 与顶层白名单，且上游指令含派子代理与打开浏览器。 |
| 外部技能 | 按锁定 `ref` 经 `sources.json` 接入 `improve` 与 `why` | 版本可追溯、无须升 `ref`、遵守只读适配 | 首次需建目标目录，并验证重新同步后实际入口仍指向本地适配。 |
| 切片 3 划界 | 一片内同时搬 6 条 import、改双错误分类与授权 | 看似一步到位 | 同时触动错误码、授权模型与前端映射，升级为 ADR 级大改，难归因难回退。 |
| 切片 3 划界 | **拆为 3A（服务端方向锁 + 执行策略归位，不动错误码）+ 3B（跨域只读体检报告）** | 3A 一天可逆、可过删除测试；3B 把双错误、`codex` 硬编码与授权现状摊开交人拍板 | 存量双错误与局部授权不会在 3A 立刻消除，须由 3B 报告后另立单处理。 |
| 门禁防假绿 | 在 `scripts/__tests__/` 补 4B 失败反例回归测试 | 每次跑测试自动防门禁退化 | 需额外授予写测试权限，扩大本次治理切片的改动面。 |
| 门禁防假绿 | **保持零测试改动，用临时坏例 CLI 探针验证并如实标注缺持久回归** | 严守“不要测试”授权边界，交付面干净可控 | 探针只证明交付当下门禁有效，不能替代后续自动回归；验收须明示该缺口。 |

## 实测证据

- 本地工作区已同步至 `milestone/m1.3 @ 45f740e6`（位于 `origin/milestone/m1.3 @ 5c8951b3` 之上，已含 `#171` 的 `.mts` 迁移与 `#176` 的 `C20/C21` 门禁）。
- 仓内现有 68 个 `SKILL.md`；`sources.json` 锁定的 `mattpocock @ 6f7f7831` 与 `pstack @ 0d2dc00d` 均已包含目标技能，无需升 `ref`。
- `check-repo-conventions.mts` 当前只对 `desktop` 和 `contracts` 启用 `guardImports`（含禁 `effect` 规则），不检查 `apps/server` 与 `docs/` 相对链接；`.oxlintrc.json` 无 `@ts-ignore` 规则。
- 实测 `apps/server/src/providers/provider-registry.ts` 混抛 `RunExecutorError` 与 `RuntimeError` 且硬编码 `driverKind === "codex"`；`apps/server/src/main.ts` 授权仅判 `scope !== "local"`；说明“搬 import”与“改错误/授权契约”不能混在同一次验收里。
- 详细源码锚点与工具实测陷阱见 [analysis.md](analysis.md)。

## 选型结论与未决项

已拍板采纳：
1. **入口层**：4 份带防过期元字段的就近 `DOCUMENTATION.md` + `docs/decisions/README.md` 顶部速查表 + `docs/` 相对链接校验；开发前 4 项检查同时覆盖**普通 Issue** 与计划模板。
2. **技能层**：仅按锁定 `ref` 接入 `improve-codebase-architecture` 与 `why`；将设计流改为 `architect` / `codebase-design` 二选一；`poteto-mode` 保持显式调用、不升级、不入默认流；以仓内 `correct` 四列表替代外部验证器与私有知识目录。
3. **切片 3 拆分**：拆为 **3A（独立服务端方向门禁 `C25` + 执行策略归位，不动错误码）** 与 **3B（扩至 `runtime + providers + main.ts + transport/http` + `persistence/runtime` 的只读体检报告）**，并前置 **切片 0.5（同步 `.mts` 基线）**。
4. **验证边界**：全程**零测试改动**，所有新门禁以临时坏例 CLI 探针验真（坏例红 → 合法近邻绿 → 修复绿），并明确记录“缺持久回归反例”。

明确不做：不装 `create-verification-skill`、`maintain-verification-skill` 或 `brainmaxxing`；不新建统一扫描器；不并行开多条治理线；不对非互斥的多布尔字段一刀切改判别联合。

改变选择的条件：若 4 个目录外反复出现归属争议，再按需补目录说明；若未来某条门禁因缺自动回归而发生静默失效，届时单独申请 4B 写测授权。未决项：`pstack::reflect` 仅在反复出现技能维护需求并获人工确认后再接入。
