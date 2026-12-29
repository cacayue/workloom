# 设计：图片与文本附件及消息流受控白名单图片渲染（m1.4-attachments-v1）

## 目标与不变量

1. **禁止 base64 内嵌命令体（ADR 0011）**：所有图片与大文本附件一律先走独立 HTTP 二进制流上传，oRPC `launch` / `send` / `queue.edit` 仅传 `AttachmentRef[]` 引用，并纳入命令幂等指纹。
2. **禁止落盘至 OS `/tmp`**：全部附件持久化保存在既有 `stateDir/attachments`（`ProviderHost.attachmentsDir`），防止机器重启或 `systemd-tmpfiles` 清场导致历史消息裂图或 Codex 历史回放失效。
3. **零 SQLite 新表、零正文双写（ADR 0007）**：采用 T3 Code 文件名前缀状态机表达未绑定/已绑定归属；用户消息历史附件元数据复用已有 `thread_inputs.attachments_json` 投影至 `ThreadSnapshot`。
4. **安全与协议底线**：上传端强制路径安全与体积校验、原子 `.part` 写盘防半截文件与路径穿越；图片走魔数校验，通用文件不卡死 MIME 白名单（支持 PDF/文档/代码/压缩包等各种本地文件）；Markdown 图片渲染放行 Host 同源附件、绑定工作区相对路径安全栅格图及 `https://` 公网图片（`referrerPolicy="no-referrer"`），仅拦截 `file://`、`javascript:` 等危险协议。

## 架构与模块边界

- **`packages/contracts`**：
  - 扩展 `attachmentRefSchema`：`{ id, kind: "image" | "file", source?: "pasted-text", name, mimeType, sizeBytes, sha256 }`；
  - 放开 `sendCommandBodySchema` / `launchThreadBodySchema` / `queueAction` 的纯附件校验（`prompt.trim().length > 0 || (attachments?.length ?? 0) > 0`），并统一导出上限常量：图片 ≤ 10 MiB（单条图片总计 ≤ 80 MiB）、通用文件 ≤ 50 MiB、单条消息最多 100 个附件。
- **`packages/provider-core`**：
  - 定义 `ResolvedProviderAttachment`（`id, kind, source?, name, mimeType, sizeBytes, absPath`），扩展 `ProviderTurnInput` 与 `ProviderSteerInput` 的可选 `attachments?: readonly ResolvedProviderAttachment[]`。
- **`apps/server`**：
  - **存储与生命周期（`runtime/attachment-store.ts`）**：封装安全文件名校验（保留安全扩展名或回退 `.bin`）、`.part` 原子写入、`pending-<uuid>.<ext>` → `<threadSegment>-<uuid>.<ext>` claim 复制、每 15 分钟懒扫（清理 >24h `pending-*` 与 >1h `.part`）及失去所有者线程的绑定文件清理。
  - **HTTP 通道（`transport/http/`）**：挂载原生 `node:http` 流式上传/下载/删除路由与工作区安全栅格图代理路由，复用既有 Host 鉴权。
  - **运行与队列（`runtime/` & `persistence/runtime/`）**：在 `launch`、`send`、`queue.edit` 执行 claim 与上限校验；dispatch / steer 前解析 `ResolvedProviderAttachment[]`；`thread-read-store` 将 `thread_inputs.attachments_json` 投影到 `ThreadSnapshot` 用户消息上。
  - **Codex 适配（`providers/codex/codex-adapter.ts`）**：`turn/start` 与 `turn/steer` 的 `input[]` 将 `image` 映射为 `{ type: "localImage", path }`，将 `file`（含 PDF、文档、代码、`pasted-text`）在发给模型的文本后追加本机路径引用 `[Attached file "<name>" is saved at: <absPath>]`，让本机 Codex 按需读取（不污染 `thread_inputs.prompt` 原文）。
- **`apps/desktop`**：
  - **UI 组件层（S2 签字）**：`AttachmentTray`（挂入 `tiptap-composer.tsx` 既有 `attachmentTray` 插槽）、图片灯箱、`pasted-text` 只读全文弹层、用户消息附件区、受控白名单 Markdown `img` 渲染器。
  - **状态与接线层（S3）**：`draft-store.ts` 持久化未发送 `pending` 附件并放开 `draftHasUserContent` 纯附件判定；接入粘贴/拖拽/选图与 ≥ 32 KiB 粘贴；队列编辑复用主 Composer `AttachmentTray` 同时支持移除已有附件与新增附件。

## 开发前检查

详见同包 [PLAN.md#开发前检查](PLAN.md#开发前检查)。

## 接口契约与状态机

### 1. HTTP 端点契约

| 端点 | 请求 | 响应 / 约束 |
| --- | --- | --- |
| `POST /api/attachments` | 原始二进制流；Headers：`Content-Type`、`X-Attachment-Kind: image \| pasted-text`、`X-Attachment-Name`（URL 编码） | 流式写 `.part` 并校验魔数、单件上限、计算 `sha256`，原子 rename 为 `pending-<uuid>.<ext>`，返回 `201` + `AttachmentRef` JSON；超限/格式错立即中止并删 `.part` 返回 `400/413/415` |
| `GET /api/attachments/:id/content` | 仅允许合法 `attachmentId`（拒绝 `/`、`..`） | 返回文件流 + 准确 `Content-Type` + `Cache-Control: private, max-age=31536000, immutable` + `X-Content-Type-Options: nosniff` |
| `DELETE /api/attachments/:id` | 仅限 `pending-*` 前缀 | 删除未绑定文件返回 `204`；若已绑定到线程返回 `409` 拒绝删除 |
| `GET /api/threads/:threadId/workspace-image?path=<rel>` | 当前线程绑定 Project / Worktree 内的相对路径 | `realpath` 校验不越出工作区根目录且魔数/后缀为安全栅格图（PNG/JPEG/WebP/GIF），越界或非法返回 `400/403/404` |

### 2. 附件文件生命周期状态机

```text
[Uploading] --写 .part 完成并校验通过--> [Pending: pending-<uuid>.<ext>]
   |-- 超限/中断/失败 --> 删除 .part
   |-- >1h 残留 --------> 懒扫删除 .part

[Pending] --用户点 × 移除--> DELETE 删除文件
[Pending] --未绑定 >24h----> 懒扫删除文件
[Pending] --launch/send/queue.edit--> claim 复制为 [Bound: <threadSegment>-<uuid>.<ext>]
   (保留 pending 源供失败重试，随后由 24h 懒扫回收)

[Bound] --Thread 删除--> 按 <threadSegment>-* 前缀级联删除
```

### 3. 前端状态矩阵

| 区域 | 状态 | 入口 / 触发 | 行为与预期 |
| --- | --- | --- | --- |
| **Composer `AttachmentTray`** | `empty` | 无附件 | `AnimatedHeight` 收起至 0px |
| | `uploading` | 贴图 / 拖拽 / 选图 / ≥32 KiB 粘贴 | 展示进度/骨架态，主发送按钮禁用，允许点 `×` 中止 |
| | `ready` | 上传成功 | 图片缩略图（点开灯箱）+ `pasted-text` 卡片（点开全文弹层），点 `×` 调 `DELETE` |
| | `error` | 超限 / 非法类型 / 失败 | 明确提示错误并提供重试/移除，不阻塞其他有效附件 |
| **Queue 编辑态** | `editing-queue` | 点击队列项编辑 | 主 Composer 顶部 `AttachmentTray` 加载已有附件，支持移除与新增；保存 claim 新增项，取消释放新增 `pending` |
| **消息流气泡** | `attachments-present` | 乐观上屏 / 刷新历史 | 图片缩略图网格（点开灯箱，失败显示占位）+ `pasted-text` 胶囊（点开全文弹层） |
| **Markdown `img`** | `allowed-local` / `blocked-external` / `broken` | Assistant 回复含 `![alt](src)` | 同源附件与绑定工作区栅格图正常展示；公网外链不发起请求并降级为安全链接提示；缺失显示破图占位 |

## 长期真值提炼目标

S1–S3 全部验收合入后：
- 更新 [docs/roadmap.json](../../../roadmap.json) 中 `m1.4-attachments-v1` 的 `issues`（`[221, 222, 223, 224]`）与 `maturity`；
- 按需将稳定的附件 HTTP 协议与白名单图片安全契约提炼回 `docs/architecture/02-runtime-and-providers.md` 与 `docs/architecture/03-workbench-and-tools.md`，随后在主仓执行 `pnpm run plan:archive 221`。
