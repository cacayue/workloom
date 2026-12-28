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

- [x] 桌面复用索引失效通知，不调整轮询或布局；隔离 Host 与打包 Electron 核验、全检后交独验，人工体验另签。

## 验收证据

65371863：索引仅发送可读父 ID，原处理只清文件和绑定，未重置成员详情。原始发送记录在撤权后仍显示旧正文。

284ab587 独验：打包 Electron 收到父级失效通知后，常速下 30 ms 内移除目标正文和标签，保留另两名同名成员、无关项目及父稿。延迟目录响应时正文与操作先清空，标签在目录返回后关闭。迟到的旧响应未恢复正文；重新授权后点成员横幅重试可恢复。原始发送记录同步失效。

没有通知时仍由 3 秒轮询发现，本次 2,791 ms 清除。同版六项全检和 436 项测试通过。当前屏幕人工体验待签认。证据和体验步骤见 ~/.local/share/agent/artifacts/Workloom/architecture-46/ind-717/ 下的 report.md 和 manual-steps.md。
