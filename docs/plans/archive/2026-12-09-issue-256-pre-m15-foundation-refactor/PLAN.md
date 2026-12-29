---
type: dev-plan
issue: 256
milestone: Governance
track: foundation
status: archived
code_status: merged
verify_status: pending-e2e
prs: [259]
created_at: 2026-12-09
updated_at: 2026-12-10
---

# Pre-M1.5 根基重构：交付与门禁真源、4A 实页取证闭环、Server 分层与 Desktop 状态收口

## 目标边界与授权

- **关联 Issue**：[#256](https://github.com/cacayue/workloom/issues/256)（`type:refactor`、`track:foundation`、`Governance`）。
- **核心目标**：在 M1.5（Pi 多驱动）与 M1.6（编排器）铺开前，从根源治理 6 类会导致后续积重难返的结构问题，以硬架构边界、可执行工具门禁与可复用实页取证替代“口头红线 + 补丁式修补”。
- **当前授权**：已授权建单、建独立 worktree 与落地本方案工作包；具体代码实施、4B 写测与提交/推送须在人工拍板 [options.md](options.md#待人工拍板的决策清单) 后分别按授权推进。
- **不包含项**：不更换核心技术栈；不推翻 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 重建前端断言套件；不引入重型全局状态库/DI 容器或跨语言测试控制面；不批量把历史 `pending` 归档伪造改绿；不自动删 `.t3/worktrees/`。

## 设计与分析索引

- [analysis.md](analysis.md)：近 200 条 T3 线程、361 笔 Git 提交与 M1.1–M1.4 历史演进的根因证据与源码锚点。
- [options.md](options.md)：节奏、前端验证（ADR 0012 / `opencode-rune` / GOS）、门禁与规则取舍对比，及 7 项待拍板决策门。
- [design.md](design.md)：6 项根源重构的模块边界、单向依赖拓扑、证据契约、状态所有权与开发前四项检查。

## 开发前检查

四项检查（归属与过载适配、实现四选一、多阶段互斥状态、旧入口退役条件）已完整落在 [design.md](design.md#开发前检查)，核心要点：
- **归属**：不往 470 行的 `check-repo-conventions.mts` 或 393 行的 `Threads.tsx` 继续塞职责，按保护对象与状态所有者拆分；
- **实现选择**：全部基于现有 TS + Effect + oRPC + `ui:inspect` 体系扩展与收敛，不引入外部重型测试运行器；
- **旧入口退役**：`RunExecutorShape` 旧测试入口（`dispatch`/`interrupt`/`respondToRequest`）在获 4B 写测授权迁移旧测后同切片删除；5 个冲突上游 Skill 与 `interrogate` 撤出默认发现面。

## 实施步骤（按依赖拓扑，零返工）

1. **Step 1 · 先修尺子与防线（重构 #5 + #6）**
   - 统一 `scripts/flow-context.mts` / `scripts/check-fast.mts` 差量真源；改造 `scripts/archive-plan.mts` 由目录与 `PLAN.md` 推导 README 受管索引并硬校验 `verify_status`；增强 `scripts/delivery.mts` 识别 Squash Merge 候选（识别与删除解耦）；按保护对象拆分 `scripts/check-repo-conventions.mts`，调整 `C18`（降为提示）与 `C17`（语义化变体）。
   - 升级 `scripts/ui-inspect.mts` 落地真实 Host 长对话 Event + State 取证路径（吸收 GOS `I1–I4` 证据契约）；收敛默认 Skill 发现面，冻结新增通用 `C*` 规则。
   - *验证与回退*：跑通 4 个门禁反例与 1 条真实长对话取证；各脚本改动独立可逆，不触碰业务运行时。
2. **Step 2 · 再定下层契约与数据护栏（重构 #3 + #4）**
   - `packages/contracts` 内部按域拆文件稳定重导出；`apps/desktop/src/i18n/resources.ts` 按域拆分并校验漏译；修订 `C12` 并在 HTTP transport 一次完成 Query 解码与显式响应投影；Host 错误收敛为稳定错误码 + 安全参数，Desktop 负责翻译；明确 `projects.*` 主体边界。
   - 建立最小脱敏非空旧库样本与生产启动迁移回放门禁（含外键检查与二次启动幂等），失败保留副本阻断发布。
   - *验证与回退*：既有 HTTP wire 形状与双语错误重译通过；旧库副本迁移回放通过；不触碰用户原库。
3. **Step 3 · 前后并行清核心耦合（重构 #1 + #2）**
   - **后端**：在 `apps/server/src/shared/ports/` 抽出窄端口，切断 `runtime ↔ persistence` 与 `transport → persistence`，`guardImports` 覆盖 `apps/server` 全目录；按授权迁移测试后删除 `RunExecutorShape` 旧入口。
   - **前端**：抽离 `conversation-stream.tsx` 历史/流事件合并纯函数；将 `Threads.tsx` 收拢为 4 个单一状态所有者（Host 快照 / 线程 SSE 与队列控制 / 视口滚动锚点 / 布局与转发）。
   - *验证与回退*：后端非法跨层导入必红、生产调度与取消路径通过；前端通过 4A 全程含真实长对话取证与人工签字。

## 验收与坐标

- **基线与分支**：`milestone/m1.5` @ `45d7c896`，分支 `refactor/issue-256-pre-m15-foundation-refactor`，工作区 `.worktrees/pre-m15-foundation-refactor`。
- **L2 与专项验收（截至 `9ebf8037`，全部通过）**：
  - `pnpm run check`（含 `check:conventions`、`oxlint` 0 errors、`check:knip`、`typecheck`、`build`、`storybook:build`、`guidance validate`、`skills:check`）通过；
  - `pnpm test`：24 个测试文件、195 项测试全部通过（已完成 4B 旧测试迁移并彻底清零 `RunExecutorShape` 旧入口与两个转发文件）；
  - `pnpm run db:verify-migration`：SQLite v2 → v4 3 个迁移通过，0 FK 违例，二次启动幂等；
  - 隔离真实 Host + Desktop 实页验收（1440×900）：中文首屏、32 条长历史滚动（`2400 → 1700 px`）、线程切换无串台、英文切换均通过，0 Console/Page Error、0 HTTP ≥ 400。
- **未决事项**：因隔离环境 Codex 未认证，`ui-inspect.mts live-thread` 如实输出 `BLOCKED`；实时推流期间向上翻阅不跳动与最终运行终态对账待已认证本机环境补验后即可转 `verified`。
