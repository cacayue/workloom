---
milestone: M1.10
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/590
---

# 精简对话正文操作和本轮运行摘要

按[消息尾部方案](../plans/2026-12-24-stream-diff/06-footer.md)整理中间栏。保留文件、审批与历史入口，不改采集和输入框。

## 验收标准

- [ ] 正常完成只占一行；长回复只收起正文，全文仍可复制，短回复无折叠。已完成清单从「更多」可查，执行进度、审批、失败和读取错误仍可见。
- [ ] 两轮对话中从第一轮打开差异、运行详情并返回，原轮次、草稿与阅读位置不丢失。
- [ ] 同构 Story 人工签字，正式入口验证后交人工验收。

## 执行步骤（Tasks）

- [x] 同数据对照宽窄屏、明暗主题及键盘操作，提交审阅。
- [ ] 签字后复用原入口接线，撤旧、全检、实机验真并合入里程碑。

## 验收证据

- 候选 [Reply footer Story](../../apps/desktop/src/components/workbench/reply-footer.stories.tsx)：`workbench-reply-footer--candidate`。同数据对照 `workbench-reply-footer--baseline`。从首轮「收起正文」开始，折叠后通过更多操作复制全文，再从「查看差异」与「运行详情」依次打开右侧工作面。
- 本机 Chrome 实操：1440、552、400 px 窗口，552 px 对应 478 px 中栏；两种主题。折叠后的焦点在「展开全文」，Tab 可到更多操作。剪贴板读回原文末句。首轮差异读回 `rules/refund.md`，运行详情读回 `attempt-1`、91.37 s 和 `write-rules`；两次返回维持首轮位置，第二轮审批和输入草稿仍在。
- `becb79e1` 退回：文件可直达，但回复下仍有任务卡、文件摘要和完成行，信息过多。
- 单行候选复验：1440、552、400、320 px 窗口用键盘或触控操作，完成行均不裁切。数量展开文件及行数增减；极窄窗从「更多」打开全部变更。返回保持原焦点、滚动位置、草稿和第二轮审批；「更多」内展开读回原任务步骤。
- `finished` 的第二轮短文无折叠、零变更省略；`failed` 保留原因、部分变更和重发来源；`cancelled` 不报成功；`running`、`queued` 不提前列出运行结果；`read-error` 展示首次失败，重试读回文件。
- 等待人工对同一 Story 版本签字。真实 Host 的恢复与写入验收留在签字后的接线阶段。
