# 10 UI 设计画布与设计交接管道

**目标架构（Later · [Canvas-Collab](../milestones/Later-Canvas-Collab.md) · 尚未实现）。** 当前仓库没有 `tools/design-studio/` 目录、对应依赖或运行入口；下文的目录、接口、字段与命令均为远期目标契约，版本、许可与 Schema 在实际立项 Issue 中锁定。

**三条硬边界**：
1. **归属 Later，不阻塞当前里程碑**：M1.7–M1.9 的 UI 设计与交付继续使用现行 [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md)（`DESIGN.md` + 同构 Story 人工签字）与 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)（4A 实页验收），不等待画布落地。
2. **单次冻结交接**：画布签字导出的 `design-handoff/<feature>/` 是单向冻结设计输入，开发落地后以生产源码与同构 Story 为准，不做双向同步，不复活已退役单体 HTML。
3. **人工 UI 签字不可替代**：画布导出签字 ≠ 开发验收通过；PNG 对比与 `review-diff.md` 仅辅助最后 10% 收敛，不自动放行，不得替代同构 Story 人工签字与 4A 实页验收。

决定依据：[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)（部分取代并修订 [ADR 0005](../decisions/0005-code-as-canvas.md) 的设计编辑器形态，保留 ADR 0015 与 ADR 0012）。预研背景见[本地 UI 设计工作台预研专题](../refs/2026-12-09-local-ui-design-workbench/README.md)，正式规则以本文为准。
[返回总览](README.md) · [Later Canvas-Collab](../milestones/Later-Canvas-Collab.md)。

## 设计目标与边界

按 Unix「一个工具做好一件事、以文本为通用接口」拆分 UI 设计与工程开发：

- **画布只做设计**：0→1 方案探索、1→N 多方案对比、框选批注改稿和真机截图对照。画布不读写业务源码，不启动目标项目的 Dev Server、Storybook 或 .NET 编译。
- **交接只用文件**：已签字的设计基准以 `design-handoff/<feature>/` 的纯文本与静态图交出，可评审、可 Diff、可交给任意开发 Agent。
- **开发侧按栈插拔**：Token 转换与结构落地留在各目标栈的脚本与 Skill 中，画布不感知 React、Vue 或 XAML。

原 ADR 0005 方案为何收敛不了（运行时耦合、探针按框架分叉、AST 直写适用面窄、两份真相、安全面放大），见 [ADR 0022 背景](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#背景原目标为何过重)。

## 三段式管道

冻结包只固定设计与开发之间的输入，不是[普通工具](03-workbench-and-tools.md#工具结果契约)的必经步骤，也不为一般文件写入增加审批。视觉规范与签字见 [UI 入口](../../ui-design/README.md)。

![设计交接三段式管道：纯设计画布 design-studio、单次冻结 design-handoff 交接包、开发侧按栈转换与人工签字/4A 验收](diagrams/design-handoff-pipeline.png)

[放大 SVG](diagrams/design-handoff-pipeline.svg) · [Mermaid 源](diagrams/design-handoff-pipeline.mmd) · [核心图示总览](diagrams/index.html)

```mermaid
flowchart LR
  subgraph T1["工具 1 · design-studio（纯设计画布 · Later）"]
    direction TB
    DM["只读注入<br/>DESIGN.md · tokens.css · 组件角色清单"]
    HB["HTML + CSS 沙盒画板<br/>0→1 / 1→N"]
    PB["PNG 对比画板（可选）<br/>真机截图并排"]
    AG["CLI Agent Runner<br/>单回合 AnnotationBundle"]
    DM --> HB
    HB <--> AG
  end
  subgraph P["管道 · design-handoff/&lt;feature&gt;/（单次冻结）"]
    direction TB
    S["spec.md（含签字元信息）"]
    TK["tokens.json"]
    SC["screens/*.html"]
    LY["screens/*.layers.json<br/>（html-to-layers 0-Token 蒸馏）"]
    PV["previews/*.png"]
    RD["review-diff.md（可选）"]
  end
  subgraph T2["工具 2 · 开发侧转换中间件与人工签字/验收"]
    direction TB
    TT["确定性 Token 转换脚本"]
    SK["按栈 Skill 与组件参考映射"]
    ACC["Workloom：同构 Story 人工签字 → 接线 → 4A 验收"]
    TT --> SK --> ACC
  end
  HB -- "设计签字导出（单次冻结）" --> P
  PB -- "框选偏差" --> RD
  P --> T2
  ACC -. "目标栈自行产出截图（仅辅助收敛）" .-> PB
```

| 段 | 输入 | 输出 | 唯一职责 | 明确不做 |
| --- | --- | --- | --- | --- |
| 工具 1 `design-studio` | 需求描述、`DESIGN.md`、`tokens.css`、组件角色清单、可选真机截图 | 设计工作区内的 HTML/CSS 画板、`spec.md` 决策日志、`review-diff.md` | 设计、对比、批注改稿、视觉对照 | 不读写业务源码；不嵌入生产页面或框架探针；不做交付门禁 |
| 管道 `design-handoff/<feature>/` | 签字时刻的画板与决策 | 见[交接包契约](#管道design-handoff-交接包契约) | 承载已签字的设计基准 | 不是第二份生产代码；不随实现双向同步 |
| 工具 2 开发侧中间件 | 交接包 | 目标栈代码、令牌资产与验收证据 | 按栈落地并验收 | 不内嵌在画布中；不反向改写交接包 |

三段只通过文件交换。替换任一段（例如换一个画布实现、给新栈补一套转换脚本）不要求改动另两段。最后约 10% 的还原偏差走右侧虚线回路：目标栈自己跑出截图，贴回 PNG 对比画板，框选生成 `review-diff.md`，再交回开发侧修正。

## 工具 1：design-studio 模块边界

### 目录与职责

目标路径为仓库根下的独立工具模块 `tools/design-studio/`。该目录与 `tools/` 顶层目前都不存在；落地时须同步[目录职责](../handbook/repository-layout.md)、`pnpm-workspace.yaml` 与依赖方向检查（C7 / C22），不得让 `apps/desktop`、`apps/server` 或 `packages/contracts` 反向依赖它。

```text
tools/design-studio/
  protocol/        Zod Schema：AnnotationBundle、沙盒消息、交接包清单、layers.json 蒸馏 Schema、StudioHostAdapter 载荷
  html-to-layers/  独立无 AI Unix CLI 过滤器（基于 playwright-core）：HTML -> 精简 layers.json + previews/*.png
  client/          画布前端：@xyflow/react 画板、三态交互、批注面板、N=2 对比视图
  server/          本地 HTTP/SSE 服务：设计工作区读写、chokidar 监听、CLI Agent Runner、调用 html-to-layers 导出与截图
```

| 子模块 | 拥有 | 依赖方向 | 不拥有 |
| --- | --- | --- | --- |
| `protocol` | 浏览器安全、无副作用的 Schema 与类型 | 仅 `zod` | 传输实现、UI 元数据、Host 契约 |
| `html-to-layers` | 无状态 CLI 过滤器：渲染求值、节点剪枝、图层编号与锁定视口截屏 | `protocol` + `playwright-core` | 模型调用、画布状态、目标仓库源码 |
| `client` | 画布状态（Zustand）、交互、沙盒宿主与消息桥校验 | `protocol` + 注入的 `StudioHostAdapter` | 文件系统、进程、凭据 |
| `server` | 设计工作区、文件监听、Agent 回合、导出、调用 `html-to-layers` | `protocol` + `html-to-layers` | 目标仓库源码、Workloom Host 状态库 |

### 单缝回嵌：`StudioHostAdapter`

`client` 只依赖一个接口，不直接调用 HTTP、SSE 或 Workloom Host。下面是职责示意，方法名与签名在 Phase 1 实施时锁定：

```ts
interface StudioHostAdapter {
  readonly kind: 'local-http' | 'workloom-thread'
  readBoard(boardId: string): Promise<BoardSnapshot>          // 画板 HTML/CSS 引用与 Current/Previous 两版
  subscribe(feature: string, onEvent: (e: StudioEvent) => void): () => void  // 文件变更、回合状态
  submitAnnotations(bundle: AnnotationBundle): Promise<TurnReceipt>          // 交单个 CLI Agent 回合
  cancelTurn(turnId: string): Promise<void>
  importScreenshot(boardId: string, png: Blob): Promise<ScreenshotRef>       // PNG 对比画板
  exportHandoff(feature: string): Promise<HandoffManifest>                   // 签字导出
}
```

| 实现 | 运行形态 | 回合与上下文来源 | 批注去向 |
| --- | --- | --- | --- |
| `LocalHttpStudioAdapter` | 独立运行（Phase 1–3）：`server` 在回环地址提供 HTTP + SSE，浏览器直接打开画布 | `server` 内的可插拔 CLI Agent Runner（Codex / Pi） | 批注面板与 `spec.md` 决策日志 |
| `WorkloomThreadStudioAdapter` | 嵌入 Workloom `[对话 \| 画布]` 布局（M4 回嵌） | Workloom Host 的 Thread / Run；回合走现有输入队列与 Provider | Tiptap `@Node` 选区胶囊进入下方 Composer 草稿，经 ThreadStore 发送 |

回嵌只替换适配器，画布前端不重写。嵌入后仍属 [ADR 0004](../decisions/0004-optional-plugin-composition.md) 的可选 UI/UX 工作台：未启用时不出现画布入口；回合、权限与审计沿用 Host 现有契约，画布不另建执行通道。回嵌态的顶栏布局切换、`画布态 / 审阅态 / 交互态` 控件与视觉规范与 [DESIGN.md §5.3](../../ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench) 双向对齐，本文仅维护系统架构边界与交接管道契约。

## 技术栈选型

技术方向随 [ADR 0022 D5](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d5技术栈与排除项)；具体包版本在实施 Issue 锁定，新增依赖须为 MIT 或 Apache-2.0。

| 类别 | 选择 | 用途与边界 |
| --- | --- | --- |
| 复用本仓栈 | React 19、Vite 8、Tailwind v4、`@base-ui/react`、Zustand、Zod、`lucide-react` | 画布外壳、控件、状态与 Schema；与 [01 技术栈](01-technology-stack.md#前端技术栈)同源，不另引顶层组件库 |
| 复用本仓栈 | `playwright-core`（根 `package.json` 已有） | 驱动独立 `html-to-layers` 过滤器产出 `screens/*.layers.json` 与 `previews/*.png`；`review-diff.md` 的扩边红框裁剪 |
| 新增 | `@xyflow/react` v12（MIT） | 无限画板、多 Artboard、`<NodeResizer>`、MiniMap；只做容器，不做矢量编辑 |
| 新增 | 本地 HTTP/SSE 服务（`hono` 或 `@orpc/server` 二选一） | `LocalHttpStudioAdapter` 的服务端，只监听回环地址 |
| 新增 | `chokidar` | 监听设计工作区文件，Agent 写盘后推送画板刷新 |
| 新增 | 可插拔 CLI Agent Runner（`execa` 或 Node 24 原生 `spawn`） | 驱动 Codex / Pi 执行单个批注回合；写入范围见[安全与隔离护栏](#安全与隔离护栏) |

借鉴而不引入：

| 参考 | 借鉴点 | 不引入 |
| --- | --- | --- |
| [OpenDesign](../../Reference/catalog/design-frontend/open-design/README.md)（Apache-2.0） | 预览内框选评论与锚定浮窗（本地源码 `apps/web/src/components/BoardComposerPopover.tsx`）、设计系统驱动的对话生成、单数据根目录隔离契约（`OD_DATA_DIR`）与 `mocks/` PATH-overlay 替身 CLI 离线回放机制（用于 `server` 零 API Key 冒烟） | Next.js 应用壳、Electron / Sidecar 分发壳、SQLite 第二套会话系统、多媒体（音视频 / HyperFrames）与内置海量模板/技能运行时 |
| [Onlook v2](../../Reference/catalog/design-frontend/onlook/README.md)（源码 Apache-2.0） | 基于 React Flow 的 `CanvasDoc` / `CanvasNode` 画布模型；设计草稿（Artifact）放在 checkout 之外、独立来源无存储无网络；指针拾取与离屏选区标记用 `requestAnimationFrame` 合帧防抖（本地源码 `apps/studio/src/renderer/src/canvas/frame/useFramePicker.ts`、`OffscreenSelectionMarks.tsx`） | Electron 外壳、StyleX、Central Icons 与品牌素材（非 Apache-2.0）；v1 的样式面板 AST 回写 |
| [Stitch](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/) | 多方案并排、框选区域对话改稿 | 不假定可嵌入闭源实现 |

### 与参考项目的核心流程差异及 2/8 提炼边界

本地 `Reference/` 同时收录了两个不同技术栈的 OpenPencil（Rust 版 [openpencil](../../Reference/catalog/standalone/openpencil/README.md) 与 TypeScript/CanvasKit 版 [open-pencil](../../Reference/catalog/design-frontend/open-pencil/README.md)）以及 [OpenDesign](../../Reference/catalog/design-frontend/open-design/README.md)。三者与 `design-studio` 的核心流程差异决定了本仓只做**按点借鉴**，不整体搬运其运行时：

| 维度 | OpenPencil (Rust) & Open-Pencil (TS) | OpenDesign | `design-studio`（本仓目标架构） |
| --- | --- | --- | --- |
| 设计媒介 | `.op` / `.fig` / `.pen` 矢量节点树 + 自研 Skia / CanvasKit 与 Taffy 布局引擎 | 浏览器原生 HTML/CSS Artifact + 多媒体产物 | 隔离 `sandbox iframe`（HTML + CSS）+ 静态 PNG 对比画板 |
| 编辑交互 | 自由图形绘制、属性面板与矢量节点编辑 | 单项目对话驱动 + 预览内框选评论 | 画布三态（画布态 / 审阅态 / 交互态），不做矢量编辑 |
| Agent 调度 | MCP 读写矢量节点树或 Codegen 二次翻译 | 独立 Daemon + SQLite 会话库 + 多 CLI Agent + 技能库 | `AnnotationBundle` 单回合合并 + `baseRevision` 防脏写；无独立会话库，M4 经 `StudioHostAdapter` 复用 Workloom Host Thread |
| 历史与状态 | 完整撤销栈 / 二进制文档 / 协同协议 | SQLite + `RUNTIME_DATA_DIR` 托管项目与产物 | 低内存三层历史（L1 `N=2` 热对比 / L2 `spec.md` / L3 Git） |
| 交接与跨栈还原 | `.fig` / Codegen 导出（需二次翻译为组件） | 面向 Web 预览的 Normal / Live Artifact | 0-Token `html-to-layers` 确定性蒸馏（`layers.json` + `previews/*.png`）+ PNG 对比 `review-diff.md` 收敛跨栈最后 10% |

按 2/8 原则收口本仓技术栈整合边界：
- **不引入两版 OpenPencil 的核心链路**：不引入矢量节点树、Skia / CanvasKit、Taffy WASM 或 Rust 后端，避免二次翻译成本、WASM 资产治理与 CJK 字体/大文件 OOM 风险。
- **不搬运 OpenDesign 的重型产品壳**：不引入其 Next.js、Electron / Sidecar、SQLite 独立会话库与内置海量品牌/技能库，仅提炼其锚定批注浮窗 UX、`OD_DATA_DIR` 单数据根隔离思路及 `mocks/` PATH-overlay 替身 CLI 离线冒烟方法。
- **核心差异化闭环由本仓纯 TS 栈自建**：在 `tools/design-studio/{protocol,html-to-layers,client,server}` 内复用本仓 React 19 + Base UI + Tailwind v4 + `playwright-core`，结合 Onlook v2 的 React Flow 画板与 `rAF` 拾取模式，确保 Phase 1 独立可运行、M4 单缝回嵌。

### 排除项

| 排除 | 原因 |
| --- | --- |
| `.fig` / `.pen` 矢量节点树、Skia / CanvasKit | 需二次翻译为组件；大文件 OOM 与 CJK 字体内存泄漏风险（预研排查见 [01 调研](../refs/2026-12-09-local-ui-design-workbench/01-landscape-and-tooling-audit.md)） |
| `tldraw` | 商业水印许可 |
| `agentation` | PolyForm Shield 许可 |
| Onlook 的 Electron / StyleX / Central Icons | 非 Apache-2.0 部分，且画布不需要桌面外壳 |
| 画布内 0-Token AST 生产源码直写 | 只对 JSX/TSX 静态属性可靠，跨栈不可用，并引入第二个可写者 |
| `code-inspector-plugin`、`bippy`、`@jridgewell/trace-mapping` / SourceMap 解析、各框架运行时探针或截帧代理 | 按框架分叉、依赖开发态构建；画布不接触生产运行时 |

## 画布交互模型

### 两种中立原语

| 原语 | 内容 | 可做的操作 | 来源 |
| --- | --- | --- | --- |
| HTML + CSS 沙盒画板 | 设计工作区内的静态 HTML/CSS，引用注入的 `tokens.css` 变量，带 `data-role` / `data-slot` 语义标记 | 单点拾取、框选批注、交互态试用、Agent 改稿后亚秒级刷新 | CLI Agent 按批注生成或修改 |
| PNG 对比画板（可选） | 任意目标栈跑出的真机截图，与 `previews/*.png` 基准并排 | 只支持框选；输出 `review-diff.md` | 目标栈自行产出（如 Workloom `pnpm ui:inspect`、Vue / Avalonia / WPF 的截图），画布不接触其运行时 |

风格只靠**只读注入**：沙盒只接收 `DESIGN.md`、`tokens.css` 与语义组件角色清单（角色名、可用变体、禁用项），不加载目标项目的组件代码或构建产物。对 Workloom 自身界面，只读注入源即 [ui-design/DESIGN.md](../../ui-design/DESIGN.md) 与经 `pnpm tokens:sync` 编译生成的 `tokens.css`，采用 **Loom Atelier** 双主题契约（`Loom Obsidian` 暗色默认 / `Loom Vellum` 浅色，机器主题键 `'dark' | 'light'`、品牌信号色 `--accent-signal` 与五级光学深度栈，见 [DESIGN.md §2](../../ui-design/DESIGN.md#2-色彩系统color-tokens) 与 [§9](../../ui-design/DESIGN.md#9-设计-token-契约)）。

### 画布三态

| 状态 | 进入方式 | 指针行为 | 产出 |
| --- | --- | --- | --- |
| 画布态 | 默认；按住 `Space` 临时进入 | 每个 Artboard 的 iframe 上覆一层透明护盾，滚轮与拖拽只做平移缩放，不进入页面 | 无 |
| 审阅态 | 工具栏或快捷键切换 | 单击（位移 `<4px`）：外壳把命中坐标发给沙盒内的拾取脚本，返回 `data-slot`、`data-role` 与 DOM 路径；拖拽（位移 `>=4px`）：在 Artboard **外壳**上绘制矩形，换算为相对视口的归一化 `[0,1]` 坐标，依次编号 `#1..#N` | 编号批注，进入当前 `AnnotationBundle` |
| 交互态 | `I` 键切换 | 移除护盾，指针与键盘穿透到沙盒页面，用于试用悬停、展开、表单等交互 | 无；退出后恢复护盾 |

单点拾取与框选二合一：同一套编号与批注面板，只按位移阈值区分。框选绘制在外壳上，因此 PNG 画板与禁用脚本的画板同样可用。护盾与拾取脚本的坐标换算、离屏选区标记统一用 `requestAnimationFrame` 合帧，避免平移缩放时逐事件重排。

### 单回合批注合并护栏

- 同一画板上连续产生的 `#1..#N` 合并为一个 `AnnotationBundle`，用户发送后交给**单个** CLI Agent 回合统一修改；回合运行期间的新批注进入下一个 Bundle，不对同一画板并发启动第二个回合。
- 只有相互独立的 0→1 方案草图允许并发，每个方案使用独立画板目录。
- 发送不等于解决。回合结束后按编号对照 Current 与 Previous，人工把批注标为已解决或退回；退回项可带入下一个 Bundle。

`AnnotationBundle` 的目标字段（Schema 在 `protocol` 中锁定）：

| 字段 | 含义 |
| --- | --- |
| `boardId` / `baseRevision` | 目标画板及批注时看到的版本；Agent 写盘前核对，版本已变则拒绝并提示重新批注 |
| `items[]` | 每项含编号 `#n`、`kind`（`point` \| `region`）、`slot` / `role` / `domPath`（仅 point）、归一化 `rect`（仅 region）、批注文字 |
| `viewport` / `theme` | 批注时的画板视口与主题 |
| `cropRefs[]` | 可选的局部截图引用，由 `server` 用 `playwright-core` 生成 |

### 低内存三层历史

| 层 | 载体 | 作用 | 不做什么 |
| --- | --- | --- | --- |
| L1 热对比 | 每个画板只保留 Current 与 Previous 两版文件（`N=2`） | 并排或切换对比本轮改稿 | 不建内存深拷贝撤销栈，不堆积多副本文件 |
| L2 决策日志 | 设计工作区的 `spec.md`（预研稿称 `ui-spec.md`，正式统一为 `spec.md`） | 每轮记录采纳、退回与理由，签字时随交接包导出 | 不记录逐字操作 |
| L3 版本 | Git 提交 | 关键节点的完整快照与回退 | 画布不自动提交或推送；由用户或开发 Agent 按当前授权提交 |

### 最后 10%：PNG 并排比对与 `review-diff.md`

1. 开发侧落地后，由目标栈在与 `previews/*.png` 相同的视口与主题下产出截图（Workloom 用 `pnpm ui:inspect`）。
2. 截图贴入 PNG 对比画板，与基准并排；在审阅态框选偏差区域。
3. `server` 用 `playwright-core` 对两侧做扩边红框裁剪，写出 `review-diff.md`：每条含编号、区域、基准图引用、实际图引用、期望与偏差说明。
4. `review-diff.md` 交回开发侧修正，下一轮重新截图比对，直到人工确认收敛。

PNG 对比是设计审阅材料，不是断言套件，不凭像素相似度自动通过，也不替代 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 的 4A 实页验收。

## 管道：design-handoff 交接包契约

```text
design-handoff/<feature>/
  spec.md               信息架构、区块层级、交互状态矩阵、组件角色映射、审阅决策日志
  tokens.json           语义视觉令牌
  screens/*.html        签字的 HTML/CSS 视觉与空间基准
  screens/*.layers.json html-to-layers 确定性蒸馏出的计算后图层树与防漏编号清单
  previews/*.png        锁定视口与主题的像素基准
  review-diff.md        可选：最后 10% 偏差清单
  review/*.png          可选：review-diff.md 引用的红框裁剪图
```

| 文件 | 必需 | 内容约束 | 生成方 | 消费方 |
| --- | --- | --- | --- | --- |
| `spec.md` | 是 | Frontmatter 记录 `feature`、交接包版本、签字人与时间、视口与主题清单、所依据的 `DESIGN.md` 修订；正文含信息架构、区块层级、交互状态矩阵（空 / 加载 / 错误 / 确认等）、`data-role` 到语义组件角色的映射与审阅决策日志 | 画布 L2 日志导出，人工签字 | 开发 Agent 的主输入 |
| `tokens.json` | 是 | 只含语义令牌（颜色、间距、圆角、字体、阴影等），不含组件私有值或目标栈语法；格式在 Schema 中锁定 | 画布导出 | 开发侧确定性转换脚本 |
| `screens/*.html` | 是 | 每屏或每个关键状态一份；纯静态 HTML/CSS，通过 CSS 变量引用令牌；带 `data-role` / `data-slot`；不含外部脚本、网络请求或框架代码 | 画布导出 | 视觉与空间基准、`html-to-layers` 输入，不直接复制为生产代码 |
| `screens/*.layers.json` | 是 | 按 `<screen>.<viewport>.<theme>.layers.json`（或单视口 `<screen>.layers.json`）命名；由浏览器真实求值并按蒸馏规则压缩后的图层树，禁止全量 DOM 与 300 项原始 CSS 属性转储 | `html-to-layers` 确定性生成（0 Token） | 开发 Agent 分块施工骨架、精确几何依据与防漏元素核对表 |
| `previews/*.png` | 是 | 按 `<screen>.<viewport>.<theme>.png` 命名，由 `html-to-layers` 同次渲染在锁定视口与主题下生成 | `html-to-layers` 确定性生成 | 人工对照、开发侧自检与 PNG 对比画板的基准 |
| `review-diff.md` + `review/*.png` | 否 | 最后 10% 偏差，结构见上节 | PNG 对比画板 | 开发侧修正 |

### 独立确定性过滤器：`html-to-layers` 与去噪蒸馏契约

为了从根源消除「LLM 肉眼心算 CSS 层叠导致样式跑偏」与「单次上下文过长导致遗漏元素」两类问题，同时避免把画布做重，图层提取独立为无 AI、0 Token 的 Unix 命令行过滤器（`html-to-layers <input.html> --viewport <w>x<h> --theme <dark|light> --out <dir>`）：

1. **强剪枝折叠**：剔除 `display: none`、`visibility: hidden` 与 `0×0` 不可见节点；自动折叠无背景/边框/阴影、无 `data-slot`/`data-role` 且仅含单子元素的纯布局套娃 `<div>`，将单屏图层树压缩在约 2–5 KB，防止 Token 膨胀。
2. **稳定防漏编号**：为每个保留区块与可见叶子节点生成层级顺序 ID（`L1`、`L1.1`、`L1.2`…），直接充当下游开发的施工与逐项核漏清单。
3. **只留有效计算属性**：每个节点仅保留身份（`id`、`role`/`slot`、`tag`、可见 `text` 或图标/媒体占位）、渲染几何（整数 px 的 `box: { x, y, w, h }`，便于 Avalonia / WPF 降维为 `Grid` / `DockPanel`）、布局（`display`、`direction`、`gap`、`padding`、对齐）与核心视觉样式（`bg`、`color`、`font`、`radius`、`border`）。
4. **语义令牌优先**：能反查命中注入 `tokens.css` 变量名的属性直接记录令牌名（如 `var(--bg-surface)`、`var(--bg-elevated)`、`var(--accent-signal)`），仅未命中时回落为计算色值，防止下游被裸 `#RRGGBB` 污染。
5. **兼容外部既成 HTML**：遇到外部直接交付的既有 HTML 原型，无需进入画布重画，直接经 `html-to-layers` 提取 `screens/*.layers.json` 与 `previews/*.png` 即可接入同一套开发侧还原管道。

生命周期：

- 交接包是**单次冻结的设计输入**。签字导出后不再修改；开发落地后，生产源码与同构 Story 成为事实来源。
- 改版产出新版本（`spec.md` 版本号递增），旧版本由 Git 历史保留，不回写旧包，也不追随实现做双向同步。
- 交接包不复活已退役的单体 `ui-design/workloom.html`；Workloom 自身交接包的存放根目录在实施 Issue 中与 [UI 设计规则](../../ui-design/AGENTS.md)一并确定。

## 工具 2：开发侧转换中间件与参考层

交接包交给目标仓库的开发 Agent。Token 转换是确定性脚本（不调用模型）；结构落地由按栈 Skill 配合薄参考层，按**四步闭环规程**执行：

1. **先搭骨架与令牌**：先跑确定性 Token 转换脚本，再按 `screens/*.layers.json` 的顶层区块（`L1 / L2 / L3`）搭出目标栈外层布局容器；
2. **按图层逐块填肉**：逐分支落实子组件，将语义区块映射到目标仓库真实原语或控件（不一次性吞咽整页 HTML 盲写）；
3. **按编号清单核漏**：对照 `layers.json` 的全部可见节点 ID 逐项勾稽，确认无遗漏图标、徽章、空态与分隔线；
4. **开发侧先自检再交人审**：Web 栈先运行 `pnpm ui:inspect`（或目标端浏览器观测）输出实页截图、紧凑 ARIA 树与溢出状态，自行对照 `previews/*.png` 修正首轮明显偏差；剩余最后约 5–10% 主观或跨栈细节（含 Avalonia / WPF 真机截图），再贴回 PNG 对比画板产出 `review-diff.md` 收口。

| 目标栈 | Token 落点（确定性转换） | 结构落地参考层 | 验收 |
| --- | --- | --- | --- |
| Workloom React | `tokens.json` → `ui-design/DESIGN.md` 的 `yaml design-tokens` 块（Loom Atelier `Loom Obsidian / Loom Vellum` 双主题）→ `pnpm tokens:sync` 生成 `tokens.css`，`pnpm tokens:check` 校验；不绕过 ADR 0015 直写 `tokens.css` | Storybook `componentsManifest`、`components/ui` 原语（零原生 `<select>`，统一 Base UI `Select` / `SegmentedControl`）、双语 `t(...)` | [ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 同构 Story + desktop 静态护栏 + [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 4A（`pnpm ui:inspect` 离屏观测与实页验收） |
| Vue 2 / Vue 3 | CSS Variables 或 SCSS 变量 | 项目组件库白名单与既有样式约定 | 项目已有检查与验收流程 |
| Avalonia AXAML | `ResourceDictionary`（`Color`、`SolidColorBrush`、`Thickness`、`CornerRadius`） | `UserControl` 白名单、`Grid` / `DockPanel` 布局降维、MVVM 绑定 | 目标栈自身流程；截图回贴 PNG 对比画板 |
| WPF XAML | `ResourceDictionary`（同上） | 同上 | 同上 |

Workloom 侧的 DesignLinter 就是现行的 desktop 静态护栏：[ADR 0015](../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 原定 C15–C18，现行 [仓库约定检查](../../scripts/conventions/shared.mts) 按 `desktop-accessibility`（C14）与 `desktop-design-tokens-and-stories`（C15–C19）分组，加上 `tokens:check`。它们作为开发侧项目检查运行，不在画布内充当门禁。新增目标栈只需补一套转换脚本和参考层，不改画布与交接包 Schema；若交接包无法表达某栈的布局或状态，按 [ADR 0022 重议条件](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#重议条件)处理。

## 安全与隔离护栏

| 面 | 规则 |
| --- | --- |
| 沙盒 | 每个 HTML 画板用独立来源的 `sandbox iframe`，配严格 CSP（禁外部网络、禁表单提交与顶层导航）；不携带 Host 或 `server` 凭据，不共享画布外壳的存储 |
| 消息桥 | 只接受 `event.source === boundIframe.contentWindow` 的消息，并校验本次绑定的 `sessionNonce`、`protocol` 中的 Zod Schema 与载荷大小上限；**不以 `origin === "null"` 放行**。消息只传选区数据（坐标、`data-slot`、`data-role`、DOM 路径），不承载 Host 命令，不构成工具授权；画板重载或切换后旧绑定失效。与 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 一致：复用 Zod 校验，不走 oRPC 传输 |
| 本地服务 | `server` 只监听回环地址并检查 Host 头与请求来源；不暴露任意文件读写接口，路径限定在设计工作区与导出目录 |
| CLI Agent 写入范围 | 仅设计工作区内的 HTML / CSS 与 `spec.md`；不访问目标仓库源码，不执行目标项目脚本 |
| 版本诚实 | 画布展示的是设计工作区版本，不是代码候选。回嵌 Workloom 后，批注与截图只关联画板版本与交接包版本，**不冒充** [CandidateRef](02-runtime-and-providers.md#候选检查与证据契约)；代码候选与证据仍由开发侧检查记录产生 |

## 分期落地路线

| 阶段 | 交付 | 验收焦点 |
| --- | --- | --- |
| Phase 1 · 独立画布最小闭环 | `protocol` / `client` / `server` 骨架、`LocalHttpStudioAdapter`、HTML 沙盒画板、画布三态、`AnnotationBundle` 单回合改稿、L1 `N=2` 对比与 L2 `spec.md` | 沙盒隔离与消息桥伪造拒绝；批注合并为单回合；Agent 写入不越出设计工作区 |
| Phase 2 · 交接包与 Workloom 落地 | 独立 `html-to-layers` 过滤器、签字导出 `design-handoff/<feature>/`（含 `screens/*.layers.json` 与 `previews/*.png`）、Workloom 侧 `tokens.json` → `DESIGN.md` 转换脚本与按图层施工 Skill | 一个真实 Feature（及一份外部既成 HTML 样本）经 `html-to-layers` 与交接包进入同构 Story 与 4A 验收，`tokens:check` 通过且无漏元素 |
| Phase 3 · 最后 10% 与多栈 | PNG 对比画板、`review-diff.md` 与红框裁剪；Vue / Avalonia / WPF 中至少一个栈的 Token 转换与参考层 | 真机截图偏差可框选、可交回开发侧收敛；新栈不改画布与 Schema |
| M4 回嵌 Workloom | `WorkloomThreadStudioAdapter`：`[对话 \| 画布]` 原位分屏、ThreadStore、Tiptap `@Node` 胶囊、Host 回合与审计 | 画布前端零重写；未启用 UI/UX 工作台时无入口；切换布局与 Thread 不丢草稿、旧选区不串入新对话 |

阶段边界只是目标顺序，实施时按 [ADR 0021](../decisions/0021-arch-driven-local-pm.md) 校准后另建里程碑与工作项；当前方向登记在 [Canvas-Collab](../milestones/Later-Canvas-Collab.md)。

## 实施验收场景

1. 打开恶意 HTML 画板：外部请求被 CSP 拒绝；从其他窗口、错误 `sessionNonce`、超大载荷或 `origin === "null"` 伪造的消息全部被拒；画板重载后旧消息失效。
2. 审阅态单击与拖拽分别产生 point 与 region 批注，编号连续；连续三条批注合并为一个回合发送；回合运行中新增的批注进入下一个 Bundle。
3. Agent 回合尝试写设计工作区之外的路径或执行目标项目脚本，被 Runner 拒绝并留痕。
4. 连续改稿多轮，内存中只保留 Current / Previous 两版；`spec.md` 逐轮记录采纳与退回。
5. 签字导出的交接包含全部必需文件（含 `html-to-layers` 生成的 `screens/*.layers.json` 与 `previews/*.png`），纯套娃包装层已被折叠且优先保留语义令牌名，`screens/*.html` 无外部脚本与网络引用；外部既成 HTML 亦可直接跑同一 CLI 过滤器产出合法图层与基准图；再次改版生成新版本，旧包不被改写。
6. Workloom 一个 Feature：`tokens.json` 经转换写入 `DESIGN.md` 并通过 `tokens:check`；开发 Agent 按 `layers.json` 骨架 → 逐层落地 → 编号核漏 → `pnpm ui:inspect` 自检产出同构 Story，按 4A 完成实页验收。画布内不出现源码写回或 Lint 门禁。
7. `pnpm ui:inspect` 截图贴入 PNG 对比画板，框选两处偏差生成 `review-diff.md` 与裁剪图；修正后再比对，人工确认收敛，不以相似度自动通过。
8. M4 回嵌后切换 `WorkloomThreadStudioAdapter`：画布前端不改代码；选区作为 `@Node` 胶囊进入 Composer 草稿且不自动发送；关闭 UI/UX 工作台后入口消失、历史会话可读。

## 约束与边界（Non-Goals）

- 画布不是 IDE，不修改生产代码，不提供自由拖拽布局引擎或矢量节点编辑。
- 交接包不是持续同步的第二份设计真相；生产代码落地后以源码与同构 Story 为准。
- HTML 沙盒只是视觉与空间基准，不证明目标栈的真实交互、无障碍或性能，这些仍由开发侧验收。
- 首版不做多人实时协同编辑画板；多人协作沿用 [04 协作专题](04-collaboration.md)的后续边界。
- 本文不授权新增依赖或目录；实施时由对应 Issue 锁定版本、许可审计与目录登记。
