---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/704
---

# P2.2 父子对话与检视签认 · 本地编号 2026122813

基线 e373916f，按[用户旅程](../plans/2026-12-27-architecture/user-journeys.md)评审桌面同构 Story。仅展示组件与隔离数据，不接正式路由或 Host。

## 验收标准

- [ ] 宽屏父子并排，窄屏逐层回焦；请求换代不误批，切换不串稿。
- [ ] 检视三组按需打开，输入区直选角色和团队，全局用量按线程筛选。
- [ ] 用户在当前屏幕确认候选版本或退回。

## 执行步骤（Tasks）

- [x] 实现隔离候选并自验，交用户签认。

## 验收证据

候选组件 [ConversationReview](../../apps/desktop/src/components/workbench/conversation-review.tsx)，Story ID 为 workbench-conversation-review--parallel。根目录 pnpm storybook:build 后 pnpm storybook:preview，打开 http://127.0.0.1:6007/iframe.html?id=workbench-conversation-review--parallel&viewMode=story 。

- 宽屏核对父稿、B 审批和 A 差异是否容易区分。Replaced 旧请求拒绝后核对新目标，Revoked 仅 A 运行受限。取消成员需二次确认。
- 窄屏从父稿到成员、检视和源码，Esc 逐层返回。首次长行截断，改为可选择的折行文本；复验选区终点 88、返回原按钮，父稿仍在。
- 从输入区编辑发布检查，调序、编辑职责、应用建议后保存选用。用量从全部会话 35 次执行切到当前会话 7 次。Offline 查未知采样。
- 1440×900、400×900 双主题离屏检查；窄屏浅色默认主区 axe 无违规。快检、Token 和 Storybook 构建通过。仅隔离交互，审批、发送、建议、采用、模板保存和权限变更均为演示；未验证真实写入、并发流、跨重载持久化、完整键盘及辅助技术。用户按当前屏幕对候选提交明确批准或退回。
