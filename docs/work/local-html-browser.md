---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/903
---

# 本机 HTML 用默认浏览器打开

## 验收标准

- [x] Linux 桌面主动点击本机大小报告打开原文件；源码行号、恢复及越界拒绝已核对。
- [ ] Windows、macOS 默认浏览器，成员与历史同名文件及 Web 端人工复核。

## 执行步骤（Tasks）

- [x] 按[方案](../plans/2027-01-02-local-html-browser/PLAN.md)先撤旧，再接线，最后复验。

## 验收证据

Linux 隔离桌面候选（365e68ab8 加本项差量），导入样本回复打开 2,200,135 字节的原 HTML，Edge 加载相邻 SVG，点击后显示 42。手动查看源码仍受独立文本限制。首次并发打包遇迁移目录重建中断，串行重打包成功，pnpm run verify 六项检查和 434 个测试通过。本地截图见 `artifacts/issue-local-html-browser/run/verification.md`。
