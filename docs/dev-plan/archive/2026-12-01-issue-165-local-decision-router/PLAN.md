---
type: dev-plan
created_at: 2026-12-01
updated_at: 2026-12-01
task_type: Agent 工具链与技能路由增强
status: archived
issue: 165
milestone: Governance
track: foundation
code_status: merged
verify_status: pending
prs: [168]
---

# #165 研发期本地可插拔 0.8B 决策路由服务与 Skill 增强子计划

所属 [Issue #165](https://github.com/cacayue/workloom/issues/165)（Open，`track:foundation`，`close_policy: auto-on-merge`）。基线：`milestone/m1.3 @ 35e8edd1`。本计划将前期本地 `openjev-v5-0.8b` 30 题实测结论与 Magpie 托管模式收敛为可独立分切片实施的施工图，并内置新会话自足开发指引。

## 1. 目标、授权边界与明确不包含

- **目标**：在不侵入产品源码、不破坏离线 CI / Git Hooks 的前提下，落地一套**跨 worktree 单实例共享、按需懒拉起、空闲自动退场、多模型可插拔**的研发期本地决策路由底座，优先赋能 `workloom-guide` 选路门禁与 `pnpm guidance search` 中文语义选卡。
- **核心质量指标（基于前期 30 题实测基线）**：
  - 高置信段（`confidence >= 0.85 && margin >= 0.35`）准确率保持 **100%**，直接放行覆盖率从 `54.4%` 提升至 **≥ 75%**；
  - 红线门禁（写测试授权、UI 签字闸门、阶段收尾越权推进）误放率为 **0**；
  - `WORKLOOM_ROUTER=off`、未初始化或可用显存 `< 2200 MiB` 时 **1ms 软降级**（退出码 `0`），不影响任何现有开发与校验流程。
- **明确不包含**：
  - 不修改 `apps/`、`packages/` 任何产品源码，不新增产品运行时依赖（产品端 M2/M3 可选 Sidecar 另案评估）；
  - 不将本地模型接入 `pnpm run check`、`pnpm run check:fast` 或 `.githooks/`（CI 与钩子保持 100% 离线确定性）；
  - 不修改 60+ 上游第三方 Skill，不新增 `.agents/skills/` 顶层目录（保持 `pnpm skills:check` 计数与索引一致）；
  - 不提前空写无消费者的多模型 Driver（如 `openai-compat` / `hf-causal-logprobs` 仅预留接口与注册表结构，按需二期补齐）；
  - **默认不写测试（4A）**：未取得明确 4B 测试编写授权前，不新增、修改或删除任何 `*.test.ts` 测试文件。
- **分阶段授权闸门**：
  - 当前轮已授权建单 `#165` 并在独立工作树仅落盘本 `PLAN.md`（保持未提交状态供人工审定）；
  - Slice 1 / Slice 2 / Slice 3 实施、提交、推送与建 PR 须分别按授权推进。

---

## 2. 后续开发指引（新会话自足执行手册）

> **给后续实施 Agent 的开工顺序**：开新会话接手本计划时，不必回读历史讨论，直接按本节 5 条硬约束执行即可。

### 2.1 开工前必读与工作区接入
1. 回读 [Issue #165](https://github.com/cacayue/workloom/issues/165) 正文与最新评论，核对本轮授权（审定计划 / 实施指定 Slice / 提交 / 推 PR / 4B 写测）。
2. 读取以下仓库规则与受影响入口：
   - 根规则与 Agent 资产边界：[AGENTS.md](../../../../AGENTS.md) · [.agents/AGENTS.md](../../../../.agents/AGENTS.md) · [.agents/servers/README.md](../../../../.agents/servers/README.md) · [.agents/skills/AGENTS.md](../../../../.agents/skills/AGENTS.md)
   - 既有脚本与 Skill 入口：[flow-context.mjs](../../../../scripts/flow-context.mjs) · [workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs) · [sync-skills.mjs](../../../../scripts/sync-skills.mjs) · [workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md)
3. 复用既有工作树分支 `feat/issue-165-local-decision-router`（禁止在主仓 `milestone/*` 原地切分支）：
   ```bash
   pnpm delivery start --issue 165 --slug local-decision-router --type feat --json
   ```
   子 worktree 内严禁修改 `PROGRESS.md`、`docs/dev-plan/README.md`，严禁启动占用主仓端口的 `pnpm dev`。

### 2.2 架构分层与运行时隔离硬约束
- **源码 vs 运行时彻底分离**：
  - 自研服务源码落 `.agents/servers/decision-router/`（纯自研胶水，禁止复制第三方仓库源码）；
  - Node 编排与客户端落 `scripts/workloom-router.mjs`（Node 24 原生 `fetch`/`fs`/`child_process`，**零新增 npm 依赖**）；
  - 重型运行时统一落 **`~/.cache/workloom-decision-router/`**（`WORKLOOM_ROUTER_HOME` 可覆盖），内含 `venv/`、`hf-cache/`、`router.lock`、`router.state.json`、`backoff.json`、`cache-<identity12>.json`、`stderr.log`。**严禁把 `.venv` 或模型权重放在仓库内或 `.local/`（避免每个 worktree 重复占 5 GB 磁盘与并发双起爆显存）。**
- **业务规则留在 Node，Python 只做纯打分器**：
  - Layer 0 确定性规则（复用 `collectFlowContext()` 获取 `branch`/`track`/`issue`/`directPackages`/`files`、直通逃生阀、`wait-what` 词典、目录加权、`ui_signoff` 硬覆盖）全部在 Node 侧 0ms 完成；
  - Python 侧只暴露 `GET /health`、`POST /evaluate`（单次合并 batch forward）、`POST /switch`、`POST /shutdown`。

### 2.3 对标 Magpie 的托管细节（参考与必须改造点）
实施 Slice 1 前直接对照本地参考源码（如本地存在 `Reference/`）：
- **必须借鉴的 6 项机制**：
  1. **懒拉起 + `idleSeq` 空闲回收**：参考 `Reference/protocols-tools/magpie/internal/pii/helper_runner.go:49-164`（每次请求完成后递增 `idle_seq` 重置 600s 定时器，退场前须先非阻塞抢占推理互斥锁，防误杀进行中的 batch）；
  2. **单通道串行推理（Turn 令牌）**：参考 `Reference/protocols-tools/magpie/internal/pii/serve.go:92-96`（服务端用单 `asyncio.Lock` 串行 GPU forward，防并发打爆 8 GB 显存）；
  3. **指数退避熔断（HeldBack）**：参考 `Reference/protocols-tools/magpie/internal/pii/helper_runner.go:191-211` 与 `serve.go:123-134`（失败后按 `30s → 60s → 120s → ... → 10m` 写入 `backoff.json`，窗口内新请求 1ms 直接软降级）；
  4. **确定性健康握手 + 尾部错误过滤**：参考 `Reference/protocols-tools/magpie/internal/pii/serve.go:27-34,349-425`（轮询 `/health` 拿到 `{ ok: true, active_identity, vram_mb }` 才算就绪；过滤框架常规启动噪音，提取真实报错行）；
  5. **模型指纹绑定磁盘 LRU 缓存 + 原子落盘**：参考 `Reference/protocols-tools/magpie/internal/pii/cache.go:17-129`（文件名绑定 `identity`；miss 后 2s 防抖合并写盘，走 `tmp → fsync → rename` 原子替换防半截文件）；
  6. **配置指纹热切换**：参考 `Reference/protocols-tools/magpie/internal/pii/pluginmodels.go:94-120`（`identity = sha256(id + driver + repo/base_url + revision + dtype + input_format)[:12]`，版本或代码哈希漂移时自动 `/shutdown` 停旧起新）。
- **必须改造的 3 处差异（禁止照搬）**：
  1. **通信介质**：Magpie 主进程常驻用 stdin/stdout 管道；Workloom CLI 短命且跨 worktree 并发，必须改用 `127.0.0.1:18741`（`WORKLOOM_ROUTER_PORT` 可配）本地 HTTP + `detached: true`；
  2. **跨进程并发锁**：Magpie 用进程内 `sync.Mutex`；Workloom 必须用 `fs.openSync(lockPath, 'wx')` 原子文件锁 + Double-Check `/health` + 陈旧 PID 回收（超时 20s 且 PID 失效才清锁）；
  3. **不做 CPU 慢速回退**：启动前检查剩余显存 `< 2200 MiB` 或无 CUDA 时直接软降级，不切 CPU 慢跑。

### 2.4 多模型防写死契约（不可硬编码模型名）
- 所有调用方只面向 **槽位（`slots.route` / `slots.rerank` / `slots.judge`）** 与 **能力原语（`score`）**，禁止在 `workloom-router.mjs`、`workloom-guidance.mjs` 或 `routing-graph.json` 中硬编码 `openjev-v5-0.8b`。
- 模型元信息集中声明在 `.agents/servers/decision-router/models.json`（允许本机 `~/.cache/workloom-decision-router/models.local.json` 追加覆盖）：
  - 字段：`driver`、`managed`（`true` 走托管守护 / `false` 直连外部 HTTP）、`capabilities`、`repo`/`base_url`、`revision`、`dtype`、`min_vram_mb`、`input_format`、`thresholds`（**校准阈值必须随模型绑定，禁止全局写死**）。
- Python 侧将推理实现拆入 `.agents/servers/decision-router/drivers/hf_seq_cls.py`（实现统一 `load()` / `score_batch()` / `unload()` 接口）；单卡 8 GB 下守护进程采用 **单活 GPU 槽（Single-Active GPU）**，切换模型时先 `unload()` + `torch.cuda.empty_cache()` 再加载目标模型。
- 预留 CLI 选项：`--model <id>`（临时指定模型做 A/B 对比）、`pnpm router models`（列出已注册模型与激活状态）、`pnpm router setup --model <id>`。

### 2.5 前期 30 题实测暴露的 4 项必修缺陷（Slice 2 重点闭环）
1. **`G3-05`（`visual-answer` 归属错位）**：从 `flow2` 移至 `orthogonal_addons` 正交挂件，不再与 `flow1`/`flow2` 抢主航道；
2. **`G3-09`（`review-goal-progress` 双归属冲突）**：归属唯一化，消除 `flow4_verify` 与 `side_ops` 重叠；
3. **`G2-06` & `G3-06`（确定性事实被低置信投票覆盖）**：Layer 0 改动 `package.json`/`tsconfig*.json`/`pnpm-workspace.yaml`/`knip.jsonc` 自动提权 `workloom-toolchain`；Layer 1 命中 `ui_signoff=true` 时硬路由锁定 `workloom-ui-design`；
4. **`G2-04/05` & `G4-05/06`（阈值与中英混用 Rubric 偏差）**：全量 Rubric 改用简体中文高区分度陈述句；`test_auth` 阈值设为 `0.78` 并叠加中文显式写测试词元防误放护栏；`next_action` 在 `confidence < 0.85` 时强制保守落入 `gate_stop`。

---

## 3. 有序子切片实施步骤（Slice 1 → Slice 2 → Slice 3）

### Slice 1：本地 0.8B 托管服务与跨进程 CLI 底座
- **改动对象**：
  - 新增 `.agents/servers/decision-router/README.md`（写明 owner、配置、依赖、启停、健康检查、显存回收与恢复方式）
  - 新增 `.agents/servers/decision-router/pyproject.toml`、`uv.lock`、`models.json`、`server.py`、`drivers/base.py`、`drivers/hf_seq_cls.py`
  - 新增 `scripts/workloom-router.mjs`（暴露 CLI 与可复用的 `evaluateGroups()`、`resolveSlotModel()` API）
  - 修改 [package.json](../../../../package.json)（新增 `"router": "node scripts/workloom-router.mjs"`）
- **核心动作**：
  1. 实现 `pnpm router setup [--model <id>]`：检查 `uv`/CUDA/代理 → 在 `~/.cache/workloom-decision-router/venv` 安装锁版本依赖（含 `socksio`）→ 拉取权重并校验 `provenance.json` SHA-256 → 1 次冒烟推理后退出；
  2. 实现 `start [--idle-timeout 600|0]` / `stop` / `status` / `models` 与客户端自动懒拉起（50ms `/health` 探活 → `router.lock` 文件锁单起 → 显存检查 `>= min_vram_mb` → 15s 等待就绪 → `backoff.json` 退避熔断）；
  3. 实现 `server.py` 单次合并 batch `POST /evaluate`、单 `asyncio.Lock` 串行推理、`identity` 绑定磁盘 LRU 缓存（2s 防抖 + 原子 `replace`）与 `idle_seq` 空闲退场。
- **验证命令与预期结果**：
  - 离线/降级验证：`WORKLOOM_ROUTER=off pnpm router status` 退出码 `0` 且无报错；`pnpm run check` 全绿（不触发模型下载/启动）；
  - 本机实机闭环：`pnpm router setup` → `pnpm router start` → `pnpm router status`（显存约 `1.66 GB`、`ok: true`）→ 并发发起 2 次请求验证单实例无双起 → `pnpm router stop`（2s 内退出且 `nvidia-smi` 显存完全归还基线）；
  - 空闲回收验证：`pnpm router start --idle-timeout 5` 后等待 7s，确认进程自动退场、缓存落盘且显存释放。
- **回退 / 止损条件**：
  - 若 `pnpm run check`（含 `oxlint` / `check:knip` / `check:conventions`）失败、或 `stop` / 空闲退场后存在残留进程或显存未释放、或仓库出现 `.venv`/缓存未忽略文件，立即停步修复，禁止合入。

### Slice 2：`workloom-guide` 声明式路由图与门禁接入
- **改动对象**：
  - 新增 `.agents/skills/workloom-guide/routing-graph.json`（全中文 Rubric、修复 §2.5 的 4 项结构缺陷）
  - 修改 `scripts/workloom-router.mjs`（补齐 `route` / `next` / `bench` 子命令、Layer 0 确定性规则与分层置信度门禁）
  - 增量修改 [.agents/skills/workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md)（仅在第 4 节与第 6 节新增可选快筛与收尾复核说明，**不改 frontmatter**，不破坏既有人工选路与红线）
- **核心动作**：
  1. 实现 `pnpm router route "<用户请求摘要>" [--model <id>]`：先跑 Layer 0（`collectFlowContext()` + 直通/`wait-what`/文件加权）→ 合并单次 batch 判别 4 门禁 + 航道 + 主 Skill → 叠加 `ui_signoff` 硬锁定与阈值门禁 → 输出 ~20 行紧凑 JSON（含精确 `SKILL.md` 相对路径与 `top2`）；
  2. 实现 `pnpm router next --stage <stage> "<本轮结论与授权状态>"`：输出 `advance` / `gate_stop` / `session_switch`，低置信保守落入 `gate_stop`；
  3. 固化 30 题中文回归样本（仅作研发期手动基准，不进 `pnpm test`），运行 `pnpm router bench` 验证修复全部 11 项旧偏差中的结构与阈值项。
- **验证命令与预期结果**：
  - `pnpm skills:check` 通过（`0 broken links; 0 stale catalog; 0 legacy terms`，`workloom-guide` 仍为唯一根路由）；
  - `pnpm router bench` 实测高置信段保持 **100%**、覆盖率 **≥ 75%**、红线误放 **0 次**；
  - `WORKLOOM_ROUTER=off pnpm router route "给设置页加弹窗"` 退出码 `0` 返回 `mode: "fallback_unavailable"` 且 Layer 0 信息完整。
- **回退 / 止损条件**：
  - 若红线误放 > 0 或 `pnpm skills:check` 报断链/目录漂移，必须先修复路由图与阈值再推进。

### Slice 3：`pnpm guidance search` 中文语义选卡升级（与可选 `evals` 快检）
- **改动对象**：
  - 修改 [scripts/workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs)（保留 `validate` / `retrieve` / `scan` 100% 兼容，升级 `search` 为三段式召回精排，并新增 `--offline` 开关）
  - （可选）在 `scripts/workloom-router.mjs` 增加 `eval-skills [--skill <name>]` 对 4 份 `workloom/*/evals/evals.json` 做批量 NLI 快检
- **核心动作**：
  1. **Stage 1（0ms 离线始终运行）**：将现有空格分词升级为「英文词元 + 中文 2-gram / 子串匹配 + `collectFlowContext().directPackages` 域加权」，从 16 张卡缩圈至 Top 6~8 候选（彻底消除中文 0 命中）；
  2. **Stage 2（~60–90ms 本地精排）**：调用 `workloom-router.mjs` 的 `evaluateGroups()`，把候选卡 `title + triggers + 首段摘要` 打包为 1 个 batch 发往 `slots.rerank` 模型重排，返回 Top 3（附 `rerank: "0.8b"`、`confidence` 与 `retrieve_cmd`）；
  3. **Stage 3（透明降级）**：`--offline` 或服务不可用时直接返回 Stage 1 结果（`rerank: "lexical"`），退出码 `0`。
  - 注：7 个 `workloom-*` Skill 正文均已使用 `pnpm guidance search "场景"`，**无需改动这 7 个 Skill 正文即可全部受益**。
- **验证命令与预期结果**：
  - `pnpm guidance validate` 输出 `16 cards validated`；
  - 中文场景抽测（如 `"弹窗不能传 className 怎么修"`、`"Effect 资源清理"`、`"knip 报未使用导出"`）在在线模式 Top-1 准确命中对应卡，在 `--offline` 模式稳定返回相关候选不报错；
  - 全量合入门禁：`pnpm run check && pnpm test` 全绿。
- **回退 / 止损条件**：
  - 若影响 `pnpm guidance validate` / `retrieve` / `scan` 任一既有行为，或在线超时阻塞超过设定阈值，立即回退检查超时与降级路径。

---

## 4. 验收与 Test Selection（遵守默认 4A 边界）

| 切片 | 内环检查（4A 默认） | 合入全量门禁 | 实机 / 人工验收证据 |
| --- | --- | --- | --- |
| 本计划落盘 | `pnpm run check:fast` | `pnpm run check` | 相对链接零断链，Frontmatter 合规 |
| Slice 1（托管服务与 CLI） | `pnpm run check:fast` + `WORKLOOM_ROUTER=off pnpm router status` | `pnpm run check && pnpm test` | `setup/start/status/stop` 全闭环、并发锁不双起、空闲 100% 释放 VRAM |
| Slice 2（`workloom-guide` 接入） | `pnpm skills:check` + `pnpm router bench` | `pnpm run check && pnpm test` | 高置信 100%、覆盖率 ≥ 75%、红线 0 误放、离线优雅降级 |
| Slice 3（`guidance search` 升级） | `pnpm guidance validate` + 中英/离线抽测 | `pnpm run check && pnpm test` | 中文场景 Top-1 命中、离线模式零报错、既有 7 个 Skill 零侵入 |

- **Test Selection（4A 约束）**：本计划所有切片均属研发工具脚本与 Skill 资产，**默认不新增、修改或删除 `*.test.ts` 测试文件**；以 `pnpm run check && pnpm test`、实机 CLI/VRAM 观测及 30 题手动基准作为验收依据。若后续需要对 `workloom-router.mjs` Layer 0 纯函数补 Vitest 回归，须单独取得 **4B 测试编写授权**。

---

## 5. 坐标、参考索引与恢复口径

- **所属 Issue**：[Issue #165](https://github.com/cacayue/workloom/issues/165)
- **工作树坐标**：`/home/cacayue/.t3/worktrees/MyAgent/feat-issue-165-local-de-c12cb17e619a28f5` · 分支 `feat/issue-165-local-decision-router` · 基线 `milestone/m1.3 @ 35e8edd1`
- **参考源码坐标**（本地 `Reference/`，仅作阅读对照不复制源码）：
  - `Reference/protocols-tools/magpie/internal/pii/helper_runner.go`（懒拉起、`idleSeq` 空闲回收、指数退避）
  - `Reference/protocols-tools/magpie/internal/pii/serve.go`（单通道 `turn`、健康握手、stderr 尾部错误提取）
  - `Reference/protocols-tools/magpie/internal/pii/cache.go`（模型指纹绑定磁盘 LRU 与原子写盘）
  - `Reference/protocols-tools/magpie/internal/pii/pluginmodels.go`（`generation(id)` 身份指纹与热切换）
- **相关规范与现有脚本**：
  - [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [工程与写作规范](../../../handbook/standards/engineering-and-writing.md)
  - [.agents/servers/README.md](../../../../.agents/servers/README.md) · [flow-context.mjs](../../../../scripts/flow-context.mjs) · [workloom-guidance.mjs](../../../../scripts/workloom-guidance.mjs) · [sync-skills.mjs](../../../../scripts/sync-skills.mjs)
- **恢复口径**：任意新会话恢复时，依次核对 ① [Issue #165](https://github.com/cacayue/workloom/issues/165) 最新评论与授权 → ② 当前 `code_status` 与已完成的 Slice → ③ 目标工作树 `pnpm flow` 与 `git status` → 从首个未完成 Slice 继续推进。
