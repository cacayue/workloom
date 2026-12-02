---
type: dev-plan
issue: 54
milestone: M1.2
track: foundation
code_status: merged
verify_status: verified
prs: [57, 58]
updated_at: 2026-11-30
created_at: 2026-11-27
task_type: 前端工作台外壳重构
status: archived
---

# #53 / #54 双主题工作台外壳、可折叠线程侧栏与多标签顶栏（历史验收归档）

所属 [Issue #54](https://github.com/cacayue/workloom/issues/54)（已关闭，关联里程碑规划单 [Issue #53](https://github.com/cacayue/workloom/issues/53)）。依据：[设计规范](../../../../ui-design/DESIGN.md) · [工作台与工具架构](../../../architecture/03-workbench-and-tools.md)。

> 本归档依据 `#119` 去假绿证据口径，基于 `#53` 与 `#54` 已完成的 PR 与实机验收记录补录。

## 目标与交付范围

1. **M1.2 里程碑与文档口径对齐（#53 / PR #57）**：
   - 将桌面端工作台外壳与统一对话页对齐设计稿纳入 `M1.2`，隐藏未上线空间入口并拆分实施 Issue（`#54/#55/#56`）。
   - 合并提交：`ff14fb21f6a9edf1aa96e327f618358b61054d3e`（[PR #57](https://github.com/cacayue/workloom/pull/57)）。
2. **双主题工作台外壳重构（#54 / PR #58）**：
   - 落地 `44px` 图标轨、`224px` 可折叠线程侧栏（`⌘B` / `⌘N` / 搜索 / 分组 / `Working` & `Settled`）、`40px` 多标签顶栏与右侧 Surface 诊断容器。
   - 遵循 C11 依赖方向，不改动后端接口与测试文件。
   - 合并提交：`c56b91ca991f568cbd01b8d815b6810f7918cf35`（[PR #58](https://github.com/cacayue/workloom/pull/58)）。

## 验收与证据

- **源码检查与既有测试**：`pnpm run check`（`check:conventions` 含 C11、`lint`、`check:knip`、`typecheck`、`build`、`guidance validate`）与 `pnpm test`（9 个文件、65 个用例）均通过；PR #57、PR #58 CI `check` 绿灯合入 `dev`。
- **浏览器双主题实机核验**：Chrome 1280×800 在 Orca Dark 与 T3 Light 双主题下逐区对照 `ui-design/DESIGN.md` 完成核验，确认多 Tab 草稿/滚动位置保留、侧栏与右侧 Surface 交互、390px 窄屏适配及零控制台报错。
- **结单记录**：[Issue #53](https://github.com/cacayue/workloom/issues/53)（2026-11-27 关闭）、[Issue #54](https://github.com/cacayue/workloom/issues/54)（2026-11-27 关闭）。
