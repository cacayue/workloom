---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/519
---

# Pi 从只读切档后恢复当前可用工具

## 验收标准

- [ ] 真实 Pi 离线恢复只读历史后按当前配置提供工具，逐次审批仍拦截；反向只读不扩权，正常恢复保留配置、协作与 MCP。

## 执行步骤（Tasks）

- [x] 修正 Pi 策略扩展并用隔离会话副本验证，交独立验收；不改安装或日常数据。

## 验收证据

- Pi 1.11.0 离线 RPC：原只读副本恢复到逐次审批后补齐 bash、edit、write；完全访问同样补齐。配置 defaultTools 为 read、edit 时只补 edit。
- 用副本构造 read、write 历史，普通恢复保留两者，切只读只剩 read、grep、find、ls 和本次挂载的协作工具。直接调用策略处理器拒绝三种写操作，逐次审批询问三次，只读不询问。
- 待独立验收。仅增补工具以保留 Pi 待注册的 MCP 工具，未实测外部 MCP 服务。
