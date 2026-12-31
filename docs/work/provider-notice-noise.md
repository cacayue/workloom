---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/835
---

# 对话正文不展示提供方普通状态通知

## 验收标准

- [ ] 同一线程首次打开和实时更新时，上下文和实际模型不占正文；提供方警告、错误与其他来源通知仍可见。

- [ ] 分支历史默认收起，显示可跳转来源和消息数；缺失提示与失败告警始终在折叠区外。运行中可查看过程，完成后仍可展开。

## 执行步骤（Tasks）

- [ ] 检查对话共享渲染入口及真实线程回放。

## 验收证据

- pnpm run check:fast 通过。待真实桌面核对首次进入、实时通知与重连。
- Storybook BranchFinished / BranchRunning / BranchWarning：键盘展开历史、完成后点耗时查看中间消息和两步调用、390px 深色缺失与失败提醒可见。首次构建复数键、样例可空历史与计时初始化问题已修复；最终 storybook:build 与 check:fast 通过。用户已于 2026-12-31 确认完成人工验收并要求合并 PR。真实 Host 独立复验未记录。
