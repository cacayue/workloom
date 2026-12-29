---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/534
---

# 设置中心五区视觉重构

## 验收标准

- [x] 通用、服务商、工作区、快捷键、系统与存储共用轻量布局，保留搜索、作用域和操作入口，双主题和窄屏可用。
- [x] 人工确认同构 Story 后再接入正式应用。

## 执行步骤（Tasks）

- [x] 在 experiment/settings-center-linear 调整现有组件，使用设置 Story 检查布局及交互，不修改 Host。

## 验收证据

基线 f7b4c3fb。五区复用原主题，仅重排布局、字号与层级。tokens:check、check:fast、storybook:build 和 desktop build 通过。Workbench/Settings Page：12 场景 × 明暗 × 1120、400 像素，容器无横向溢出。双主题切换五区及工作区作用域；主背景与侧栏实测匹配原主题。用户确认原色排版版并授权合入。正式入口 workbench-settings.tsx → SettingsModal → SettingsFocus，直接复用同构组件。UI 偏离声明：无。

独立验收：45a5b3c 连接隔离 Host，明暗主题、1440 与 400 像素五区切换无横向溢出；项目覆写、归档恢复及换进程读回通过。英文 Global 首次未命中；6dcf8201 统一作用域检索与跳转，复验中英文全局、项目、origin 和项目名，覆写与继承互不串用。该候选 pnpm run check 六项、pnpm test 43 文件 434 项通过。
