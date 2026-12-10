# 本机回环 CSRF、渲染外泄、路径守卫与 SQLite 事务演进

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D1（HTTP 传输）、D3（SQLite 持久化）、D5（工作区文件）、D7（Markdown 渲染）、D9（治理脚本）
> **状态**：工程经验与自检清单（非新增门禁；具体代码改造另走独立实施）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 回环服务对空请求体 `POST` 跳过 `Content-Type: application/json` 校验，且允许 `localhost:<任意端口>` 的 `Origin`；
- Markdown 图片渲染直接放行任意 `https://` URL，导致 AI 输出中的外链图片在展示时自动发 GET 请求；
- 文件安全守卫在特定分支跳过前置路径范围检查，先 `realpath` 再判越界，造成 `404` vs `403` 存在性探测差异；
- SQLite 事务封装的 `catch` 块无条件执行 `ROLLBACK`，掩盖底层已自动回滚的原始异常；
- 新增表查询筛选 `event_type`/`status` 但索引仅覆盖主键，或修改持久化 JSON 字段时未考虑历史行反序列化兼容。

## 2. 已证实原因与源码证据

### 2.1 回环跨端口空体 `POST` CSRF 缺口（P1）
- **源码定位**：[write-guard.ts](../../../apps/server/src/transport/http/write-guard.ts)（约 L4–L11、L19–L31）、[thread-contract.ts](../../../packages/contracts/src/runtime/thread-contract.ts)（约 L103、L128、L167–L173）、[projects-contract.ts](../../../packages/contracts/src/workspace/projects-contract.ts)（约 L39、L56、L58）。
- **机制事实**：`localhost:<other>` 向 `localhost:3775` 发请求时，浏览器发 `Sec-Fetch-Site: same-site`（非 `cross-site`），通过 `L24`；`isLoopbackOrigin` 放行任意端口通过 `L26`；空体 `POST` 使 `hasBody === false` 跳过 `L29` 的 `application/json` 检查。恶意本地其他端口网页可发无预检简单 `POST` 触发 `archive`/`settle`/`cancelRun`/`overwriteDefaults` 等写操作。

### 2.2 `SafeMarkdownImage` 自动外发任意 `https://` 图片（P1）
- **源码定位**：[safe-markdown-image.tsx](../../../apps/desktop/src/features/thread/safe-markdown-image.tsx)（约 L12–L13）。
- **机制事实**：直接放行 `https://` 并渲染 `<img>`，浏览器加载对话时自动向外域发 GET 请求；Prompt Injection 可借 URL 查询串静默外传上下文（与 `StaticHtmlPreview` 的 `img-src data:` CSP 策略不一致）。

### 2.3 工作区图片路径守卫存在性探测与未透传中止信号（P2）
- **源码定位**：[workspace-file-guard.ts](../../../apps/server/src/runtime/workspace-file-guard.ts)（约 L18–L23）、[attachments.ts](../../../apps/server/src/transport/http/attachments.ts)（约 L25、L58、L63）、[http-server.ts](../../../apps/server/src/transport/http/http-server.ts)（约 L41–L42、L54–L55）、[attachment-store.ts](../../../apps/server/src/runtime/attachment-store.ts)（约 L77–L85）。
- **机制事实**：`openWorkspaceFile` 在 `image === true` 时跳过逻辑路径前置 `inside` 检查，先 `realpath` 导致越界不存在路径返回 `404` 而存在路径返回 `403`；文件流与上传循环未绑定 `controller.signal`；图片头校验在写完整个临时文件后才执行。

### 2.4 SQLite `ROLLBACK` 异常掩盖、索引缺口与历史 JSON 演进盲区（P1）
- **源码定位**：[sqlite.ts](../../../apps/server/src/persistence/sqlite.ts)（约 L17–L44）、[schema.ts](../../../apps/server/src/persistence/runtime/schema.ts)（约 L83–L168）、[thread-read-store.ts](../../../apps/server/src/persistence/runtime/thread-read-store.ts)（约 L83–L84、L99–L101）、[thread-events.ts](../../../apps/server/src/persistence/runtime/thread-events.ts)（约 L10–L12）。
- **机制事实**：
  1. `withWriteTx`/`withReadTx` 在 `catch` 中无条件 `db.exec("ROLLBACK")`，若 SQLite 已自动回滚会抛出 `cannot rollback - no transaction is active` 覆盖原始异常；
  2. `thread_events` 仅建 `(thread_id, seq)` 主键，按 `event_type`/`run_id` 投影需扫线程全量历史；`runs` 缺活跃状态局部索引；`thread_events` 与 `command_receipts` 无归档清理策略；
  3. 持久化 JSON 字段无 `schemaVersion`，而 `changes()` 对历史 `payloadJson` 执行严格 Zod `.parse()`，未来契约演进若未做兼容迁移会触发回放报错死循环。

### 2.5 治理脚本缓存键全局耦合（P2）
- **源码定位**：[packages-and-arch.mts](../../../scripts/conventions/packages-and-arch.mts)（约 L133–L137、L236）、[delivery.mts](../../../scripts/delivery.mts)（约 L133–L135）、[flow-context.mts](../../../scripts/flow-context.mts)（约 L135）。
- **机制事实**：`styleContext` 将所有 `.tsx` 哈希混入单文件 `fileDiagnostics` 缓存键，改任一 `.tsx` 导致全仓缓存失效；`delivery.mts` 未防御主仓 detached HEAD；`flow-context.mts` 漏收集 `src/` 下 `.json`/`.sql` 夹具变更。

## 3. 推荐零破坏改法

1. **封堵回环跨端口空体 CSRF**：对所有非文件上传写操作强制校验自定义头（如 `X-Workloom-Client: 1`）或即使空体 `POST` 也强制要求 `Content-Type: application/json`，触发浏览器 CORS preflight 并借服务端无宽松 CORS 头直接阻断跨端口写入。
2. **Markdown 外链图片默认按需加载**：本地 `/api/attachments/...` 与工作区相对路径直出；外部 `https://` 图片默认渲染“点击加载外部图片”占位控件。
3. **统一前置边界检查与流式中止**：`openWorkspaceFile` 移除 `if (!image)` 例外，始终先逻辑边界检查再 `realpath`；透传 `AbortSignal` 至 `pipeline`；上传流读满 12 字节头立即校验 `rasterMime`。
4. **SQLite 事务与演进防线**：`ROLLBACK` 前检查 `db.isTransaction` 并用 `try/catch` 保护原始异常；补建 `thread_events(thread_id, event_type, run_id, seq)` 与活跃 `runs` 局部索引；在 `verify-sqlite-migration.mts` 纳入历史 JSON 回放兼容校验。
5. **治理脚本缓存拆分**：`styleContext` 仅依赖 `DESIGN.md` 或共享 token，不再混入全量 `.tsx` 哈希。

## 4. 验证与后续自检清单

- **验收**：Server/Core 跑 `pnpm run check:fast && pnpm test`（覆盖跨端口空体 `POST` 返回 `403`、`/workspace-image` 越界返回 `403`、`withWriteTx` 保留原始异常）；Desktop 跑 4A 核验外部 `https://` 图片默认不发网络请求。
- [ ] 新增无请求体 `POST`/`DELETE` 路由时，是否强制了非简单请求头（自定义头或 `application/json`）？
- [ ] 前端渲染来自模型或仓库的 Markdown/HTML 时，是否阻断了零点击自动外发请求？
- [ ] 文件路径守卫是否在任何 `fs`/`realpath` 调用之前就拒绝了逻辑越界路径？
- [ ] SQLite 事务回滚是否防异常掩盖？改动库内 JSON 结构时是否验证了旧行回放兼容？
