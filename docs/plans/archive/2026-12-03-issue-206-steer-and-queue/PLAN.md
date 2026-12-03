---
type: dev-plan
issue: 206
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-e2e
prs: [212, 213, 217]
created_at: 2026-12-03
updated_at: 2026-12-03
---

# #206 M1.4 6 态主按钮、队列流控与一键续跑（m1.4-steer-and-queue）

## 目标边界与授权

- **父 Issue**：[#206](https://github.com/cacayue/workloom/issues/206)（子切片：[#207](https://github.com/cacayue/workloom/issues/207)、[#208](https://github.com/cacayue/workloom/issues/208)、[#209](https://github.com/cacayue/workloom/issues/209)）
- **范围**：补齐运行中 `Steer` / `Queue` 流控、单按钮位 6 态主按钮（含 500ms 停止落地防误触与 `▶` 一键续跑/放行队列）、默认运行中策略偏好、Queue Tray（含隔离草稿槽拉回编辑与一键 Steer）以及 Codex 原生 `turn/steer` 接通。
- **不在范围**：拖拽排序、附件编辑 UI（归 `m1.4-attachments-v1`）、微动效原语（归 `m1.4-workbench-motion`）、Tiptap 斜杠命令面板（归 `m1.4-tiptap-composer`）。
- **当前授权**：本轮仅授权建单与计划落盘，**不做代码开发与写测试**；进入 S1/S2/S3 实施前各自按授权开工（S2 须通过人工 UI 签字后方可进入 S3）。

## 设计与分析索引

- [详细设计与状态机](design.md)
- [ADR 0011：时间线轻量投影、热切与 Steer 边界](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- [ADR 0018：输入信箱解耦、统一续跑原语与因果时间线账本](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)
- [S08 故事板：Steer 与 Queue 边界](../../../../ui-design/storyboards/stories/S08-steer-and-queue-boundaries.story.json)

## 开发前检查

完整四项检查见 [design.md · 开发前检查](design.md#开发前检查)：
- 复用既有 `thread_inputs`、`queue-store`、`runtime-host`、`thread-reducer` 与 `codex-adapter` 接缝，零新增第三方依赖；
- `apps/server/src/providers/codex/codex-adapter.ts`（>400 行）仅局部增补 `steerTurn` 方法与 `supportsSteer: true`，不改既有会话建连/回读主干；
- 替换 `composer.tsx` 既有 2 态主按钮（Send/Stop）为单状态机主按钮，同切片清理旧分支，无双轨暂留。

## 实施步骤（Plan → UI → Dev）

1. **S1 · [#207](https://github.com/cacayue/workloom/issues/207)（Blocked by: None）**：将 `isMaintenanceCommand / canSteerPrompt` 上提至 `@workloom/contracts`；`ServerProvider` 透传 `supportsSteer`；`codex-adapter.ts` 接入原生 `"turn/steer"` 并映射 `MisalignmentSteer`。验证：`pnpm run check && pnpm test`（写核心单测须实施前单独确认授权）。
2. **S2 · [#208](https://github.com/cacayue/workloom/issues/208)（Blocked by: None，可与 S1 并行）**：按 `workloom-ui-design` 交付 6 态单按钮位主按钮与 Queue Tray 纯受控同构 TSX 及全状态 Storybook 签字稿（覆盖双主题/双语）。验证：`pnpm run check:fast` + Storybook 构建 + **人工 UI 审查签字**。
3. **S3 · [#209](https://github.com/cacayue/workloom/issues/209)（Blocked by: #207, #208）**：桌面端接线 `api.ts`、`draft-store.ts`（`followUpBehavior` 偏好 + 隔离编辑槽与出队防丢字）、`composer-action.ts`（6 态状态机 + 500ms 冷却）、`composer.tsx` / `Threads.tsx`（Steer 失败严禁乐观上屏、Queue Tray 全操作与 409 冲突收口）及 `story-transport.ts`。验证：Desktop **4A**（`pnpm run check` + 同构 Story + 离屏观测 + 真实 Host 实页验收）。

## 验收与坐标

- **规划基线**：`milestone/m1.4`（2026-12-03）
- **验证口径**：跨包契约与合入执行 `pnpm run check && pnpm test`；Desktop 固定走 4A，不设自动化断言套件（ADR 0012）。
- **未决事项**：等待后续分别授权 S1（含是否授权写核心单测）、S2（UI 设计与人工签字）与 S3（接线与实页验收）。
