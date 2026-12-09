---
type: dev-plan
issue: 221
milestone: M1.4
track: foundation
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: []
created_at: 2026-12-03
updated_at: 2026-12-04
---

# #221 M1.4 图片与文本附件及消息流受控白名单图片渲染（m1.4-attachments-v1）

## 目标边界与授权

- **绑定 Issue**：父 Issue [#221](https://github.com/cacayue/workloom/issues/221)，子切片 [#222](https://github.com/cacayue/workloom/issues/222)（S1 后端基建）、[#223](https://github.com/cacayue/workloom/issues/223)（S2 UI 签字稿）、[#224](https://github.com/cacayue/workloom/issues/224)（S3 前端接线），归属 `M1.4` 能力槽 `m1.4-attachments-v1`。
- **范围**：本地桌面端对齐 ChatGPT / T3 的通用附件模型——**图片**（PNG/JPEG/WebP/GIF ≤ 10 MiB）与**任意文件**（PDF、文档、代码、压缩包、音视频及 ≥ 32 KiB 粘贴自动生成的 `source: "pasted-text"` 文本文件，单件 ≤ 50 MiB，单条消息 ≤ 100 个）；原生 HTTP 二进制两阶段上传、T3 风格 `stateDir/attachments` 零新表存储与 Claim 生命周期；Codex 图片走 `localImage`、通用文件（含 PDF 与大粘贴文本）附本机绝对路径供模型按需读取；纯附件发送、Queue 编辑附件（移除+新增）、历史回显投影；消息流放开 Host 附件、工作区相对路径图片与 `https://` 公网图片渲染（仅拦危险协议）。
- **非目标**：公网 Web 多租户隔离与对象存储；多机分片断点续传；队列条内窄小行内附件编辑。
- **授权状态**：已获人工批准方案、创建父子 Issue 并落盘计划包；后续代码实施、写测试、提交与推送须按切片另行确认授权。

## 设计与分析索引

- [design.md](design.md)（架构边界、HTTP 两阶段协议、Claim 状态机、前端状态矩阵与安全白名单）
- 架构基线：[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)、[ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md)、[ADR 0018](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)
- 上游衔接：[Issue #218 Tiptap Composer 设计](../../active/2026-12-03-issue-218-tiptap-composer/design.md)（已预留 `attachmentTray`、`onPasteFiles`、`onLongTextPaste` 与 `AnimatedHeight`）

## 开发前检查

1. **模块归属与过载适配**：
   - 附件路径安全、文件名状态机与懒扫清理收敛在服务端独立模块 `apps/server/src/runtime/attachment-store.ts`，不堆入 `http-server.ts` 或 `runtime-store.ts`；
   - HTTP 上传/读取/删除与工作区安全栅格图代理独立成路由模块挂载到 `apps/server/src/transport/http/http-server.ts`；
   - 桌面端附件预览条、灯箱、全文弹层与白名单 Markdown 图片渲染器拆为独立组件，通过既有 `tiptap-composer.tsx` 插槽与 `conversation-stream.tsx` 接入。
2. **实现四选一**：沿用既有持久化 `stateDir/attachments` 与 `thread_inputs.attachments_json`，**复用 + 扩展**既有 `attachmentRefSchema` 与 `ProviderSessionRuntime` 契约，不新建 SQLite 表、不引入 `multipart` 第三方解析依赖。
3. **互斥阶段非法转换**：上传中禁止发送（防竞态）；`DELETE /api/attachments/:id` 仅允许删除 `pending-*` 未绑定附件，拒绝删除已 claim 的线程附件；`launch`/`send`/`queue.edit` 拒绝引用不存在、跨线程或已超限的附件 ID。
4. **旧入口退役**：S3 接线完成受控白名单 `img` 渲染器后，同切片移除 `conversation-stream.tsx` 中 `disallowedElements={["img"]}` 硬禁配置，不保留双轨开关。

## 实施步骤

1. **S1 · 后端基建（[#222](https://github.com/cacayue/workloom/issues/222)，`blockedBy: None`）**
   - 扩展 `packages/contracts` `attachmentRefSchema` 与纯附件发送校验；
   - 实现 `stateDir/attachments` 的 `.part` 原子写盘、`pending-*` → `<threadSegment>-*` claim、24h/1h 懒扫与删线程清理；
   - 挂载 `POST /api/attachments`、`GET /api/attachments/:id/content`、`DELETE /api/attachments/:id` 与工作区栅格图读取端点；
   - 扩展 `ProviderTurnInput` / `ProviderSteerInput` 与 `codex-adapter.ts`（图片 `localImage`、`pasted-text` 运行时独立 `text` item 展开），补齐 `queue.edit` claim 与 `ThreadSnapshot` 历史投影；
   - 验证：`pnpm run check && pnpm test` + 实机端点/Codex 透传核验。
2. **S2 · 前端 UI 签字稿（[#223](https://github.com/cacayue/workloom/issues/223)，`blockedBy: None`，可与 S1 并行）**
   - 按 `workloom-ui-design` 交付 `AttachmentTray`、图片灯箱、`pasted-text` 全文弹层、消息气泡附件、白名单/外链降级 Markdown 图片的同构 TSX 与 Storybook Story；
   - 停在人工 UI 签字闸门，获签字后解除 S3 阻塞。
3. **S3 · 桌面端全链路接线与收口（[#224](https://github.com/cacayue/workloom/issues/224)，`blockedBy: #222, #223`）**
   - 复用 S2 已签字 TSX 接入 `tiptap-composer` 粘贴/拖拽/选图、≥ 32 KiB 粘贴、`draft-store` 持久化与纯附件发送；
   - 队列编辑复用主 Composer `AttachmentTray` 支持移除已有附件 + 新增附件；
   - 接入 `conversation-stream` 用户消息附件与受控白名单图片渲染，更新 `docs/roadmap.json` 并完成桌面端 4A 验收。

## 验收与坐标

- **规划基线**：`milestone/m1.4` @ `cdde7f0a`（2026-12-03）
- **验证命令**：日常内环 `pnpm run check:fast`；跨包/切片收口 `pnpm run check && pnpm test`；桌面端固定走 4A（静态检查、Storybook 签字、离屏观测、实页验收），未经明确授权不新增/修改测试文件。
- **未决事项**：无（Q1–Q8 已全部锁定）。
