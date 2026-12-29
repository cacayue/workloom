---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/531
---

# 工作区设置分区 Story

## 验收标准

- [x] 人工确认双作用域、项目切换、继承提示与折叠管理的同构 Story

## 执行步骤（Tasks）

- [x] 使用现有设置页和契约样本，在独立试验分支检查双主题与窄屏

## 验收证据

- Storybook: workbench-settings-page--workspace-review（experiment/workspace-story，基于 bf3adc65 与本地设置改动）。
- 双主题检查默认、长名和空态；重命名入口、项目切换和归档目录回放。用户已确认，授权接入正式应用。
- 正式入口：设置 → 工作区，复用签字 TSX。UI 偏离声明：无。
- 本地桌面前端构建连接隔离 Host，双主题检查；重命名、置顶及环境覆写刷新读回，切换项目、归档禁用与恢复、400px 键盘提交已核对。未执行真实工作树清理。
- tokens:check、check:fast、desktop build 通过。

- 字体微调：工作区标题、分区、控件、说明分别为 18、15、13、12px。隔离 Host 实看 960px 与 400px，工作树展开后无横向溢出。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

原双作用域 Story 已签。复核全局设置、项目自定义、另一项目继承及 400px 工作树折叠；重选后真实目录和常驻入口可见。改名、归档恢复沿用原独验，未执行删除。
