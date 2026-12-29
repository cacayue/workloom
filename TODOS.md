# 延迟事项

仅记录当前里程碑范围外的 P2/P3 延伸项与小债，不替代 GitHub Issue 合同。原 `M1.2` 下的项目/Worktree 槽位与运行取消条目已正式转入 [#54](https://github.com/cacayue/workloom/issues/54)、[#55](https://github.com/cacayue/workloom/issues/55)、[#56](https://github.com/cacayue/workloom/issues/56)；原 SSE 实时推送条目已随 [#76](https://github.com/cacayue/workloom/issues/76) 落地。以下远期方向来自 [#5](https://github.com/cacayue/workloom/issues/5) 与 [#92](https://github.com/cacayue/workloom/issues/92)（M1.4 非目标裁切）。

| 归属 | 延伸方向 |
| --- | --- |
| M1.5（已纳入，待拆票） | Pi 原生驱动（`m1.5-pi-driver`）与工作台基础工具（`m1.5-workbench-tools`，底部终端/文件结果入口） |
| M1.5 / M2 前候选（安全网与时间线回溯） | 回合自动 Git Checkpoint、Turn Diff 核对面板、Edit from here / Revert & Rollback（纯对话回退 vs 连文件回滚）、Context Merge Back（对话分支 `forkFromRun` 已随 `#251` 落地）、会话内一键新建 Worktree Handoff |
| M2–M4 合建候选（批注与伴生工作台回流） | AI 回复划词引用批注（`Cite in composer`，基础划词引用已随 `#251` 落地）、Diff 行级评注回流当前草稿、线程内 Git/PR/Issue 伴生操作与 `runOnWorktreeCreate` Project Scripts、后台阻塞明细卡与 Worktree 准备失败现场恢复 |
| P2/P3 按需捡入（多媒体与高频阅读效率） | 语音输入（`Mod+Shift+D`）、图片发送前涂鸦标注与截屏飞入、视频附件转码、表格一键复制 PNG、旁路子聊（`/side`·`/btw`）与 `/goal`、`TimelineMinimap` / Zen 模式 / Snooze 与失焦原生通知（线程内 `⌘F` 检索已随 `#251` 落地）、专用 `SecretRequestCard`（接入需凭据 MCP/工具时按需单补）；对话流延后富内容：KaTeX 数学公式排版、音视频/录屏播放器、PDF/Office/Notebook 内联文档预览、PlantUML 与 JSON 声明式数据图表（M1.4 `m1.4-stream-ergonomics` 已预留扩展插槽） |
| TBD（待讨论里程碑，已登记 `docs/milestones/TBD.md`） | 全局命令面板（`⌘K`，聚合对话/项目/快捷动作并预留知识库与待办扩展口）；原“双栏设置弹窗升级”已升级并入 M1.5 `m1.5-settings-page-refactor` |
| Governance 残余风险（[#119](https://github.com/cacayue/workloom/issues/119)） | 保留在 `.agents/skills/` 活跃目录的 5 个上游 Skill（`to-spec`、`to-tickets`、`diagnosing-bugs`、`correct`、`research`）仍自带越权写盘、建单或改测试的原文指令；当前由 `workloom-guide` 与根 `AGENTS.md` 红线兜底，护栏头自动注入引擎留作次选（仅在红线失灵或同步冲突复发时再启用） |
| 桌面对话流技术债（[#119](https://github.com/cacayue/workloom/issues/119) 延后） | `apps/desktop/src/features/thread/use-thread-stream.ts` 畸形 SSE 帧的低噪声诊断（替代静默 `return`）；`apps/desktop/src/features/thread/conversation-stream.tsx` 历史与流消息合并逻辑提取独立纯函数并优化复杂度（避开 M1.4 高返工期，按需随流式体验切片一并收敛） |
