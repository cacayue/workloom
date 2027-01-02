---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/895
---

# 线程打开 P0–P1：正文连续显示与本地恢复

## 验收标准

- [ ] 权限复核后可恢复本地正文；重连不回退同次尝试的较新文字；撤权清空，旧连接不恢复操作权限。

## 执行步骤（Tasks）

- [x] 复用 SQLite 消息检查点和当前轮正文，授权后提前订阅，验证切换、断线和撤权。

## 验收证据

隔离 Host、SQLite、模拟 Provider 和 Chrome：SQLite 尚为 V1 时分页响应为 V2；SSE 延后 1.5 秒时，点击后 48 ms 完成复核并开始连接，226 ms 正文可见，1696 ms 收到实时文字。V3 切走两次再返回、重载均在连接建立前可读。断线后注入同消息 V1 快照，页面仍只有 V3；模拟读取 404 后正文清空。未验证正式 Electron 现场和真实撤权。首次 lint 报异步重赋值，改为单次移交后 pnpm run verify 六项检查与 434 项测试通过。
