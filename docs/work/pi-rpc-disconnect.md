---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/520
---

# Pi RPC 断开后回收 Host 会话和 MCP 授权

## 验收标准

- [x] 空闲 Pi 退出后 Host 移除旧会话，旧 MCP 返回 401；以原生身份重新连接可用，正常关闭不报异常。
- [ ] 独立复核回合中及结束后失活、终态唯一、不重发、延迟清理不影响新会话。

## 执行步骤（Tasks）

- [x] 将断连观察从单回合提升到连接，终态入队后结束事件流，复用前检查连接。
- [x] 复用 Host 事件泵按 runtime 身份清理及 Scope 撤权。

## 验收证据

隔离历史副本，挂载后未发起回合。终止独占 Pi，3 秒后原现场仍在线且 MCP 200；修复后离线、401，仅一次异常通知。原生 ID 不变，新连接 200，显式关闭后 401。
