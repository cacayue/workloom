---
type: dev-plan
issue: 255
milestone: M1.5
track: flow
status: archived
code_status: merged
verify_status: pending-e2e
prs: [260]
created_at: 2026-12-09
updated_at: 2026-12-10
---

# #255 M1.5 设置页面重构与工作台偏好管理（极简终态）

## 目标边界与授权

- **来源 Issue**：[#255](https://github.com/cacayue/workloom/issues/255)（独立工作树 `.worktrees/settings-page-refactor`，分支 `feat/issue-255-settings-page-refactor`，基线 `milestone/m1.5`）。
- **核心目标**：以奥卡姆剃刀与第一性原理重构单列窄弹窗 `SettingsDialog`，交付 **5 个扁平一级分区 + `~/.workloom/settings.json` 单一配置真源 + 3 条防事故底线**，兼顾当前 Web 与未来本地桌面端零迁移，承接 M1.5 的工作区/Worktree 管理、三层模型能力设置与后续 Pi 多驱动配置。
- **当前授权边界**：
  - **Slice 1（UI 原语 + 5 分区同构组件 + 页面级 Story）**：已完成并经人工 **UI 签字通过**（2026-12-09）。
  - **Plan 与 Design 文档落盘**：本轮已获明确授权并完成落地。
  - **Slice 2（契约 + Host 读写 + Desktop 真实接线）**：待用户明确授权后开工；Desktop 固定走 4A（ADR 0012），后端跑既有测试，未经授权不新增或修改测试文件。
- **不包含项（Non-Goals）**：
  - 不做语音、浏览器、快照、T3 Connect 云账号、多远程环境切换、Diff/PR 面板（留二期）、定时任务（留 M3.1）。
  - 不做重型同义词搜索引擎、不做 `settings.updated` SSE 新事件流、不做孤儿附件/scratch 清理器、不做自定义快捷键录制器、不做项目级 `.workloom/settings.json` 覆盖。

## 5 个一级分区与设计索引

- 完整存储分层、JSON Schema、ORPC 契约、三层模型解析优先级与开发前四项检查：[design.md](design.md)
- 已签字页面级 Story：[settings-page.stories.tsx](../../../../apps/desktop/src/components/workbench/settings-page.stories.tsx)

| 分区 | 唯一职责 | 核心设置项 |
| --- | --- | --- |
| **1. 通用** | 界面与对话交互习惯 | 界面语言、外观主题（Orca Dark / T3 Light）、运行中发送（Steer / Queue）、重启后自动续跑、长回复默认折叠、侧栏项目排序与运行中置顶分组 |
| **2. 提供方** | Agent 驱动与模型能力 | 全局默认模型 + 推理强度/能力选项（并排动态控件）与默认权限模式；各已注册 Provider 实例（Codex、预留 Pi）启停/路径/目录/启动参数、**提供方默认模型与强度**、模型能力清单（能力徽标、收藏置顶、显隐开关、自定义模型） |
| **3. 工作区** | 项目与 Worktree 管理 | 全局策略（新建对话默认 Local / Worktree、Worktree 根目录、默认基于 `origin`）+ 活跃/归档项目资产管理（重命名/置顶/归档恢复、**单项目默认模型与推理强度/环境/权限覆写**、复用 `#252` `ProjectWorktreesSection` 安全清理；侧栏右键直达对应项目） |
| **4. 快捷键** | 快捷键只读速查 | 全局导航、侧栏与面板、对话与检索、弹窗与浮层 4 组完整只读速查表 |
| **5. 系统与存储** | 运行诊断与本机数据目录 | 本机 Host 连接与 Provider 健康汇总 + 配置文件损坏告警条（重新读取 / 覆盖重置）+ 本机 5 处数据目录路径与体积只读展示（一键复制路径） |

## 实施切片

| 切片 | 状态 | 改动对象与核心交付 | 验证与回退 |
| --- | --- | --- | --- |
| **Slice 1 · UI 原语与页面级 Story** | **已签字** | `dialog.tsx`（`size="xl"` / `chrome="settings"`）、`settings-primitives.tsx`、`settings-resources.ts`、`settings-types.ts`、`settings-shell.tsx`、`settings-model-picker.tsx`、`settings-project-panel.tsx`、`settings-general-section.tsx`、`settings-providers-section.tsx`、`settings-workspace-section.tsx`、`settings-keybindings-section.tsx`、`settings-system-section.tsx`、`settings-page.stories.tsx` | `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`（14 张全量不截断截图零溢出零错）；未接线前零影响主路由 |
| **Slice 2A · 共享契约与 Host `SettingsService`** | **已实现** | 扩展 `packages/contracts/src/settings/server-settings.ts` 并新增 `settings-contract.ts`；`apps/server/src/settings/settings-service.ts` 实现串行写队列、临时文件 `rename` 原子写盘、脱敏字段保留、逐字段容错降级与 5 处数据目录体积只读统计；挂接 `routers.ts` 与 `main.ts` | 跨包变更跑 `pnpm run check && pnpm test`（既有测试）；兼容旧 `settings.json`，损坏原文件永不静默覆写 |
| **Slice 2B · Desktop 真实接线与 4A 实页验收** | **已接线，待实页验收** | `apps/desktop/src/api/orpc-client.ts` 接入 `settings`；新建 `apps/desktop/src/features/settings/` 容器复用已签字组件；替换旧 `SettingsDialog`、同步首屏 `theme`/`locale` 镜像、侧栏右键「项目设置」直达「工作区」对应项目、接入侧栏排序/运行中分组/长回复折叠与新建对话三层默认模型解析 | `pnpm tokens:check`、`pnpm run check && pnpm test`、`pnpm storybook:build`、`pnpm ui:inspect` + 真实 Host 实页全流程手测（含手改损坏 `settings.json` 告警与恢复） |

## 验收与坐标

- **Slice 1 已通过检查（2026-12-09）**：
  - `pnpm tokens:check`：通过
  - `pnpm run check:fast`（`conventions, lint, typecheck, knip`）：通过
  - `pnpm storybook:build`：通过
  - `pnpm ui:inspect`：7 个完整场景 × 双主题（Orca Dark / T3 Light）共 **14 张全量不截断截图**，全部 `overflowX: false`、`consoleErrors: []`、`pageErrors: []`
- **UI 签字记录**：2026-12-09 人工逐项审阅 7 个场景全量不截断截图并确认签字通过。
- **Slice 2A–2B 验证（2026-12-09）**：`pnpm tokens:check`、`pnpm run check && pnpm test`（24 个既有测试文件 / 195 项全通过，0 测试文件变动）、`pnpm storybook:build` 全部通过；临时 `WORKLOOM_HOME` 真实 HTTP 冒烟验证 5 个 settings 接口与损坏 JSON 保护通过；`pnpm ui:inspect` 5 个核心设置 Story × 双主题共 10 组零溢出零错；`Threads.tsx` 为 397 行。
- **Slice 2 待实页验收项**：在真实 Host 联调 5 个分区读写落盘 `~/.workloom/settings.json`、刷新与重启 Host 保持生效、单项目模型/强度/环境覆写生效、手改损坏 JSON 弹诊断条且不覆写原文件、二次确认备份重置恢复正常。
