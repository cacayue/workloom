---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/868
---

# 避免工作项旧稿恢复后阻塞主仓交付

## 验收标准

- [x] 主仓跟踪 #865，#867 开工预检返回 create。
- [x] 重复核对已收录旧稿不回写；独有改动仍受门禁保护。

## 执行步骤（Tasks）

- [x] 仓外保留旧稿，核对里程碑内容，快进主仓。
- [x] 在交付手册明确建单位置、恢复判据和收尾检查，不改变门禁。

## 验收证据

原稿与 e7bf42fe1 逐字节一致。主仓快进至 bed38f9e5 后状态干净，#867 的 start --dry-run 返回 fix/issue-867-project-git-adoption。
再次核对仓外原稿，只有 #865 绑定行存在差异，主仓仍干净。既有 flow-and-delivery 测试 only cleans merged 通过，脏主仓仍触发 DIRTY_MAIN。
