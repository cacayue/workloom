---
type: dev-plan
issue: 266
milestone: Governance
track: foundation
status: archived
code_status: merged
verify_status: pending-e2e
prs: [268, 275]
created_at: 2026-12-09
updated_at: 2026-12-10
---

# Issue #266 M1.5 全仓业务源码、文档对齐、脚本门禁与测试架构审查收敛（D1–D6）

## 目标边界与授权

- **绑定 Issue**：[#266](https://github.com/cacayue/workloom/issues/266)（`track:foundation`、`type:refactor`、`Governance`）。
- **分支与工作树**：`refactor/issue-266-m15-full-audit-remediation`（`.worktrees/m15-full-audit-remediation`，基线 `milestone/m1.5` @ `d9c6c3ca`）。
- **纳入范围**：按 Slice 1 → Slice 5 依次收敛 6 分片只读审查（D1 文档对齐、D2 `apps/server`、D3 `apps/desktop`、D4 `packages/*`、D5 `scripts/`、D6 测试架构）识别的全部 P1 与纳入 P2 实质风险，并机械固化 6 项隐性约定。
- **不包含项**：
  - 不与 [#265](https://github.com/cacayue/workloom/issues/265)（WP1–WP3 治理手册/技能发现面/ADR 索引/Router 否定点名/`sync-skills` 占位保护/`delivery` `checksStatus: none`）重叠；
  - `apps/desktop` 严守 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)，不新增任何自动化断言测试套件，固定走 4A；
  - 核心包与脚本测试文件默认锁定，Slice 5 测试加固项须在获得显式 4B 写测授权后方可实施。
- **当前授权**：已授权建单、独立 worktree、提交计划文档，并由 `codex/gpt-6.2-astra` 依次实施 Slice 1–5 的代码与文档修复；**明确禁止写测试**（不新增、修改或删除任何测试文件；Slice 5 本轮仅执行文档对齐，4B 测试加固保持锁定）。推送与提 PR 待实施完成后另行授权。

## 设计与分析索引

- [analysis.md](analysis.md)：D1–D6 跨分片去重后的实质风险台账、源码锚点、经排除项与 4 大高风险测试盲区。
- [design.md](design.md)：5 个执行切片的模块改动、状态机/契约设计、隐性约定机械固化、开发前四项检查与验收矩阵。

## 开发前检查

完整回答见 [design.md](design.md#开发前检查)，核心要点：
1. **归属与过载约束**：契约与名义类型归 `packages/contracts` 与 `packages/provider-core`；运行状态机与事务句柄归 `apps/server/src/{runtime,persistence,settings,transport,providers}`；状态对账与 4A 同构归 `apps/desktop/src/`；门禁与解析收敛归 `scripts/`。触及 >400 行文件时只抽纯函数或局部修复，不继续塞入新职责。
2. **实现四选一**：全部基于现有 TypeScript、Zod、oRPC、Effect、Node SQLite/Drizzle、React 与 `.mts` 体系扩展和收敛，不引入新外部依赖。
3. **互斥阶段转换**：明确 `runtime_request` 审批会话归属、`thread_inputs` 未知插话暂停语义、`threads.queue_state` 与 `runs.status` 活跃子集 SSOT、`plan:archive` 的 `active + merged → archived` 唯一合法跃迁。
4. **旧入口退役**：同切片清理 `provider-core` 无生产消费端口与 `packages/contracts` 孤立类型 `ProjectScript`、下线未兑现模型选项/`plan` 静默吞没、合并 3 套 PLAN 解析与 3 套 AST import 提取。

## 实施步骤

1. **Slice 1 · Shared 契约收口与隐性约定机械固化（D4 + D1）**
   - 审批响应线协议绑定会话/Attempt 身份；`launchRecovery` 补 `Project:Archived`；拆分设置磁盘 Schema 与桌面回读投影、移除线协议 `.trim()`；用 `sourceKind` 区分联合与活跃 Run 状态子集 SSOT 固化不变量；统一 SSE 路径/事件枚举并明确合并跳号语义；收敛未兑现模型选项/`plan` 与 `provider-core` 无消费导出。
   - *验证与回退*：`pnpm run check && pnpm test`；纯契约与类型改动独立可逆。
2. **Slice 2 · Host 并发状态机、设置防砖与安全边界修复（D2）**
   - 全局消费循环解除单 RPC 无截止阻塞并补齐 SQLite 瞬时错误/defect 恢复边界；插话送达未知改为暂停核对；设置写盘前跑注册驱动解码器、局部损坏保护备份、`enabled: false` 即刻生效；旧进程清场失败阻断自动续跑；回环 HTTP 统一 Host 校验；修 GET 分支写副作用、隔离首发解锁失败补唤醒、定向清理不扩为整仓 prune、子进程环境最小化；`appendThreadEvent` 收紧为事务限定写入句柄。
   - *验证与回退*：`pnpm run check && pnpm test`；各子域状态机可按模块回退。
3. **Slice 3 · Desktop 状态对账、草稿隔离与 4A 同构加固（D3）**
   - 同分支新建草稿按 `worktreeId` 隔离；续发未知状态冻结原载荷；终帧先于回执时与最新快照对账解除卡「排队中」；`sendBlocked` 不阻断运行中停止；线程改绑后失效 Inspector 文件预览缓存；修正分支/项目生命周期 Story 与全工作台 Story 默认 fixture 覆盖问题；稳定 `onOpenDiff` 保全历史回合 `memo`。
   - *验证与回退*：4A 全流程（`pnpm tokens:check`、`pnpm run check:fast`、Storybook 同构核对、`pnpm ui:inspect` 与实页读回）。
4. **Slice 4 · `scripts/` 剩余门禁与取证可靠性修复（D5）**
   - `plan:archive` 校验 `active + merged` 与主工作树；`sync-progress` 统一多切片完成口径；`check:fast`/`flow-context` 补齐 SQL 迁移、`docs/plans/*.mts`、`apps/server/scripts/*`、共享包下游测试与删除目标；`metrics:mutate` 锁定临时 `--root`；`delivery sync --cleanup` 以远端基线为准且先删 ref 后清目录；`ui-inspect-live` 绑定运行版本与目标 thread/run；合并 3 套 PLAN 解析与 AST import 边判定，收敛 `test-policy`/`knip`/`markdown-links`/`storyboard`/`ui-inspect`/`dev` P2 项。
   - *验证与回退*：`pnpm run check && pnpm test`；脚本门禁独立于业务运行时。
5. **Slice 5 · 架构与产品文档对齐及已授权测试加固（D1 + D6）**
   - 同步 `docs/architecture/`（Outbox→`thread_inputs`、`thread_events` 保留策略、中断恢复、Worktree 管理、本机来源检查、堆叠图、Effect 边界、Provider/Skill 现状、C25 清单）与 `docs/product/glossary.md`。
   - **仅在获得显式 4B 写测授权后**：修复 WAL 归档假绿、补锁竞争/回滚原子性与 4 大高风险盲区（生产迁移升级、HTTP→oRPC→SQLite→SSE 接线、进程清场+重启联合恢复、附件/设置失败保全）。
   - *验证与回退*：`pnpm run check:conventions`（含 `DOC-LINK`）与全量 `pnpm test`。

## 验收与坐标

- **基线坐标**：`milestone/m1.5` @ `d9c6c3ca`；分支 `refactor/issue-266-m15-full-audit-remediation`；工作区 `.worktrees/m15-full-audit-remediation`。
- **索引说明**：依 [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md#选择-worktree)，子工作区不修改 `docs/plans/README.md` 与 `PROGRESS.md`，合入后由主仓 `pnpm run plan:archive 266` 统一重建索引。
- **未决事项**：Slice 1–5 正在由 `codex/gpt-6.2-astra` 依次实施（严禁写测）；若合法契约或行为修复导致既有测试断言失效，保持测试文件原样并上报人工决策。
