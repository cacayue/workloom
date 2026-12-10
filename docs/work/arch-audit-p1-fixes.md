---
milestone: M1.5
feature: bugfix
status: open
ref: https://github.com/cacayue/workloom/issues/286
---

# 修复三轮架构审计识别的 P1 缺陷与高 ROI 去重项

## 验收标准

- [ ] 修复后端运行时、持久化、Codex 协议与工作区 P1 缺陷（列表批量读、`auto` 插话失败退回队列、`queued`/`dispatching` 取消、`provider-processes/` 损坏自愈、`withWriteTx` 防覆盖原异常、Codex RPC 全方法分级超时与 MCP `error` 保真/截断、`createIsolation` `realpath` 与容错回滚、`baseGitEnv` 去重）
- [ ] 修复桌面端索引流与交互 P1 缺陷（索引坏帧受控重连与 `decodeSseFrame` 共享纯解码、`refresh(force)` 与换 Run `live.snapshot` 暂存、`OutcomeUnknown` 显式放弃、长对话按 `run.id` 切片与 `\r\n` 归一化、`DiffReview` 稳定 `key` 与失败不自动重刷、`ThreadFind` 首次定位停止劫持滚动、设置跨项目状态门控、`SafeMarkdownImage` 外链按需加载）
- [ ] 通过 `gemini-4-hydrogen` 反过度防御与架构质量审查并完成修正
- [ ] 在不新增/修改测试文件的前提下，全量通过 `pnpm run check && pnpm test`，并由 `codex/gpt-6.2-sol` 完成实机联调与 4A 验证

## 执行步骤（Tasks）

- [x] 由 `codex/gpt-6.2-astra` 实施聚焦 P1 零破坏修复与高 ROI 去重
- [x] 由 `antigravity/gemini-4-hydrogen` 审查是否过度防御、是否高质量超额达标并提出修正意见
- [x] 完成审查意见修正，运行 `pnpm run check:fast && pnpm test`（245/245）并提交代码
- [ ] 由 `codex/gpt-6.2-sol` 启动真实 Host + Desktop 完成实机验证并回填证据

## 验收证据
