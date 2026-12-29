---
id: react-19-state-ownership
domain: framework
baseline: Workloom / Node 24 / TypeScript 6
triggers: react 状态 派生 effect 同步
enforced_by: react/set-state-in-effect
---

# 让交互状态只有一个所有者

渲染派生 props，事件改唯一状态，Effect 只同步外部并清理。选择再取消，核对显示与提交值；颜色用语义变量。

读取状态由实际请求的拥有者维护。前置未满足不显示加载，成功且无记录才显示空态。局部失败只重读对应请求；刷新失败可保留同一对象仍获授权的旧值并标记，换对象不沿用旧响应，撤权清除正文。快照、授权复核和目录检查分别归属；目录不可用只阻断依赖它的动作。

恢复未确认发送先核对原命令和回执。换绑前确认目标，换绑后重新核对目录引用；刷新、重连和换绑都不代替发送。
