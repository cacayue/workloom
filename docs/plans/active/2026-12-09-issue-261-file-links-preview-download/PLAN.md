---
type: dev-plan
issue: 261
milestone: M1.5
track: flow
status: active
code_status: in-progress
verify_status: pending-e2e
prs: []
created_at: 2026-12-09
updated_at: 2026-12-09
---

# #261 M1.5 对话文件链接全协议解析、行内代码跳转、图片预览与受控下载闭环

## 目标边界与授权

- **绑定 Issue**：[#261](https://github.com/cacayue/workloom/issues/261)
- **范围**：打通 `apps/server` Provider 指令约定、受控只读流式下载与 `apps/desktop` 链接解析、行内代码 Chip 点击、Inspector 图片预览与下载入口四层闭环。
- **不包含**：不突破当前线程工作区根目录只读守卫（历史 `sandbox:/mnt/data/...` 在右侧工作面明确展示 `OUT_OF_SCOPE` + 复制路径，而非静默退化）；不引入 Electron/Tauri 本地外壳；不放宽 HTML 预览的 `sandbox="allow-scripts"`。
- **写入与测试授权**：
  - 计划已确认，在指定 worktree 实施与验证；由主代理审阅。
  - 测试边界：`apps/server` 解析与下载边界改动已获用户明确授权补充 Vitest 单元测试；`apps/desktop` 按 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 不写自动化测试套件，固定走 4A（静态检查、同构 Story、离屏观测与实页验收）。

## 设计与分析索引

- [根因分析与对标](analysis.md)：本次 `sandbox:/mnt/data/...` 断链证据、Workloom 10+ 处边界漏洞及 T3 Code / Codeg 源码对标。
- [详细设计与契约](design.md)：四层改动设计、下载端点契约、链接解析规则、4A 与单测验收矩阵。

## 开发前检查

1. **归属与过载检查**：
   - 链接清洗与分类归属 `apps/desktop/src/features/inspector/lib/link-classify.ts`（当前 45 行），新增解析规则与位置拆分留在该模块，不向 `message-markdown.tsx` 扩散。
   - 受控只读下载归属 `apps/server/src/transport/http/workspace-files.ts`（当前 42 行），复用 `apps/server/src/runtime/workspace-file-guard.ts`（当前 37 行）的 `openWorkspaceFile`，不新建第二套路径守卫。
   - Provider 指令注入归属 `apps/server/src/providers/codex/codex-adapter.ts`（`thread/start` 与 `thread/resume` 调用点），不改上游生成 schema。
   - 以上涉及文件均未超过 400 行，无过载文件新增职责问题。
2. **实现选择**：**扩展现有模块**。复用 `openWorkspaceFile`、`serveWorkspaceFile`、`FileLinkChip`、`InlineFileChip` 与 `/api/threads/:id/workspace-image`，参考本地 `Reference/agent-runtimes/t3code` 与 `codeg` 补齐缺失规则，不引入新第三方依赖。
3. **多阶段状态**：Inspector 文件内容加载仅涉及既有 `loading | ready | error`（图片分支跳过 JSON 拉取，直接使用受控图片 URL 渲染，无新增非法状态转换）。
4. **旧入口退役**：
   - 替换 `link-classify.ts` 仅支持单行 `(?:#L|:)([1-9]\d*)$` 的旧正则与丢弃 `sandbox:`/`file://localhost` 的旧分支；同切片直接替换，不留旧分支。
   - 替换 `MessageMarkdown` 未传 `onOpen` 的 `InlineFileChip` 调用；同切片直接补齐。

## 实施步骤

1. **阶段 1（`apps/server` 源头指令与受控下载）**：
   - 在 `codex-adapter.ts` 的 `thread/start` / `thread/resume` 注入轻量 `developerInstructions`（工作区相对/绝对路径引用与产物落点约定）。
   - 在 `workspace-files.ts` 新增 `GET /api/threads/:threadId/workspace-file/download?path=...`（复用 `openWorkspaceFile`，50 MiB 上限，`Content-Disposition: attachment`），并在 `http-server.ts` 挂接。
   - 补充 `apps/server` Vitest 单元测试（正常流式下载、中文文件名、路径穿越/符号链接逃逸、超 50 MiB、非文件、`developerInstructions` 透传）。
   - 检查：`pnpm --filter @workloom/server test && pnpm run check:fast`。
2. **阶段 2（`apps/desktop` 链接解析与行内代码跳转）**：
   - 升级 `link-classify.ts` 支持 `sandbox:/...`、`file://localhost/...`、`?query`、`:line:col` / `:start-end` / `#L10-L20` / `#L10C5` / `#line=10` 及先切 `#`/`?` 再解码。
   - `inspector-links.tsx` 区分可预览与下载型文件，消除 `unsupported` 静默黑字退化。
   - `message-markdown.tsx` 给 `InlineFileChip` 接入 `onOpen`，并在 `inline-file-chip.tsx` 补安全路径启发式识别（过程折叠态可用）。
3. **阶段 3（`apps/desktop` 图片预览与下载入口 + 4A 验收）**：
   - `types.ts` 补充下载型文件分类；`thread-inspector-surface.tsx` 与 `inspector-tab-views.tsx` 补齐 `image` 预览视图（复用 `/workspace-image`）并在 `BINARY` / `TOO_LARGE` 错误卡提供「下载文件」按钮。
   - `safe-markdown-image.tsx` 放宽路径校验（支持中文、`./`、`file://`）。
   - 补齐 Storybook 同构 Story 并执行 4A 验收（`pnpm run check:fast`、Story、离屏观测、实页验收）与收口 L2（`pnpm run check && pnpm test`）。

## 验收与坐标

- **工作树**：`.worktrees/file-links-preview-download`
- **分支 / 基线**：`fix/issue-261-file-links-preview-download` @ `84f13144`（`milestone/m1.5`）
- **实施**：Codex 新建与恢复线程共用工作区指令；普通文件、图片与下载使用不同入口。为遵守 C11，路径分类从 Inspector 移入桌面公共库，thread 和 Inspector 共用。
- **服务端**：指定过滤器 `@workloom/server` 匹配 0 个项目；实际运行 `pnpm --filter server test`，19 个文件、118 项通过。新增下载用例检查原始字节、中文响应头、越界、符号链接、超限及缺失文件。
- **全仓**：`pnpm run check && pnpm test` 完成，25 个测试文件、200 项通过。
- **离屏**：两个新增 Story 已渲染。折叠态行内路径是按钮，范围和行列链接显示起始行；图片标签实际显示中文路径对应的 SVG。截图和可访问性树在 `.local/issue261/`。
- **交互读回**：在深色主题分别切换二进制与超限标签，中英文可访问性树均出现对应的「下载文件」或「Download file」链接；两个场景均无横向溢出、控制台或页面错误。
- **待人工实页**：在绑定真实工作区的线程中展开和折叠消息，打开源码验证滚动行号；打开工作区图片和历史越界链接；点击下载型 Chip 和错误卡下载按钮，核对浏览器保存的中文文件名与内容。
