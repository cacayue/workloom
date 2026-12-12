---
milestone: M1.5
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/286
---

# 修复三轮架构审计识别的 P1 缺陷与高 ROI 去重项

## 验收标准

- [x] 修复后端运行时、持久化、Codex 协议与工作区 P1 缺陷（列表批量读、`auto` 插话失败退回队列、`queued`/`dispatching` 取消、`provider-processes/` 损坏自愈、`withWriteTx` 防覆盖原异常、Codex RPC 全方法分级超时与 MCP `error` 保真/截断、`createIsolation` `realpath` 与容错回滚、`baseGitEnv` 去重）
- [x] 修复桌面端索引流与交互 P1 缺陷（索引坏帧受控重连与 `decodeSseFrame` 共享纯解码、`refresh(force)` 与换 Run `live.snapshot` 暂存、`OutcomeUnknown` 显式放弃、长对话按 `run.id` 切片与 `\r\n` 归一化、`DiffReview` 稳定 `key` 与失败不自动重刷、`ThreadFind` 首次定位停止劫持滚动、设置跨项目状态门控、`SafeMarkdownImage` 外链按需加载）
- [x] 通过 `gemini-4-hydrogen` 反过度防御与架构质量审查并完成修正
- [x] 在不新增/修改测试文件的前提下，全量通过 `pnpm run check && pnpm test`，并由 `codex/gpt-6.2-sol` 完成实机联调与 4A 验证

## 执行步骤（Tasks）

- [x] 由 `codex/gpt-6.2-astra` 实施聚焦 P1 零破坏修复与高 ROI 去重
- [x] 由 `antigravity/gemini-4-hydrogen` 审查是否过度防御、是否高质量超额达标并提出修正意见
- [x] 完成审查意见修正，运行 `pnpm run check:fast && pnpm test`（245/245）并提交代码
- [x] 由 `codex/gpt-6.2-sol` 启动真实 Host + Desktop 完成实机验证并回填证据

## 验收证据

- 静态与全量测试：`pnpm run check:fast`（`conventions`, `oxlint`, `desktop/server typecheck`, `check:knip`, `vitest related`）与 `pnpm test`（29/29 测试文件，245/245 用例）全绿，零测试文件修改。
- 生产构建与 Storybook 构建：`pnpm run build` 与 `pnpm storybook:build` 均退出 0。
- 真实 Host 实机验收（`codex/gpt-6.2-sol`，隔离 `WORKLOOM_HOME`）：预埋截断 `broken.json` 自动隔离为 `broken.json.corrupt` 并清除过期 `.ready`，`/healthz` 返回 `200`；`GET /api/{settings,providers,projects,threads}`、`GET /api/threads/stream`（首帧 `threads.snapshot`）、`POST /api/projects`、`git-overview` 与 `branches` 全部 `200`。
- 桌面端 4A 实页与外链图片验收（`codex/gpt-6.2-sol`）：无头实页加载真实项目 `QA 286` 并切换设置「工作区 → 已归档 → 活跃项目」0 报错；`workbench-attachments--ready` 外链 HTTPS 图片默认显示点击占位不外发请求。
- 实机回归闭环：根据 `codex/gpt-6.2-sol` 反馈定位并修复 `thread-index.ts` 对 `EventSource.CLOSED` 的判断（改用实例引用 `stream !== source`），重跑 `pnpm storybook:build && pnpm ui:verify` 后 `streaming-timeline` 与 `grouped-sidebar` 恢复 16/16 全绿。
- 交付合入：[PR #287](https://github.com/cacayue/workloom/pull/287)（`e5b1d10b`）已合入 `milestone/m1.5`。
