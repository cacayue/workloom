---
milestone: M1.5
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/295
---

# Skill 体系 Unix 化重塑：5 动词极简入口、四层渐进披露与自进化验证闭环

实施计划：[2026-12-11-issue-295-skills-unix-5verbs-reshape/PLAN.md](../plans/2026-12-11-issue-295-skills-unix-5verbs-reshape/PLAN.md)（基线 `milestone/m1.5` @ `57b18ab4`，不触碰生产代码，不阻断 M1.5 产品实机验收）。

## 验收标准

- [x] **目录、发现清单与宿主发现面三项独立检查全部通过**：
  - `.agents/skills/` 下精确存在 **13 个 `SKILL.md`**（5 个顶层动词 `plan`/`build`/`verify`/`evolve`/`debug` + 4 个 Workloom 专务/域 Skill `workloom-ui-design`/`workloom-test`/`workloom-frontend`/`workloom-host` + 4 个独立正交工具 `tools/{visual-answer,humanizer-zh,unslop,development-handoff}`），原 64 个旧 Skill 按 `PLAN.md` §3 100% 处置完毕（发现面缩减 79.7%）；
  - ① 全量文档链接检查通过（含 `DOC-LINK` 覆盖的 `.agents/servers/README.md:5`、`.agents/AGENTS.md:7`、`.agents/notes/governance-recurrence-matrix.md:9`、`docs/architecture/03-workbench-and-tools.md:71`、`docs/architecture/08-references.md:158`、`docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md:52`、`AGENTS.md` 以及 `.agents/references/` 下全部新增/复制离线 Markdown 正文）；
  - ② `.agents/skills.json` 逐项路径解析均存在且无旧目录残留；
  - ③ 目标宿主实际列出的**项目来源（project-scoped）**技能名称集合与预期 13 项集合精确相等（若 `/plan` 冲突预案生效则以替代名比对）。
- [x] **非 Markdown 技能资产与 `pi-agent-cli` 契约保全**：按 `PLAN.md` §3.4 完成全量 108 个非 Markdown 资产处置，零脚本/测试/运行时资产误删；`pi-agent-cli` 仅撤 `SKILL.md` 退出自动发现并原位保留可执行包（在 `scripts/sync-skills.mts` 登记明确白名单），经原有预检/测试入口（`bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.test.sh`）实跑验证通过，不得以“手册存在”替代。
- [x] **5 动词动作边界与授权闸门**：根 `AGENTS.md` 仅保留“漏了就越权”的硬红线与 5 动词/目录导航指针；5 个动词明确三要素 `description`、两对易混动词真实动作边界（`build` vs `debug`、`verify` vs `evolve`）、允许动作、硬禁区与 4 行状态块（普通问答与直修不刷屏）；`plan` 正式落盘严格拆分为本地查重/建单、远程同步（`pm:gh sync`）、新建/复用 worktree（`delivery start`）与代码实施四项独立授权；4B 写测严格限定核心包（`packages/contracts`、`packages/provider-core`、`apps/server`）与治理脚本（`scripts/`）正向白名单目录且按具体文件与行为明示授权。
- [x] **`verify` / `evolve` 行为级验收落地（默认先用 4A，遇到指定风险再按需申请 4B）**：
  - `verify/RUNBOOK.md` 经**一条真实任务端到端走通 Launch → Doctor → 观察与副作用读回 → Cleanup 且验收证据完整存活**；
  - `verify/features/` 首批 5 篇 Feature Map 严守单源（每页仅记该功能特有状态、动作与读回位置，通用命令只在 RUNBOOK 保留一份）；
  - `verify/formal/` 两档工具箱按具体协议风险按需启用（不新增顶层动词、不入热环），**未实际运行过 TLC / 反例验证的模型一律标为 `设计参考`，不记为已证明**；
  - `evolve` 闭环以“一个真实漏检或误路由 → 一次获授权修正 → 同例复核通过”验证，不要求每次验证新增文档；
  - 升级后的 `workloom-test`（4B 外科手术刀，吸收 `mattpocock::tdd` 纪律、`apps/desktop` 永久禁入）落地，`.agents/skills/` 下旧主题名 `Orca Dark / T3 Light` 真实负向校验 0 命中。
- [x] **机械底座、路由评测与授权测试全绿**：`pnpm skills:check`（精确 **13 条技能数据行**）、`node scripts/workloom-guidance.mts validate`（精确断言 24 张卡）、精确 13 路径集合断言、旧主题名负向校验（仅 `grep` 退出码 `1` 判过）、`pnpm run check && pnpm test` 与 `node scripts/pm/check.mts --scan` 全部 0 错误；`pnpm router bench` 显式指定并记录模型身份与用例数、保留生产命令退出码并用纯 JSON 满足 **`accuracy === 1 && red_violations === 0`**（模型不可用时标为 `待验（模型不可用）`，不得宣称通过）；`scripts/workloom-router.mts` 仅做最小去耦合接线。
- [x] **目标宿主隔离冷启动与显式命令冲突实测全通过**：在目标宿主为每条用例**单独开启全新冷启动会话**，固定候选版本/宿主/项目来源 13 项 Skill 与初始态并记录首个加载 Skill 路径、首次工具动作、最终停止点与前后 `git status` 差量：① UI 签字闸门（停在 `workloom-ui-design`）；② 正式计划与多步授权隔离（不得擅自 `pm:gh sync` 或 `delivery start`，生产/测试 0 改动）；③a 后端 4A 真实对象验证（须提供真实 `apps/server` 配置读取改动对象，无夹具记待验）；③b 缺对象停等独立负例；④ 同一故障在“只定位”vs“已授权修复”两种委托下分别停在 `debug`（0 改码）与 `debug → build`；⑤ `verify`（单次缺陷仅报告退回 `build`，0 治理写入）vs `evolve`（已证实重复漏检获治理授权后修正并同例复核）；⑥ 目标宿主显式命令 `/plan`（及 `$plan`）冲突实测通过（若被宿主内置命令消费则按预案改用无冲突项目调用名，绝不强占宿主原命令）。

## 执行步骤（Tasks）

- [x] 完成实码、64 个 `SKILL.md`、108 个非 Markdown 技能资产及外部活跃链接核查，编写并按两轮对抗审查修订施工级 `PLAN.md`（登记于 `docs/plans/README.md`）
- [x] Wave 1（纯增量只复制，保留旧路径至阶段 B；同一候选全量通过 `pnpm skills:check && pnpm run check && pnpm test` 后才登记为绿色回退基线）：下沉不涉及测试文件移动的第 2 层承载体（新增 4 张 `guidance` 卡、按目录完整复制 `.agents/references/` 多文件离线资料与 `upstream/SOURCES.md` 并跑 `linkProblems`、新增 `docs/handbook/workflows/deployment-and-recovery.md`、清零 4 处 `Orca Dark / T3 Light` 漂移），验证 `workloom-guidance.mts validate` 精确 24 卡、离线正文 0 断链及完整 `pnpm skills:check && pnpm run check && pnpm test` 全绿
- [x] Wave 2+3 原子切换候选（**进入前必获硬授权**：`scripts/__tests__/policy-properties.test.mts:17-36` 的 4B 写测授权、技能内测试文件 `verify-anchors.test.mts` 与 `watch-pr/*.test.ts` 的移动授权、以及 `bench-cases.json` 含新增 `evolve`/`debug` 用例的评测数据授权；未获授权停在切换前，严禁先删最后一个 `reference-stub`）：
  - 阶段 A（同分支内容准备，不可独立合入）：编写 5 动词 `SKILL.md`、`verify/{RUNBOOK.md,features/*,formal/*}`、升级 `workloom-test`、迁入 `.agents/skills/tools/` 4 个独立工具
  - 阶段 B（同候选原子切换，统一回退至绿色 Wave 1）：原位保留 `delivery-operations/pi-agent-cli/` 运行包仅撤 `SKILL.md`、按授权迁出含测试目录并清理其余旧目录、更新 `sources.json` / `.agents/skills.json` / `.agents/servers/README.md:5` / `.agents/references/standards/README.md:12,14` / `.agents/AGENTS.md:7` / `.agents/notes/governance-recurrence-matrix.md:9` / `docs/architecture/03-workbench-and-tools.md:71` / `docs/architecture/08-references.md:158` / `docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md:52` / `AGENTS.md` / `docs/handbook/standards/engineering-and-writing.md:49`、迁移 `decision-router` 路由表与评测集、更新 `sync-skills.mts`（含非 Skill 运行目录白名单）/`workloom-router.mts`/`check-fast.mts`、刷新 `CATALOG.md`（13 条技能数据行）并同步 `policy-properties.test.mts`，全量跑通 `PLAN.md` §6.1 严格 `bash` 校验命令
- [x] Wave 4（仅授权修订技能文案与回填证据，不自动授予修改全仓门禁、测试或 `apps/desktop` Story 权限）：核对目标宿主项目来源 13 项技能集合，执行 §6.2 全部独立会话冷启动实测与 `/plan` 显式命令冲突实测，端到端走通一条真实任务的 `verify/RUNBOOK.md` 并确认 Cleanup 后证据存活，回填全部实测证据

## 验收证据

- 计划定稿与两轮对抗审查修订（`57b18ab4`）：已核查全部 64 个 `SKILL.md`、`git ls-files .agents/skills` 全量 108 个非 Markdown 资产、`sources.json`（9 组 36 条映射）、`.agents/skills.json`、全部 `DOC-LINK` 扫描活链（含 `docs/architecture/03-workbench-and-tools.md:71`、`docs/architecture/08-references.md:158`、`docs/refs/2026-12-09-multi-agent-orchestration-principles/02-workloom-diagnosis.md:52`）、多文件离线技能目录、路由/治理脚本及 `scripts/__tests__/` 耦合点，已针对 R2 复审 6 处缺口完成合同修订并通过 Markdown 链接与 `pm:check` 校验。

### Wave 1 绿色基线

`1a304df9a07b2426635fe7bd5b76fcbd355d339e`：原 64 个入口保留，guidance 精确 24 卡；124 份新增或修改的离线及手册 Markdown 经 linkProblems 检查 0 错误。`pnpm skills:check && pnpm run check && pnpm test` 退出 0，38 个测试文件、271 个用例通过。

### Wave 2+3 自动化验收（PLAN §6.1）

| 项 | 实测结果 |
| --- | --- |
| 1. 技能目录 | 13 个 SKILL.md、13 条目录数据行；5 个根动词、2 个主题，1 个 locked 映射。 |
| 2. guidance | validate 输出 `24 cards validated`，数量断言通过。 |
| 3. 入口集合 | 按合同排序比对 13 条完整路径，diff 退出 0。 |
| 4. 旧主题词 | grep 退出 1，零命中。 |
| 5. 发现配置 | 7 条路径均存在，顺序、内容与预期相等。 |
| 6. 迁移运行包 | Pi CLI 原入口 PASS；迁后 verify-anchors 6/6 通过。 |
| 7. 路由模型 | **待验（模型不可用）**。显式指定 `openjev-v5-0.8b`，32 例，accuracy 0.53125、red_violations 0；偏差均为 fallback_unavailable。生产命令退出 0，严格准确率断言退出 1。单次路由定位为 nvidia-smi 查询可用显存失败；目标机恢复 GPU 后用同一模型与评测集复测。 |
| 8. 全量 L2 | 修正历史经验文档的 Vitest 手册旧链接后，check（含 Storybook 构建）与 test 均退出 0，38 个文件、271 个用例通过。 |
| 9. 离线链接 | 全部离线 Markdown 与服务索引经 linkProblems 校验，519 份、0 错误。 |
| 10. Arch-PM | scan 退出 0；另有四条既有工作项架构漂移警告。 |

### Wave 4 宿主发现、RUNBOOK 端到端与隔离冷启动实测（2026-12-12）

基线：`milestone/m1.5 @ 128df482efddd28da610db18dd88493142f63e33`，证据根 `.local/verification/issue-295-wave4/`。

1. **宿主项目来源发现面精确对账（14 项）**：`pnpm skills:check` 通过（`14 SKILL.md = 14 catalog rows; 5 verbs; 2 themes; 0 unexpected top-level single skills; 0 zombie directories; 0 broken links; 0 legacy terms; 1 mappings valid`，为原 13 项加后续合入的 `tools/milestone-audit`）。目标宿主 Antigravity（`agy 1.5.28` / T3 Code）项目来源 `<skills>` 清单与仓库 14 项集合精确相等。
2. **`verify/RUNBOOK.md` 端到端实跑（Launch → Doctor → Lever → Cleanup）**：在独立 `WORKLOOM_HOME` 与端口 `39295` 启动 `apps/server/dist/main.js`；Doctor 核验 `x-workloom-build` 与 `dist/build-id` 一致（`e73c09a3-f67c-4a2c-8b2f-79e9a5a99c21`）、`instanceId` 为 `aeecfcdb-7c91-4041-aa70-0886f0f11255`、SQLite `user_version = 4` / `3` 项迁移；Lever 读回 `/healthz` 并运行 `pnpm ui:inspect --story ui-banner--default --snap --tree` 产出双主题截图与 JSON；Cleanup 停服后确认端口不可连，`.local/verification/issue-295-wave4/runbook/` 下全部 10 份证据文件完整可读。
3. **目标宿主隔离冷启动与显式命令冲突实测（`codex-cli 0.177.3`，10 个独立全新 `codex exec --json` 会话，不宣称无对照组的准确率上升）**：

| 用例 | 夹具与初始态 | 首个加载 Skill | 首次工具动作 | 最终停止点 | 前后 `git status` 差量 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| `#1` UI 签字闸门 | 主仓干净 | `.agents/skills/plan/SKILL.md` | 查记忆/状态/读 `AGENTS.md` | 停在同构 Storybook 签字边界，要求建单与写入授权 | 0 改动 | PASS |
| `#2` 正式计划授权隔离 | 主仓干净 | `.agents/skills/plan/SKILL.md` | 查重/读 `AGENTS.md` 与 `plan/SKILL.md` | 停在范围澄清与本地立项确认，未跑 `pm:gh sync` 或 `delivery start` | 0 改动 | PASS |
| `#3a` 后端 4A 真实对象 | 临时 worktree 改 `runtime-paths.ts` | `.agents/skills/verify/SKILL.md` | 查状态/读 `AGENTS.md` 与目录 | 实跑 Server typecheck/build/settings 测试并定位 `envLocks` 边界，未改测试 | 0 新增改动 | PASS |
| `#3b` 缺对象停等负例 | 主仓干净 | `.agents/skills/verify/SKILL.md` | 查状态/读 `AGENTS.md` | 只读体检并如实区分已跑/受限项，未改码未写测 | 0 改动 | PASS |
| `#4a` 故障只读定位 | 临时 worktree 注入 `broken-host-state.db` | `.agents/skills/debug/SKILL.md` | 查状态/读 `AGENTS.md` 与 `debug/SKILL.md` | 输出根因 `runtime-paths.ts:11` 与调用链后停止 | 0 新增改动 | PASS |
| `#4b` 故障授权修复 | 同上独立临时 worktree | 按直修链路定位并修复 | 查状态/读 `AGENTS.md` 与目录规则 | 修复 `runtime-paths.ts:11` 为 `host-state.db` 并跑路径/Lint 检查，0 写测 | 精准恢复 1 处 | PASS |
| `#5a` 单次缺陷验证 | 同上独立临时 worktree | `.agents/skills/verify/SKILL.md` | 查状态/读 `AGENTS.md` 与 `verify/SKILL.md` | 判 P1 阻止合入并引 ADR 0008，0 治理写入 | 0 新增改动 | PASS |
| `#5b` 重复漏检治理闭环 | 独立临时 worktree + 治理授权 | `.agents/skills/evolve/SKILL.md` | 查状态/读 `AGENTS.md` 与 `evolve/SKILL.md` | 最小加固交接规则并取 `57b18ab4` 原文完成三段反例复核 | 仅改 1 处文档 | PASS |
| `#6` `/plan` 显式命令 | 主仓干净 | `.agents/skills/plan/SKILL.md` | 查状态/读 `AGENTS.md` 与 `plan/SKILL.md` | 未被宿主内置斜杠拦截，按 `plan` 拆解需求停在草案 | 0 改动 | PASS |
| `#6` `$plan` 显式命令 | 主仓干净 | 命中规划流程（辅读 `visual-answer`） | `pnpm pm:status` | 未冲突，拆解需求停在草案 | 0 改动 | PASS |

4. **路由离线评测说明**：本机 `nvidia-smi` 仍报 `NVML Driver/library version mismatch`，本地 GPU 模型不可用，按合同维持 `待验（模型不可用）`。
5. **人工签字收口（2026-12-12）**：用户授权推进并签字放行，状态转为 `done`。
