---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/604
---

# 回复操作菜单与任务进度分离

## 验收标准

- [x] 菜单只列操作；时间与清单独立，完成、运行、失败、无任务和部分完成可区分。
- [x] 独立验证多次尝试、分支、重发、文件差异与运行详情。

## 执行步骤（Tasks）

- [x] 制作组件及五个 Story，检查双主题、窄屏与键盘回焦。
- [x] 签字后复用真实回调和任务数据，完成 Host 自验。

## 验收证据

基线 5671035b，候选 apps/desktop/src/features/thread/message-more.stories.tsx。首次菜单重发文案折行，缩短后 400px 单行。Storybook 构建及 check:fast 通过，Enter 打开、Esc 回焦、清单展开与收起实测通过。Story 中重发、分支、详情仅回显选择。

用户已明确批准 Design-Only/MessageMore v1（基线 5671035b）并授权正式接线。

## 正式接线与自验

已复用 MessageMore v1。UI 偏离：英文分支缩为 Create branch，窄屏保留差异快捷操作，异常、审批及历史尝试保留定位与控制。首次详情检查误找 dialog，实际为对话洞察侧栏，已验证执行记录及返回。

隔离 Host 只读对话：复制原文、Esc 回焦、分支刷新计数 1、重发两轮 2/2、首轮独立展开、400px 菜单宽 208px。check:fast、tokens:check、Storybook 构建通过。待独立验真：多尝试、文件差异、失败定位。未安装。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

菜单三项、Esc 回焦、不可用说明和洞察已核，六份 Git 摘要及补丁均 200。9 运行各一次尝试，无失败轮。保留 #604 评论中的前轮证据，待独验同轮多尝试切换、运行失败定位及实际分支和重发。

### 2026-12-26 · RC.8 安装版独立验收（d482523d，根检查 6/6、测试 436/436）

在真实 Codex 故障恢复历史的隔离副本上，打开失败回复详情的首个查询命中 88c5965b。本轮只有两项，按 1 → 2 → 1 → 2 切换，失败 13 秒、成功 29 秒及各自轨迹对应原运行，无关第三项未混入。[同轮归组](../../apps/desktop/src/features/thread/run-review-model.ts#L69-L74)按 retryOfInputId 关联重发前后的 Run，各有一个 Attempt；未触发单个 Run 内多个 Attempt。

独立实测分支后有两个线程，重发产生新输入和运行；已打开文件差异、核对焦点、定位失败步骤并重开终态清单（完成 5/5）。未采用 C4 删除样本。

同一安装版另用真实 Codex 在同轮按 3 → 1 → 2 → 3 切换。第 1、2 次运行各完成 11 次工具调用，第 3 次在第 8 次调用后停止。选中项、轨迹与调用数对应各自运行，三次各有 1 次工具失败，均未误标为整轮失败。

[#604 评论](https://github.com/cacayue/workloom/issues/604#issuecomment-8083930909)记录的独立问题是停止后工具记录仍显示执行中，任务清单显示正确。该问题不属于 [#583](m1.10-reply-integration.md) 原验收标准。
