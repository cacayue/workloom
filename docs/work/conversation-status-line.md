---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/608
---

# 对话运行状态去重与启动反馈

## 验收标准

- [x] 启动不误报排队，活动与耗时只占一行，展开可查计划与调用，输入框保留停止。

## 执行步骤（Tasks）

- [x] 用同构 Story 核对启动、运行、计划、授权和完成，人工签字后接入正式对话。

## 验收证据

- check:fast 通过。Chrome Storybook 实操 StatusPreparing、StatusRunning、StatusPlan、StatusApproval；展开可查工具和计划，唯一停止按钮点击后显示中断中。
- 用户在预览后要求完成开发，已接正式入口。隔离 Host 实发初次发现准备计时归零，修正后复验准备阶段无时长、完成后重新打开显示回复与 5 秒耗时。最终 check:fast 通过。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

Story 核对准备、唯一停止、计划展开和审批；正式重开只见终态 5 秒。待补可审计的正式运行证据或获授权后隔离实测准备→运行→计划或工具→停止，不占 J4 预算。

## 2026-12-26 安装版 RC.8 独验（d482523d）

正式对话启动显示准备中，未误报排队。运行时活动与 0/2 · 12 秒同处一行（高 24 px），展开可见两步计划和执行中的命令。点击输入区唯一的停止按钮后，Host 记录 cancelled，原生结果 interrupted，取消回执 acknowledged。

Host build：5bc5cff1-4840-4ab6-a3b1-4c4743735b5c。同版全检 6 项、测试 436 项通过。
