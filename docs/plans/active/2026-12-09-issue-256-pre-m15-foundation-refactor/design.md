# 目标：Pre-M1.5 六项根源重构的架构与工程设计

## 目标与不变量

1. **行为不变量**：
   - 现有 Codex 单驱动对话、Steer/Queue、Tiptap 输入、附件两阶段上传、流式阅读、项目/Worktree 切换与重启恢复功能语义保持不变；
   - `packages/contracts` 对外保持单一公开包入口，既有 HTTP 响应 wire 语义在未明确变更前保持兼容；
   - 桌面端永久不引入 Vitest / Playwright 断言套件（守住 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)）。
2. **治理与证据不变量（吸收 GOS `I1–I4` 与 Lauren Tan 原则）**：
   - `PASS/FAIL` 绑定具体范围与当前候选 SHA 证据，缺证据判 `BLOCKED`，不以退出码 0 或模型口头声明代签；
   - 任何约束优先下沉到架构依赖、类型边界、脚本门禁或可复用取证，不靠往 `AGENTS.md` 追加口头红线。

## 架构与模块边界

### 重构 #1：`apps/server` 单向分层拓扑与执行器单入口
- **目标依赖方向**：
  - `transport/http/*` → 应用操作端口（仅做 HTTP 解码、错误码映射与流透传，不直连 `persistence` 或 `providers`）；
  - `runtime/*` → `shared/ports/*`（仅依赖窄端口与领域类型，不直接导入 SQLite 表结构或 store 实现）；
  - `persistence/*` → `shared/ports/*`（实现端口与原子事务，禁止反向值导入 `runtime/*`）；
  - `bootstrap`（组合根）→ 唯一同时可见端口与具体实现的装配点。
- **原子性保护**：凡原逻辑要求“写事件与更新状态同一事务提交”的场景（如 `thread-event-bus` 与 store 协作），端口必须表达单一原子操作，不得为分层拆成两次独立调用。
- **执行器单入口**：以生产入口 `dispatchClaimed`、`cancelRun`、`respondToRuntimeRequest` 为唯一契约；获 4B 写测授权迁移旧测试后，删除 `dispatch`、`interrupt`、`respondToRequest`。
- **硬门禁落点**：`guardImports` 覆盖 `apps/server/src` 全目录，禁止 `runtime ↔ persistence` 具体互引与 `transport → persistence`。

### 重构 #2：Desktop 对话状态机与四元所有权
将当前集中在 `Threads.tsx` 与 `conversation-stream.tsx` 的混杂状态拆分为 4 个单一所有者：

| 状态域 | 唯一所有者 | 约束与消除的回归 |
| --- | --- | --- |
| 已持久化消息与 run 终态 | Host + 客户端查询缓存快照 | 页面不得再维护第二份可独立覆写的历史副本 |
| 当前线程 SSE、待发/编辑队列、重连对账 | 线程级状态控制模块（绑定 `threadId`/`runId`） | 切线程迟到事件按身份丢弃；断线重连与乐观回显不重复 |
| 历史与流事件合并逻辑 | 无副作用纯函数（从 `conversation-stream.tsx` 抽离） | 按稳定事件 ID/`seq` 归约重叠与补洞，不靠文本猜重 |
| 跟随末尾与当前阅读锚点 | 会话视口组件 | 新 token 到达不得无条件拉走向上阅读的视口 |
| 路由、布局与动作转发 | `Threads.tsx` | `Conversation` 仅接收组织好的视图模型与有限回调 |

### 重构 #3：协议按域模块化、HTTP 边界解码与错误/主体边界
- **按域拆分**：`packages/contracts/src/` 按 `thread/`、`project/`、`provider/`、`shared/` 分域维护，`src/index.ts` 仅做稳定重导出；`apps/desktop/src/i18n/` 同理按域拆分并在聚合点校验双语键一致。
- **Query 边界解码**：修订 `C12`（保护 wire 语义漂移，允许 HTTP transport 单一边界解码），对缺省/`true`/`false`/非法值显式解码；`includeInputs=false` 通过显式响应投影表达省略字段，移除动态 `delete`。
- **错误与主体边界**：Host 统一输出 `{ code, params }` 稳定错误码与 HTTP 状态映射（消除 `RuntimeError` 硬编码中文及 `RunExecutorError` 映射不一致），Desktop 负责按当前语言翻译；`projects.*` 按拍板结果落实本机单用户边界声明或共享入口主体校验。

### 重构 #4：SQLite 非空旧库迁移回放护栏
- 维护一份最小脱敏历史版本 SQLite 样本（含项目、线程、事件及历史允许的 `NULL`）；
- 迁移验证流程：复制到临时目录 → 通过**生产启动与迁移入口**升级 → 校验 schema 版本、外键完整性（`PRAGMA foreign_key_check`）、关键业务记录可读回 → 二次启动确认幂等不重跑；
- 表重建涉及外键关闭时，必须在事务外验证连接实际状态并在结束时恢复；历史 `NULL` 转换由领域显式定义，失败保留现场副本阻断发布，禁止自动删库。

### 重构 #5：交付与门禁工具链单一真源
- **差量真源**：`scripts/flow-context.mts` 统一基于目标分支 `merge-base` 叠加本地暂存/未暂存/未跟踪受管文件计算完整差量；源码与归档混改禁止走 `closeoutOnly` 快径；检查脚本打印基线、命中范围与跳过原因。
- **计划索引与归档**：`scripts/archive-plan.mts` 取消对 `## 当前计划` 手工登记行的依赖，改为由 `docs/plans/active/` 与 `docs/plans/archive/` 目录及 `PLAN.md` 元数据推导并重写 README 受管区块；归档前硬校验 `verify_status` 非 `pending`（历史已归档 `pending` 原样保留）。
- **Squash 清理**：`scripts/delivery.mts` 新增 Squash Merge 候选识别（核对 PR 目标分支、最终 head SHA 与本地 ref 一致、无新增提交、无脏改动），远端不可查标 `unknown`；`.t3/worktrees/` 仅只读提示，不越权删除。
- **门禁拆分**：将 `scripts/check-repo-conventions.mts`（470 行）按保护对象拆为 3 个子模块（`packages-and-arch`、`desktop-ui`、`docs-and-plans`），保留原有 `pnpm check:conventions` 统一入口；`C18` 降为提示，`C17` 改语义化变体扩展。

### 重构 #6：4A 第四层实页取证入口与 Skill 发现面收敛
- **可复用实页取证**：在 `scripts/ui-inspect.mts` 中新增真实 Host 长对话取证模式，执行固定路径（隔离项目 → 打开长历史线程 → 向上翻阅 → 接收新流 → 返回末尾 → 切线程返回），按 GOS `I2`/`I3` 区分 State（锚点/终态读回）与 Event（动作前挂载 console/请求/滚动跳动采集 → 动作中 drain → 结束落盘证据包，含候选 commit 与 Host 版本），供人工签字。
- **Skill 发现面收敛**：冻结新增通用 `C*` 规则；将 5 个自带越权指令的上游技能（`to-spec`、`to-tickets`、`diagnosing-bugs`、`correct`、`research`）与缺本地依赖的 `interrogate` 移出默认可执行发现面（原文留 `Reference/`），核验宿主自动发现配置同步生效；`poteto-mode` 维持显式锁版。

## 开发前检查

1. **归属与过载适配**：
   - `scripts/check-repo-conventions.mts`（470 行）与 `apps/desktop/src/features/thread/Threads.tsx`（393 行）均为已过载/临近过载文件；本次重构明确以“按保护对象拆门禁、按状态所有者拆前端”为主要动作，禁止继续往过载文件塞新职责。
2. **实现四选一**：
   - 全部采用**复用 + 扩展现有设施**（`ui-inspect.mts`、`delivery.mts`、`flow-context.mts`、Effect 组合根、oRPC/Zod）；拒绝自建通用规则引擎、拒绝引入 Python Runner / Jev 外部适配，保持零跨语言退出成本。
3. **多阶段互斥状态**：
   - 计划生命周期互斥状态：`draft → active → archived`，其中进入 `archived` 必须同时满足 `code_status === 'merged'` 且 `verify_status !== 'pending'`（非法跃迁直接拒绝）；
   - `delivery sync` 分支判定互斥状态：`merged-ancestor | squashed-match | diverged | host-owned-worktree | unknown`，仅前两类且无脏改动/占用可进入清理候选。
4. **旧入口退役**：
   - `RunExecutorShape` 旧入口（`dispatch`、`interrupt`、`respondToRequest`）：获 4B 写测授权迁移 `run-executor.test.ts` 后同切片删除；未获授权前暂留并标注迁移未完成，由 Host 负责人跟踪退役。
   - `apps/server/src/runtime/runtime-errors.ts` 1 行转发文件：在 Step 3 切完 `shared/runtime-errors.ts` 消费者后同切片删除。
   - 5 个冲突上游 Skill 与 `interrogate`：在 Step 1 同步从默认可执行注册撤出，原文保留在参考目录。

## 接口契约与状态机

- **HTTP Query 解码契约**：transport 层统一解析布尔/分页参数，非法值返回 `400` 稳定错误码；`includeInputs=false` 返回不包含 `inputs` 键的显式投影类型。
- **统一错误契约**：`{ error: { code: string, params?: Record<string, string | number>, requestId?: string } }`，诊断堆栈仅留服务端日志。
- **4A 实页证据包契约**：输出至 `.local/ui-inspect/<run-id>/summary.json`，必含 `candidateSha`、`hostVersion`、`route`、`stateReadback`、`eventWindowHealth`、`artifacts[]`（截图/连续采样或录屏），缺任一必需项判 `BLOCKED`。

## 长期真值提炼目标

本方案各阶段验收通过后，同步提炼更新以下正式文档：
- `docs/decisions/`：必要时微调 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)（澄清 4A 第四层可复用取证工具归属，不改禁断言原则）与新增/修订协议解码与错误码决策；
- `docs/handbook/workflows/issue-driven-development.md`：更新目录自动推导计划索引、归档 `verify_status` 硬校验与 Squash 清理说明；
- `docs/architecture/`：更新 `apps/server` 严格单向分层拓扑与 `shared/ports` 边界说明。
