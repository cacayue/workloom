# 任务工作包

普通垂直切片只走 GitHub Issue。Issue 是当前状态、Milestone、blockedBy、授权与验收结论的唯一入口。讨论默认不落盘。

复杂任务获授权后，在 `active/YYYY-MM-DD-issue-N-<topic>/` 建立一个过程工作包。复制所需模板并替换示例值，在下方「当前计划」添加入口。同范围原路径修订，辅助清单与脚本随包保存。

| 文件 | 职责 |
| --- | --- |
| [PLAN.md](_templates/PLAN.md) | 必填，唯一入口。施工总纲建议不超过 100 行 |
| [options.md](_templates/options.md) | 比较方案、取舍、实测与基准 |
| [design.md](_templates/design.md) | 模块、协议、状态机与数据流 |
| [analysis.md](_templates/analysis.md) | 原理、本仓调用链与根因 |

PLAN.md 的机器字段全部必填：

- `type: dev-plan`；`issue` 为正整数；`milestone` 为 M1.x 或 Governance；`track` 为 foundation 或 flow。
- `status` 为 draft（方案未定）、active 或 archived；`code_status` 为 planning、in-progress 或 merged。
- `verify_status` 为 pending、pending-e2e、verified 或 verified-<层级>；`prs` 为 PR 编号数组，无关联时填 []。
- `created_at`、`updated_at` 均用 YYYY-MM-DD。

拍板后将稳定业务规则提炼到 docs/product/，架构与服务契约到 docs/architecture/ 或 .agents/servers/<svc>/README.md，决策到 docs/decisions/，工程与工具经验分别到 docs/lessons/、.agents/notes/。外部项目源码导读统一维护在 Reference/catalog/，任务包只引用。

合入后在里程碑主仓运行 `pnpm run plan:archive <issue> [pr...]`，整包移入同名 archive/ 子目录并更新索引。归档不代替体验验收。

## 当前计划

- [#265 #265 全仓治理门禁、技能发现面与文档事实收敛（WP1–WP3）](active/2026-12-09-issue-265-governance-audit-remediation/PLAN.md)

## 已归档计划

- [#262 #262 对话变更文件目录树卡片与右侧 Diff 审阅面板](archive/2026-12-09-issue-262-thread-diff-inspector/PLAN.md)
- [#261 #261 M1.5 对话文件链接全协议解析、行内代码跳转、图片预览与受控下载闭环](archive/2026-12-09-issue-261-file-links-preview-download/PLAN.md)
- [#257 #257 右侧线程级多标签工作面与本地 HTML / Markdown / 文件预览架构](archive/2026-12-09-issue-257-right-inspector-preview/PLAN.md)
- [#256 Pre-M1.5 根基重构：交付与门禁真源、4A 实页取证闭环、Server 分层与 Desktop 状态收口](archive/2026-12-09-issue-256-pre-m15-foundation-refactor/PLAN.md)
- [#255 #255 M1.5 设置页面重构与工作台偏好管理（极简终态）](archive/2026-12-09-issue-255-settings-page-refactor/PLAN.md)
- [#252 #252 工作区与分支管理一期（极简终态）](archive/2026-12-09-issue-252-workspace-branch-management/PLAN.md)
- [#251 M1.5 统一对话展示方案：分界重构、毛玻璃浮层、自然空位目录与 40 万字性能演进](archive/2026-12-09-issue-251-thread-stream-nav-branch/PLAN.md)
- [#248 M1.4 对齐 T3 质感重构 Unified Composer 外壳、底栏与新建会话居中布局（#248）](archive/2026-12-06-issue-248-composer-t3-polish/PLAN.md)
- [#246 M1.4 添加项目命令面板与宿主目录选择器（#246）](archive/2026-12-06-issue-246-add-project-palette/PLAN.md)
- [#244 M1.4 全局工作台三层微动效原语层（#244）](archive/2026-12-05-issue-244-workbench-motion/PLAN.md)
- [#237 M1.4 项目生命周期、常驻侧边栏交互与 Worktree 管理（#237）](archive/2026-12-04-issue-237-project-lifecycle-sidebar-worktree/PLAN.md)
- [#226 #226 M1.4 长回复阅读、文件芯片、更改文件卡、进度轨与分片富内容预览（m1.4-stream-ergonomics）](archive/2026-12-04-issue-226-stream-ergonomics/PLAN.md)
- [#221 #221 M1.4 图片与文本附件及消息流受控白名单图片渲染（m1.4-attachments-v1）](archive/2026-12-03-issue-221-attachments-v1/PLAN.md)
- [#218 #218 M1.4 Tiptap 受限纯文本对话框、@文件与/指令胶囊及 motion/react 原语层](archive/2026-12-03-issue-218-tiptap-composer/PLAN.md)
- [#206 #206 M1.4 6 态主按钮、队列流控与一键续跑（m1.4-steer-and-queue）](archive/2026-12-03-issue-206-steer-and-queue/PLAN.md)
- [#203 Issue #203 全仓只读审查问题收敛与分片修复计划](archive/2026-12-03-issue-203-review-remediation/PLAN.md)
- [#199 #199 单通道增量同步与前端归约层](archive/2026-12-03-issue-199-single-stream-sync/PLAN.md)
- [#189 M1.4 输入信箱、统一续跑原语与因果时间线底座](archive/2026-12-02-issue-189-inbox-continuation-kernel/PLAN.md)
- [#186 吸收 Aegis 防腐判断形状、收口红线重复并补齐 guidance 轻提醒](archive/2026-12-02-issue-186-aegis-governance-integration/PLAN.md)
- [#181 #181 可选的 Host 重启后自动续跑（对标 T3 RestartContinuation）](archive/2026-12-02-issue-181-restart-continuation/PLAN.md)
- [#178 建立长期架构维护机制：现行决策表、核心模块说明、开发前复用检查与领域扫描](archive/2026-12-01-issue-178-architecture-maintenance/PLAN.md)
- [#171 统一仓库自维护工具与脚本为 TypeScript（`.mts`）实施计划](archive/2026-12-01-issue-171-unify-scripts-ts/PLAN.md)
- [#165 #165 研发期本地可插拔 0.8B 决策路由服务与 Skill 增强子计划](archive/2026-12-01-issue-165-local-decision-router/PLAN.md)
- [#161 Workloom 测试与验证架构完善实施计划（方案 A）](archive/2026-12-01-issue-161-testing-architecture/PLAN.md)
- [#151 #151 对标 T3 重构重启恢复与进程清场机制，彻底废除 needsReconciliation 与人工解除](archive/2026-11-30-issue-151-t3-restart-recovery/PLAN.md)
- [#150 线程断线重连与切换隔离回放](archive/2026-11-30-issue-150-thread-stream-replay/PLAN.md)
- [#149 #149 工作台简中与英语切换](archive/2026-11-30-issue-149-workbench-i18n/PLAN.md)
- [#143 #143 UI 工程化彻底重构五票施工计划](archive/2026-11-30-issue-143-ui-engineering-refactor/PLAN.md)
- [#92 #92 P0 对话底债清零与 M1.4 对话体验跃升规划](archive/2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md)
- [#91 桌面无障碍：先修复键盘路径，再守住设计底线](archive/2026-11-29-issue-91-desktop-a11y-governance/PLAN.md)
- [#87 #87 / #88 / #89 桌面工作台顶栏去多标签与侧边栏多项目体验对齐 T3](archive/2026-11-29-issue-87-topbar-breadcrumb-nav/PLAN.md)
- [#84 #84 建立跨宿主交付工具链（`pnpm delivery`）、分支/主仓门禁与 L0–L3 路径对齐](archive/2026-11-29-issue-84-delivery-tooling/PLAN.md)
- [#76 #76 统一 Provider 权限裁决、人机审批回路、SSE 实时对话流与宿主指令注入抽象](archive/2026-11-29-issue-76-provider-policy-live-stream/PLAN.md)
- [#65 #65 重构四层 Agent 指导协议与后台并行 Worktree 协同规范](archive/2026-11-29-issue-65-four-layer-agent-protocol/PLAN.md)
- [#64 #64 落地 Unix 流程探针、增量快检与 Git Hooks 门禁工具链](archive/2026-11-29-issue-64-unix-flow-and-fast-gates/PLAN.md)
- [#63 #63 新建对话延迟持久化、草稿复用与通用对话目录隔离](archive/2026-11-29-issue-63-draft-thread-launch/PLAN.md)
- [#62 #62 清理 threads.status 并补齐线程收尾（Settled）全链路能力](archive/2026-11-29-issue-62-thread-settle/PLAN.md)
- [#114 #114 参考 UE Public Roadmap 重构路线图视图并重校准 M1.3–M1.5 研发周期](archive/2026-11-29-issue-114-roadmap-ue-refactor/PLAN.md)
- [#110 #110 桌面端会话展示对齐 T3 体验规范](archive/2026-11-29-issue-110-thread-ui-t3-alignment/PLAN.md)
- [#102 #102 反 AI Slop 五票施工计划](archive/2026-11-29-issue-102-anti-slop-execution/PLAN.md)
- [#56 #56 / #61 统一对话页、Unified Composer 联调与首屏 Provider 展示（历史验收归档）](archive/2026-11-27-issue-56-unified-composer/PLAN.md)
- [#55 #55 项目与槽位、运行取消和线程标题](archive/2026-11-27-issue-55-project-worktree-cancel/PLAN.md)
- [#54 #53 / #54 双主题工作台外壳、可折叠线程侧栏与多标签顶栏（历史验收归档）](archive/2026-11-27-issue-54-workbench-shell/PLAN.md)
- [#50 让体验里程碑、施工计划和进度视图指向同一事实](archive/2026-11-27-issue-50-progress-governance/PLAN.md)
- [#5 oRPC HTTP 接口层与跨端协议契约重构](archive/2026-11-27-issue-5-orpc-http-transport/PLAN.md)
- [#5 Host 持久化、消息受理与原生回合回读](archive/2026-11-26-issue-5-runtime-persistence/PLAN.md)
- [#43 `apps/desktop` 前端技术栈、设计系统基座与 API 客户端边界实施计划](archive/2026-11-26-issue-43-desktop-foundation/PLAN.md)
- [#5 [重构] Codex app-server 客户端](archive/2026-11-24-issue-5-codex-client-refactor/PLAN.md)
- [#266 Issue #266 M1.5 全仓业务源码、文档对齐、脚本门禁与测试架构审查收敛（D1–D6）](archive/2026-12-09-issue-266-m15-full-audit-remediation/PLAN.md)
