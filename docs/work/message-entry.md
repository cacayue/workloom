---
milestone: M1.10
feature: bugfix
status: verifying
---

# 对话新消息入场

## 验收标准

新用户气泡和助手回复在 240ms 内淡入并上移 6px。追加文字不重播整条消息；切换会话和减少动态效果时直接显示。

## 执行步骤（Tasks）

复用消息入场样式、会话切换保护及现有流式文字渲染，不改消息传输。

## 验收证据

check:fast 通过。Chrome 加载实际 renderMessage，用户与助手各触发 opacity 和 translate；同一消息流式追加、开启切换保护或减少动态效果时均未触发整条过渡。真实 Host 会话切换待人工体验。
