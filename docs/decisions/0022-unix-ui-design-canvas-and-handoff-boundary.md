# ADR 0022：UI 设计画布与工程开发按 Unix 单一职责解耦，以设计交接包为唯一管道

日期：2026-12-10。状态：已接受（目标架构，尚未实现）。
批准来源：用户于 2026-12-10 设计讨论中最终拍板（`DIRECT_FIX` 文档轨道，未单建 Issue；实施时另行立项）。预研背景见 [本地 UI 设计工作台预研专题](../refs/2026-12-09-local-ui-design-workbench/README.md)，正式规则以本文和 [10 UI 设计画布](../architecture/10-ui-design-canvas.md) 为准。

## 与既有决定的关系

| 决定 | 关系 | 范围 |
| --- | --- | --- |
| [ADR 0005](0005-code-as-canvas.md) | **supersedes**（部分取代） | 取代其目标架构中的设计编辑器形态：画布直连目标仓库生产代码、「原型 \| 画廊 \| 实页」三源实时切换、嵌入式生产 DOM Inspector、右侧 CVA 属性条的 AST 静态属性直写，以及在画布内以 DesignLinter 作「转入研发」门禁。 |
| [ADR 0005](0005-code-as-canvas.md) | **amends**（修订） | 保留「不引入矢量节点树」「0→1 用可抛弃 HTML 草案探索」「`DESIGN.md` 进入设计上下文」；把「目标仓库是唯一事实来源」收窄为**生产代码**的唯一事实来源，已签字的设计基准由 `design-handoff/` 交接包承载。DesignLinter 从画布门禁移回开发侧的项目检查。 |
| [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md) | **保留并对齐** | 已接受并已合入，继续作为 Workloom 自身开发与验收侧的现行基线：单一 `ui-design/DESIGN.md` 编译令牌、C15–C18 静态护栏（现行仓库约定检查已扩展为 C14–C19）、离线同构 Storybook、`pnpm ui:inspect`。本文回应其重议条件：**不**在画布与源码之间建立 AST 双向同步。 |
| [ADR 0012](0012-desktop-verification-without-test-suite.md) | **保留** | `apps/desktop` 固定走 4A、不设自动化断言套件。画布的 PNG 对比属于设计审阅材料，不是断言套件，也不替代 4A 实页验收。 |
| [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) | 一致 | 沙盒 `postMessage` 复用 Zod Schema 校验选区载荷，但不走 oRPC 传输。 |
| [ADR 0004](0004-optional-plugin-composition.md) | 一致 | 回嵌 Workloom 后仍属可选的 UI/UX 工作台，未启用时不出现画布入口。 |

ADR 0005 与 ADR 0015 的历史正文不改写；冲突处以本文为准。

## 背景：原目标为何过重

ADR 0005 及原[设计编辑器边界](../architecture/03-workbench-and-tools.md#设计编辑器边界)让一张画布同时承担 UI 设计和工程开发。按 Workloom React 19、Vue 2/3、Avalonia AXAML、WPF XAML 四类目标栈推演，这种耦合有五处无法收敛：

1. **运行时耦合**：画布要启动目标项目的 Dev Server、Storybook 或 .NET 编译，设计迭代的速度和稳定性受生产构建链牵制。
2. **探针按框架分叉**：组件感知 Inspector 依赖开发态 source map、`code-inspector-plugin`、`bippy` 一类 React 专属探针；Vue 需另一套，XAML 栈根本没有 DOM。
3. **AST 直写的适用面窄**：CVA 属性条只对 JSX/TSX 静态属性可靠；动态表达式、Vue 模板与 XAML 绑定都只能退回只读，维护成本却全额存在。
4. **两份真相风险**：画布内直写生产源码、Agent 也写同一源码，需要额外的写租约与 AST 补丁互斥。
5. **安全面放大**：嵌入式生产页面要注入脚本、绑定 checkout 与端口，消息桥承载的上下文超出设计所需。

[Onlook v2](../../Reference/catalog/design-frontend/onlook/README.md) 主动放弃 v1 的样式面板 AST 双向写回，可作为同类工程的旁证。

## 决定

### D1：三段式 Unix 解耦

| 段 | 名称 | 唯一职责 | 不做什么 |
| --- | --- | --- | --- |
| 工具 1 | 纯 UI 设计画布 `design-studio` | UI 设计、多方案对比、Stitch 式框选批注改稿、视觉对照 | 不读写业务源码，不启动生产构建、Storybook 或 .NET 编译 |
| 管道 | 设计交接包 `design-handoff/<feature>/` | 以 Git 友好的纯文本与静态图承载已签字的设计基准 | 不是第二份生产代码，不随实现持续双向同步 |
| 工具 2 | 开发侧转换中间件与参考层 | 按目标栈把交接包落地为真实代码与资源 | 不内嵌在画布中，不反向改写交接包 |

三段之间只通过文件交换；任一段可单独替换。

### D2：画布只识别两种技术栈中立原语

1. **HTML + CSS 隔离沙盒画板**：用于 0→1 与 1→N 设计探索，改稿刷新在亚秒级。
2. **静态 PNG 对比画板**（可选）：贴入任意生产栈跑出的真机截图（如 Workloom `pnpm ui:inspect`、Vue、Avalonia、WPF），与设计稿并排，复用同一套框选输出 `review-diff.md`，收敛最后约 10% 的还原偏差。截图由目标栈自行产出，画布不接触其运行时。

风格靠**只读注入**而非运行时耦合：仅向沙盒注入 `DESIGN.md`、`tokens.css` 与语义组件角色清单。

### D3：交接包契约

`design-handoff/<feature>/` 包含：`spec.md`（信息架构、区块层级、交互状态矩阵、审阅决策日志）、`tokens.json`（语义视觉令牌）、`screens/*.html`（签字的 HTML/CSS 视觉与空间基准，带 `data-role` / `data-slot` 语义标记）、`screens/*.layers.json`（由独立无 AI 确定性过滤器 `html-to-layers` 经 `playwright-core` 渲染求值并去噪蒸馏出的精简图层树：带 `L1` / `L1.1` 防漏编号、精确几何盒与核心计算样式，优先回映语义令牌名）、`previews/*.png`（锁定视口与主题的像素基准），可选 `review-diff.md` 与红框裁剪图。字段、蒸馏规则与生命周期见[交接包契约](../architecture/10-ui-design-canvas.md#管道design-handoff-交接包契约)。

`html-to-layers` 同时作为独立 Unix 命令行过滤器运行：除供画布签字导出调用外，外部既成 HTML 原型亦可不经过画布直接经同一过滤器产出 `screens/*.layers.json` 与 `previews/*.png` 进入交接管道。

交接包是**单次冻结的设计输入**：开发落地后，生产源码与同构 Story 成为事实来源；后续改版产出新的交接包版本，不回写旧包。它不复活已退役的单体 `ui-design/workloom.html`。

### D4：开发侧按栈插拔，Workloom 基线不变

- **确定性 Token 转换（非 AI）**：`tokens.json` 映射为目标栈资产——Vue 的 CSS Variables 或 SCSS 变量，Avalonia / WPF 的 `ResourceDictionary`（`Color`、`SolidColorBrush`、`Thickness`）。Workloom 自身的落点是 `ui-design/DESIGN.md` 的 `yaml design-tokens` 块，经 `pnpm tokens:sync` 生成 `tokens.css` 并由 `pnpm tokens:check` 校验，不绕过 ADR 0015 直写 `tokens.css`。
- **按栈 Skill 与分治施工规程**：交接包交给目标仓库的开发 Agent，配合各栈薄参考层（Workloom：Storybook `componentsManifest`、`components/ui`、双语 `t(...)`；Vue：项目组件库；Avalonia / WPF：`UserControl` 白名单、`Grid` / `DockPanel` 布局降维与 MVVM 绑定），严格遵循四步闭环施工——① 先按 `layers.json` 顶层节点搭骨架与映射令牌 → ② 按图层分支逐块落地组件 → ③ 对照 `L1` / `L1.1` 编号清单逐项核漏（防丢图标、徽章、空态与分隔线）→ ④ 开发侧先跑渲染观测（如 `pnpm ui:inspect` 或目标端截屏）对照 `previews/*.png` 自检首轮偏差，剩余细节再交 PNG 对比画板收口。
- **Workloom 验收闭环**：交接包经开发侧 Skill 流入同构 Story 与 4A 验收；DesignLinter（Workloom 即 desktop 静态护栏 C14–C19 与 `tokens:check`）作为开发侧项目检查运行。

### D5：技术栈与排除项

- **复用本仓既有栈**：React 19、Vite 8、Tailwind v4、`@base-ui/react`、Zustand、Zod、`lucide-react`、`playwright-core`（扩边红框裁剪与锁定视口基准截图）。
- **最小新增**：`@xyflow/react` v12（MIT；无限画板、多 Artboard、`<NodeResizer>`、MiniMap）、本地 HTTP/SSE 服务（`hono` 或 `@orpc/server` 二选一）、`chokidar`、可插拔 CLI Agent Runner（`execa` 或 Node 24 原生 `spawn`，驱动 Codex / Pi）。新增依赖须为 MIT 或 Apache-2.0，版本在实施 Issue 锁定。
- **排除**：`.fig` / `.pen` 矢量节点树与 Skia / CanvasKit（防 OOM 与 CJK 字体内存泄漏）；`tldraw`（商业水印许可）；`agentation`（PolyForm Shield）；Onlook 的 Electron 外壳、StyleX 与 Central Icons（非 Apache-2.0）。**画布中彻底移除**生产源码 AST 直写、`code-inspector-plugin`、`bippy`、`@jridgewell/trace-mapping` 与各框架运行时探针或截帧代理。

### D6：交互与工程护栏

- **画布三态**：画布态（默认 / `Space`，iframe 覆透明护盾平移缩放）、审阅态（单击位移 `<4px` 读取 `data-slot` / DOM 路径；拖拽 `>=4px` 在 Artboard 外壳上绘制归一化 `[0,1]` 框选并编号 `#1..#N`）、交互态（`I` 键穿透操作沙盒页面）。
- **历史三层**：L1 `N=2` 热对比（Current vs Previous）、L2 `spec.md` 决策日志、L3 Git 提交。
- **并发**：同一画板连续框选合并为一个 `AnnotationBundle`，交单个 CLI Agent 回合统一修改；只有相互独立的 0→1 方案草图允许并发。
- **沙盒与消息桥**：独立来源的 `sandbox iframe` + 严格 CSP，不携带 Host 凭据；`postMessage` 校验 `event.source === boundIframe.contentWindow`、`sessionNonce`、Zod Schema 与大小上限，不以 `origin === "null"` 放行；消息只传选区数据，不承载 Host 命令。
- **CLI Agent 写入范围**：仅设计目录内的 HTML / CSS 与 `spec.md`，不访问目标仓库源码。
- **单缝回嵌**：前端只依赖 `StudioHostAdapter` 接口。独立运行注入 `LocalHttpStudioAdapter`；嵌入 Workloom `[对话 | 画布]` 布局时注入 `WorkloomThreadStudioAdapter`，接 ThreadStore 与 Tiptap `@Node` 胶囊，画布前端不重写。

## 真实备选对比

| 维度 | A：原 ADR 0005 目标（三源 + 生产 Inspector + AST 直写） | B：矢量节点树画布（`.fig` / `.pen`、Penpot、open-pencil 类） | C：商业画布 SDK（`tldraw` 等）+ 生产探针 | D：维持现状（仅 Storybook + `ui:inspect`，无设计画布） | 选定：三段式解耦（本文） |
| --- | --- | --- | --- | --- | --- |
| 跨栈适用 | 仅 React 静态属性可靠；Vue 降级，XAML 不可用 | 栈中立，但需二次翻译为组件 | 同 A | 仅 Workloom 自身 | HTML / PNG 两原语栈中立，按栈插拔中间件 |
| 迭代速度 | 受 Dev Server / Storybook / 编译牵制 | 快，但大文件易 OOM | 同 A | 无 0→1 探索面 | 沙盒亚秒级刷新，与生产构建无关 |
| 维护面 | 探针、source map、AST 补丁与写租约全额维护 | 矢量引擎与字体内存治理 | 许可约束 + 探针维护 | 最小 | 画布 + 交接包 Schema + 各栈转换脚本 |
| 许可与安全 | 嵌入生产页面，消息桥面大 | 视实现而定 | 商业水印或受限许可 | 无新增面 | 全量 MIT / Apache-2.0；沙盒只传选区 |
| 与 ADR 0015 / 0012 | 需新增 AST 同步，触发 0015 重议 | 违背「不引入矢量节点树」 | 同 A | 完全一致 | 完全保留，经交接包衔接 |

## 理由

设计与开发的变化频率、失败模式和技术栈都不同，合在一张画布里只能取最窄交集。按 Unix「一个工具做好一件事、以文本为通用接口」拆分后：画布只需理解 HTML、CSS 和 PNG，开发侧各栈的复杂度留在各自的转换脚本与 Skill 中；交接包是纯文本加静态图，可评审、可 Diff、可交给任意开发 Agent。Workloom 已合入的 ADR 0015 / ADR 0012 恰好覆盖开发与验收侧，无需推翻。

## 代价

- 设计与实现之间多一次显式交接；还原偏差靠 PNG 对比与 `review-diff.md` 闭环，不能在画布内一键改生产代码。
- 需维护交接包 Schema 与每个目标栈的转换脚本、薄参考层；新增栈要补适配。
- HTML 沙盒只是视觉与空间基准，不能证明目标栈的真实交互、无障碍或性能，仍须在开发侧 4A 或目标栈自身流程中验收。
- 新增 `@xyflow/react`、本地服务与 CLI Runner 的依赖与安全面需在实施时审计。

## 重议条件

- 某目标栈连续出现交接包无法表达的布局或状态，且偏差无法用 `review-diff.md` 收敛时，重议交接包 Schema 或为该栈补参考层，不回退到画布直写生产代码。
- `@xyflow/react` 在多画板或大尺寸沙盒下出现无法局部解决的性能问题时，重议画布容器选型。
- 若确有画布内直接修改生产代码的强需求，须另立 ADR，并证明能跨栈一致、不引入第二份可写真相。

## 落地与验证

本文只确定边界，尚无实现。分阶段路线、模块边界、契约与验收场景见 [10 UI 设计画布](../architecture/10-ui-design-canvas.md)；Workloom 侧的回嵌与验收视图见[设计编辑器边界](../architecture/03-workbench-and-tools.md#设计编辑器边界)。实施时另建工作项，接受决定、实现交付与运行验收分别引用证据。
