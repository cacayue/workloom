---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/717
---

# C40 成员撤权后清除旧正文与操作

## 验收标准

- [ ] Host 通知后清除对应成员正文、选择与操作；同名成员、无关项目及父稿保留，重新授权可恢复。

## 执行步骤（Tasks）

- [ ] 桌面复用索引失效通知，不调整轮询或布局；隔离 Host 与打包 Electron 核验、全检后交独验，人工体验另签。

## 验收证据

65371863：索引仅发送可读父 ID，原处理只清文件和绑定，未重置成员详情。隔离复验与人工签字待补。
