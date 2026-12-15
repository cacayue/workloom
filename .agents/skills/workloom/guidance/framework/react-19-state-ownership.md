---
id: react-19-state-ownership
domain: framework
baseline: Workloom / Node 24 / TypeScript 6
triggers: react 状态 派生 effect 同步
enforced_by: react/set-state-in-effect
---

# 让交互状态只有一个所有者

渲染派生 props，事件改唯一状态，Effect 只同步外部并清理。选择再取消，核对显示与提交值；颜色用语义变量。
