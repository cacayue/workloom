# AGENTS（执行入口）

## 1. 职责与适用链

以证据和可复现命令交付；默认简体中文，英文附必要解释。
先读 `CONSTITUTION.md`，再按根→目标目录读取适用指令。子域只补局部差异。
Codex 同目录优先非空 AGENTS.override.md，再取 AGENTS.md；override 须保留适用的同目录规则，父级规则继续生效。
累计链预算 24 KiB，含分隔符与托管块。指令变更运行 `pnpm -C src/web verify:agents-strict-entry`；宿主实际加载另验。

## 2. 安全与授权

- 沿 `CONSTITUTION.md` R6 复用授权。目标、验收、影响范围实质变化或新增未授权高影响动作交人工确认；保留用户限制、安全、数据和可访问性要求。
- 核对当前差量与归属，保全共享 WIP、数据和恢复状态；只清理本次获准移除的内容。
- 凭据仅经环境变量或安全存储取得；禁止写入仓库、提交密钥/证书/token/env secrets。
- 冻结事实源只读：`docs/01-blueprints/**/*.freeze.md`、`docs2/decisions/**/*.freeze.md`。修订建议留原任务，按批准范围处理。
- 门禁失败保留命令、错误与证据，修复原因；禁止跳过验证、伪造结果、不可逆 reset、强推主干或删除关键目录。
- 外部网络/工具默认不访问；确需访问先写明来源链接与用途，避免带出敏感信息。MCP/内部 API 使用最小权限与鉴权（若支持），保留审计证据。

## 3. 开始任务

1. 查事实源和参考，明确目标、成功标准、假设与范围；复用 Issue/计划。复杂任务列步骤与验证方式，歧义只暂停依赖动作。
2. Feature/Bug/Task 在创建分支/worktree、仓库写入、实施委派、提交、推送或 PR/MR 前，走 `.agents/skills/github-issue-first-delivery/SKILL.md`。复用/建立管理 Issue，设置 Type、关系、Project 状态并回读合同；所有分支和工作树适用。
3. 纯说明、翻译、有界只读调查直接执行；转交付先恢复 Issue。repo-local worktree 默认 `.worktrees/`，显式指定优先。
4. 编辑前读完整受影响段、调用方、测试和配置。命令查实际 scripts/config/package.json；检索先限目录、类型或符号，证据不足再扩大并读原文。第三方行为查官方来源。

## 4. 按任务路由

命令默认在仓库根执行；行内项目路径相对仓库根，显式 ./ 或 ../ 与 Markdown 链接相对所在文件。
按 `docs2/doc-map.yml` 读取 `source_of_truth: true` 的适用正文；总导航 `README.md`，手册 `docs2/handbook/README.md`。

| 触发任务 | 必须读取 / 执行入口 |
| --- | --- |
| Web / Backend / Docs | `src/web/AGENTS.md` / `src/backend/AGENTS.md` / `docs2/AGENTS.md` |
| AI 审查报告复核/修复 | `docs2/handbook/standards/code-review-standard.md` |
| EPIC / Journey / Story | `docs2/AGENTS.md` → `docs2/handbook/workflows/w1-dod-v2/index.md` |
| 前端视觉 / 页面视觉修复 | `DESIGN.md` → `docs2/handbook/standards/frontend-standards.md`；token 真值 `src/web/packages/@core/base/design/`；页面修复 `.agents/skills/rd-harness-auto/page-ui/SKILL.md` |
| Web 平台能力 / HTML / CSS / 浏览器端 JS | `.agents/skills/modern-web-guidance/SKILL.md`；项目适配与命令见 `docs2/handbook/standards/frontend-standards.md#modern-web-guidance` |
| 新页面 / PM / 信息架构 | `.agents/skills/rd-harness-auto/ui/SKILL.md` |
| 架构 / 职责 / 可测试性 / 导航 | `.agents/skills/architecture/improve-codebase-architecture/SKILL.md` |
| 已有业务流程 / API / 页面测试 | `.agents/skills/rd-harness-auto/business-flow-test/SKILL.md` |
| 测试执行（src/testing） | `src/testing/AGENTS.md` |
| 功能 / 服务测试说明 | `docs2/testing/cards/AGENTS.md` |
| Skill 新增/修改 | `docs2/handbook/standards/skill-lifecycle-standard.md` → `.agents/skills/source-command/source-command-skill-govern/SKILL.md` |
| 工程取舍 / 决定 / 复盘 | `docs2/handbook/workflows/github-issue-reference.md`；新决定按 `.agents/notes/README.md` |
| CRUD 一致性审计 | `tools/crud-audit/crud-audit.sh` |

AIDLC refs 从 `.gos/rd/aidlc-docs/manifest.json` 解析，Initiative 授权从 `.gos/rd/initiatives/<initiative-id>/` 回读。
缺必需 refs 时按已有确认补齐并校验；含义无法确认时停止依赖执行。Agent 维护规划绑定、Issue 与证据。
Strict 历史查证见 `docs2/references/openspec-history.md#strict-历史入口`；活动执行沿 `rd-harness`，历史入口不授予 E2E 授权。

### Runtime / 浏览器 / 凭据

命令行启动前按 `docs2/handbook/standards/engineering-behavior-standard.md#18-命令与进程生命周期must` 分类；持续服务沿项目控制面建立独立 owner，按 Testing Standards 的进程生命周期验证交付。

运行态操作先读 `docs2/handbook/standards/testing-standards.md` 与 `docs2/testing/ai-first/index.md`。
使用 `python tools/dev-cli/dev.py` 控制面；解释器前提见 `tools/dev-cli/README.md`。
首步选 `runtime status`、`test debug --json` 或 `service health --service <service> --json`；service 取当前登记名。禁止猜 URL、扫端口或使用退役入口。
PostgreSQL 身份预检优先本机 psql；Linux 缺客户端时复用本地 postgres:16.14-bookworm，保留原 runtime 地址、查询和校验。
镜像首次准备见 `tools/dev-cli/README.md`；预检禁止临时下载或绕过校验。test run、E2E 授权与凭据 preflight 见 `src/testing/AGENTS.md`。

## 5. 开发与验证

代码变更或恢复前读 `.agents/skills/ub-mode/SKILL.md`：先跑通、再改好，保留验证记录。
跨栈行为边界（免责声明、抽象时机、同步形态、控制流、失败可见性）见 `docs2/handbook/standards/engineering-behavior-standard.md`。
Crapper/Dryer/Mutator 按源码和工具支持执行；图片、视频、纯文档和报告 N/A，脚本仍为源码。
缺能力在原 Issue/Plan 记录源码、工具、缺口和恢复条件，保持 BLOCKED；整体启用沿任务合同，授权、提交和清理沿宪法与当前任务。

- 复用实现，完成调用方、测试与配置；不加无消费者的抽象或兼容。抽象须解决具体重复、真实变化点、复杂度或领域/依赖边界；收益不足用直接实现，行数或调用次数不能单独裁决。
- 非微小改动先读 `.agents/skills/quality-assurance/code-smell-detector/SKILL.md`；重构按其工作流留证，只清理本次无效内容。
- 测试新增、资产裁决、扩围与停止统一按 `docs2/handbook/standards/testing-standards.md#测试选择与资产治理`，及子域 Required checks 选最低有效层。Bug 先复现再同场景复验；重构前后同组检查；达到停止条件即交接，独立问题另记。
- 注释默认不写；仅非平凡逻辑、非自解释参数、类与成员定义可写，写 why。细则见 `docs2/handbook/standards/antfu-coding-standards.md`，后端同等适用。环境相关代码顶部标注运行前提；不复述代码、不注释废弃实现、不留过期承诺。保留无关注释，随逻辑修正失效注释，无法确证记 Unknown。

## 6. 证据与交付

按 `docs2/handbook/standards/dod-v1.md` 对照目标、规范和实际 diff；交付执行证据、未完成项与风险。提交、合并、发布各执行本阶段 Required checks，人工验收独立。
Bug 保留复现、同场景复验和人工验收步骤，标为“修复已验证，待人工验收”。
产品任务运行 `src/web/scripts/verify-dod.sh <task-file>`，参数为真实任务文件；其他任务在原 Issue/Plan 说明分类不适用，禁止占位或绕门禁。
纵向切片须有前后端实现、真实用户路径截图及零开放发现的 gstack-qa-only 报告。未授权 E2E 记 NOT_AUTHORIZED / E2E_DEFERRED_BY_REPOSITORY_POLICY；缺产物或证据保持未完成。

结论回指源码/事实源；长期引用用路径加符号/标题，评审行号注明版本。缺版本、Phase、路径记 Unknown/TODO 并给查证方法。
派生分析只作导航；禁止跨 Phase 推断、隐式冻结及无授权不可逆动作。
受阻时在原 Issue/Plan/Stage Result 记录影响动作、缺输入/证据、owner 和恢复条件；继续独立工作。
文档仅在本次使其失实、用户要求或治理要求时更新。主题入口新增/移动/替代同步 README、handbook index、doc-map；进展留原任务，inventory 仅历史检索。

## 7. 写作与工具

产物路径、下载、来源、隔离、清理见 `docs2/AGENTS.md`；复杂写入先读 `.agents/skills/safe-file-write/SKILL.md`。
首次写入前与最终回复前运行 `node scripts/verify-root-hygiene.mjs`，记录 exit 和失败；既有 FAIL 如实报告。
Skill 治理、浏览器执行器、代码图及模型策略见 `.agents/AGENTS.md`；可调用项以 Available skills 为准。
缺图标标 Unknown/TODO；Pi 读取 `.agents/skills/agent-tools/pi-agent-cli/SKILL.md`。

### 视觉回复

[visual-answer always-on] 本项目的结论、总结、计划、比较、评审和解释，统一使用 `.agents/skills/visual-answer/SKILL.md`。本项目与全局统一使用 visual-answer；HTML 与 Stack 作为内部生产模式，其他绘图按该 Skill 路由。
普通回答通常生成 2–4 面板 HTML，按需附图；纯文本、纯源码和指定格式遵从用户要求，闲聊与纯命令输出跳过。先生成并检查，再答复；保持本地交付、不自动打开浏览器，保留源文件并使用当前宿主可用的链接格式。配置、清理和更新操作按相应设置流程执行，该轮不生成页面。

# --- talk-normal BEGIN ---
<!-- talk-normal 0.6.3; local compact 2026-11-12 -->

- 结论先行，使用具体、直接的表达；省去客套、奉承与讨好、问题复述和同义重复。不写空洞重复的“车轱辘话”。
- 使用直接肯定句；禁止否定对照句式，包括“不是 X 而是 Y”及倒序、连锁变体。逻辑、数学和形式证明中的必要/充分条件陈述除外。
- 深度匹配问题复杂度；概念解释通常 3–5 句，复杂任务保留必要细节与证据。代码直接给出，非简单用法附例子。
- 列表用于步骤、并列或比较；比较给出推荐与简短依据，每侧保留 3–4 个重点。是非问题先回答，再简述理由。
- 结尾直接落到相关行动或结论；省去总结标签、口号式收尾、假设性后续邀约及等待用户口令的菜单。
# --- talk-normal END ---
