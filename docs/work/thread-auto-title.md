---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/659
---

# 新会话自动短标题 · 本地编号 2026122701

## 方案

普通新会话首发立即显示 deriveThreadTitle 摘录。Host 在首发落库后独立调用所选 Codex，临时只读、结构化提炼首条文本的主题与目标，保留关键编号，中文建议 8–16 字、英文 3–8 词。复用事件读回，不加设置或可见子会话。

## 验收标准

- [ ] 正常发送不等待标题；仅调用一次，不跨账号或 Provider，不传项目、附件或工具权限。失败、空结果、不支持保留摘录。
- [ ] 重放、后续消息、历史及委派标题不触发生成。手动同名也优先，删除或清理后迟到结果失效。
- [ ] 标题持久化不改变排序，草稿与会话单行省略、悬停可读完整标题。

## 执行步骤（Tasks）

- [x] 接入首发事务、Codex 受限生成和事件回写，允许手动同名保存。
- [ ] 独立实机验收：从新会话发送，核对侧栏、标题和重启读回；另核同名保存、清理、回放、失败与不支持的 Provider。

## 验收证据

基线 055afe3e。pnpm run check 六项通过（75.5 秒）。首发事务只在新增时标记，提交后按 firstContext.selection 取同一实例。仅发送文本片段（最多 4096 个 UTF-16 码元），限时 30 秒。回写核对输入 ID、原文、摘录和删除状态，保留 updatedAt。草稿和会话已有 truncate 与 title。

首轮 pnpm test：427 通过、9 失败。首发标记已移出回执，保持与重放一致；默认 /tmp 下存在 .git 标记，非 Git 工作区触发 Runtime:WorktreeUnavailable。改用独立无 Git 祖先的 TMPDIR 后，原套件 43 文件、436 测试通过（13.28 秒）。真实账号生成质量与竞态留独立实机验收。
