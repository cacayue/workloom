# 目标：基于种子 `652v42vc57v2578596bd455` 的 Workloom UI/UX 全局 MECE 重塑方案（Loom Atelier）

## 1. 种子基因推演（Seed `652v42vc57v2578596bd455` → Loom Atelier 美学主权）

种子 `652v42vc57v2578596bd455` 不是外部 ID，而是用于彻底跳出“冷灰仿 Linear / 平板仿 T3 Code”默认收敛点的设计创世起点。将其解构为 5 条相互独立、共同穷尽（MECE）的美学与交互基因，确立 Workloom 专属视觉人格——**「织机暗房 · 精密版画工坊（Loom Atelier）」**：**瑞士光学仪器的亚像素秩序 × 档案版画工坊的温润材质与克制朱砂信号**。

| 种子分段 | 抽象设计维度 | 重塑后的 Workloom 专属定义（具体数值以 `ui-design/DESIGN.md §9` 为唯一真值） |
| --- | --- | --- |
| `652`（基底光学比） | **双主题材质主权** | 废弃 `Orca Dark / T3 Light`，确立原生双主题：**Loom Obsidian（织机曜石 · Dark-first）** 温润玄武岩碳墨基底与 **Loom Vellum（织机棉纸 · Light）** 高克重档案棉纸基底，保留 `localStorage['workloom-theme']` 键值 `'dark' \| 'light'` 零破坏兼容。 |
| `v42`（42° 暖矿色相轴） | **5 级光学深度栈** | 打破纯平死灰：引入顶部 `1px` 镜面微光边（`--border-specular`）、凹槽内衬边（`--border-recessed`）与物理贴地阴影阶梯，形成 `L0 Floor → L1 Workplane → L2 Instrument → L3 Floating Surface → L4 Modal & Scrim` 五层清晰空间秩序。 |
| `vc57`（高对比版式张力） | **Editorial + Precision 双轨字阶** | 解除全站死锁 `11–15px` 的平坦感：操作密区维持精密等宽与 `tabular-nums`；在空态 Hero、领域概览、决策卡主标题与核心指标引入 `--text-display` 与 `--text-heading` 版画层级，仍离线打包 `Inter Variable` + `JetBrains Mono Variable`（零外链）。 |
| `2578596`（同心几何与零破绽原语） | **同心圆角与原语完整性** | 严格执行 $R_{outer} = R_{inner} + P$（`--radius-sm / md / lg / composer` 四档同心阶梯）；全仓零原生 `<select>`，统一采用 Base UI `Select` 与带 `layoutId` 弹性滑块的 `SegmentedControl`；所有阻塞审批/决策/证据卡建立三级视觉权重。 |
| `bd455`（朱砂铜信号与物理手感） | **品牌信号色 + 签名微交互** | 新增克制品牌信号色 **Loom Vermilion（织机朱砂铜 `--accent-signal` / `--accent-signal-soft`）**（深浅双主题均严格满足 C14 `>= 4.5:1`），仅用于品牌锚点、关键待决策脉冲与高优先级焦点微光；在 `100–200ms` 零过冲预算内落地 4 个 Workloom 签名微交互。 |

---

## 2. MECE 五维全局设计架构（无重叠、无遗漏）

本方案将 Workloom 全产品 UI/UX 拆分为 **5 个正交子系统**，杜绝“头痛医头、局部打补丁”：

### 维度 A · 色彩、材质与光学深度系统（Visual & Material System）
- **双主题唯一真值**：所有色值、镜面边、凹槽边、遮罩层与阴影均收敛于 `ui-design/DESIGN.md` 底部 `yaml design-tokens`，由 `pnpm tokens:sync` 编译至 `apps/desktop/src/styles/tokens.css`，强制通过 C14 线性化 sRGB `>= 4.5:1` 校验。
- **五级光学层（Elevation L0–L4）**：
  - `L0 Floor`（`--bg-canvas`）：图标轨、应用底板、侧栏槽底；
  - `L1 Workplane`（`--bg-surface`）：对话主工作区、文档阅读面、右侧 Inspector；
  - `L2 Instrument`（`--bg-elevated` + `--border-hairline` + 顶部 `--border-specular`）：卡片、代码块、Composer 外壳、激活态胶囊；
  - `L3 Floating Surface`（`--bg-elevated` + `--shadow-popover` + `--border-specular`）：模型三栏浮层、右键菜单、命令面板、悬停卡；
  - `L4 Modal & Scrim`（`--overlay` 遮罩 + `L3` 弹窗）：设置页、添加项目面板、窄屏抽屉。
- **侧栏卡片统一语法（终结浅色投影冲突）**：废除浅色选中项发虚的 drop-shadow；统一以 `背景阶跃 + 1px 精细边框/左侧 2px 信号细线` 区分「普通」「选中」「未发送草稿（暖赭石极淡底）」「运行中（铜绿脉冲/流光）」「待决策（朱砂铜锚点）」。

### 维度 B · 空间骨架与响应式布局契约（Spatial Shell & Responsive）
- **统一尺寸真值**：全仓统一为 `44px` 常驻图标轨 + `228px` 可折叠上下文面板（修正 `03-workbench-and-tools.md` 历史残留的 `224px` 漂移）+ `40px` 顶栏上下文面包屑（对话不设多标签）+ `320px–680px`（默认 `400px`）右侧可拖拽 Surface。
- **顶栏减负**：取消顶栏下方占整行的灰字说明横条（如「运行结束或停止后可收尾。」），将其收口为对应按钮禁用态 Tooltip 或顶栏右侧极轻内联状态微标；仅在会话处于「已收尾」或「断连恢复」这类影响全局输入行为的态时，展示带语义色点的紧凑条。
- **右侧 Diff Inspector 空间重构**：默认在右侧面板窄宽（`< 560px`）时将文件树收敛为可一键展开/收起的抽屉或顶部紧凑文件选择器，避免 180px 树与 400px 代码区互相挤压裁切；仅在宽屏展开（`>= 560px`）时并排展示，代码长行末尾加柔和渐隐提示可横向滚动。
- **窄屏（`< 768px`）零穿帮契约**：
  1. 侧栏抽屉必须全高（`inset-y-0`）且配 `--overlay` 遮罩层与 `inert` 锁定背景；
  2. 抽屉/弹窗自动聚焦首个控件时**严禁自动触发 Tooltip**（仅 `pointer` hover 或显式键盘导航后才展示 Tooltip）；
  3. 设置页窄屏顶部 Tab 栏必须支持平滑横向滚动 + 左右边缘渐隐指示，不得硬裁切最后一个 Tab。

### 维度 C · 零破绽基础控件与核心卡片语法（Zero-Defect Primitives & Cards）
- **全仓零原生表单控件**：移除所有原生 `<select>`，在 `components/ui/` 提供基于 `@base-ui/react` 的 `Select` 与带 `MotionMenuHighlight` 滑块的 `SegmentedControl`。
- **阻塞级审批卡（Approval Card）三级决策语法**：
  - 左侧或标题行置朱砂铜/琥珀脉冲锚点 + 清晰操作摘要（动作类型 + 目标资源）；
  - 操作区强制三级权重分层：**主操作**（`允许本次`，`variant="ink"` + `<Kbd>Y</Kbd>`）、**次操作**（`本会话允许`，`variant="outline"` + `<Kbd>A</Kbd>`）、**拒绝/中断**（`拒绝`，`variant="danger"` + `<Kbd>N</Kbd>`）。
- **结构化决策卡 & 验收证据卡（30 秒拍板协议）**：
  - 决策卡：头部（朱砂铜锚点 + 来源元信息）→ 并排双列方案对比（明确差异与代价，告别拥挤灰胶囊）→ 高对比采纳主钮；
  - 验收证据卡：头部（铜绿/琥珀核验状态）→ 紧凑证据矩阵（单测 / Design Lint / 截图 / 规则 Diff 胶囊）→ 并列「查看 Diff / 回滚文档 / 验收通过」。
- **模型三栏浮层与 Provider 识别**：
  - 弹出定位优先避让告警条（或告警条收归 Composer 顶内边），移除搜索框刺眼亮白聚焦框（统一柔和 `--border-strong`）；
  - `运行中发送` 偏好保持单行极简分段开关；
  - 建立 `ProviderGlyph` 定制微图标映射（Codex / Claude / Pi / Antigravity / Generic），取代全站清一色 `<Terminal />`。
- **消息流操作去重**：代码块自带复制按钮时，助手回复底部工具栏仅在悬停/聚焦或回合末尾以轻量单行形式呈现，消除连续两个悬浮复制图标的尴尬。

### 维度 D · 物理级流体交互与签名手感（Tactile Physics & Signature Interactions）
严格延续 [ui-design/DESIGN.md](../../../ui-design/DESIGN.md#动效与微交互规范) 的 `100–200ms` 零过冲预算与四道抑制门禁，将闲置的 `MotionMenuHighlight` 升级为全工作台物理交互系统：
1. **Composer 连续物理落位（Draft → Docked Morph）**：居中 Draft Hero 发送首条消息时，同一 `UnifiedComposer` 实例沿平滑轨道停靠底部悬浮磨砂槽，问候区柔和淡退，无布局硬跳。
2. **全工作台弹簧光流（`MotionMenuHighlight`）**：侧栏线程选中、设置导航、模型三栏选择器、`SegmentedControl` 与 `⌘K` 命令面板共享 `stiffness: 520, damping: 38, mass: 0.8` 零过冲滑动背板。
3. **精密游标大纲轨（`ProgressiveOutlineRail`）**：左侧大纲刻度线悬停展开回合微标题气泡，点击带阻尼平滑定位，当前阅读回合以品牌信号色微亮标识。
4. **运行时间线“织机节拍”**：执行中呈现极克制的微光脉冲轨，回合结束后自动折叠为紧凑「成果摘要胶囊」（耗时 + `+N -M` 变更条 + 一键打开 Diff）。

### 维度 E · Agent-Native 空间体验与全视图一致性（Agent-Native Surfaces）
- **Live Workspace Brief（活态首屏）**：未绑定项目时呈现克制品牌徽标 + 简洁 Display 问候 + 高频起手动作；绑定项目后展示当前项目/分支活态势（活跃 Worktree 槽位、未提交改动数、最近待处理信号），将空态从通用聊天框升维为工程控制台。
- **四大一级空间与画布对齐 ADR 0022**：
  - `对话与执行`（M1.5 现行生产）；
  - `项目与待办`（目标清单 + 待我处理双栏，升级清晰状态色徽与双列决策对比）；
  - `领域知识库`（复用 `228px` 侧栏三级 DDD 树 + 编辑部领域概览 Display 标题）；
  - `Pull requests`（只读聚合 + 直达对应 Thread Diff Surface）；
  - `画布布局`（彻底对齐 [ADR 0022](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 与 [10 UI 设计画布](../../architecture/10-ui-design-canvas.md)：独立 `design-studio` 经 `WorkloomThreadStudioAdapter` 回嵌，仅识别 HTML/CSS 沙盒与 PNG 对比两种中立原语，画布三态为 `画布态 / 审阅态 / 交互态`，以单次冻结的 `design-handoff/<feature>/` 交接研发，彻底清除旧 ADR 0005 三源切换与 AST 直写残留）。

---

## 3. 全仓 UI/UX 文档 MECE 归属矩阵（零补丁、零双写）

| 文档路径 | 唯一职责（MECE 边界） | 本次调整动作 |
| --- | --- | --- |
| `ui-design/DESIGN.md` | **视觉与交互唯一可执行真值**（品牌美学、双主题、Token 契约、壳层几何、全视图交互、组件/卡片/窄屏/动效规范与视觉禁区） | 整体重塑为 **Loom Atelier** 体系，更新底部 `yaml design-tokens` 并对齐 ADR 0022 画布规范；同步 `pnpm tokens:sync` 生成 `tokens.css` |
| `ui-design/README.md` | 离线 Storybook 评审入口与 `ui:inspect` 操作说明 | 切换主题说明为 `Loom Obsidian / Loom Vellum`，补充窄屏与签字检查要点 |
| `docs/architecture/README.md` | 架构总览、全局公理与宏观路线图入口 | 将分阶段路线图中的双主题验收口径由 `Orca Dark / T3 Light` 同步为 `Loom Obsidian / Loom Vellum` |
| `docs/architecture/01-technology-stack.md` | 技术栈选型与边界 | 对齐前端 UI 控件基线（Base UI 全量原语、零原生 `<select>`、Loom Atelier 双主题令牌契约） |
| `docs/architecture/03-workbench-and-tools.md` | 工作台壳层、插件、工具呈现与设计编辑器回嵌的**架构边界** | 修正 `224px → 228px` 与「无模式前缀多标签栏 → 40px 顶栏上下文面包屑」历史漂移，移除旧 `DESIGN.md` 滞后备注，明确样式与视觉细节以 `ui-design/DESIGN.md` 为唯一真值 |
| `docs/architecture/05-project-management.md` | 项目管理数据真值、适配器与收件箱业务语义 | 保持业务契约独立，在「目标清单与待我处理」明确视觉呈现与决策/验收卡分级遵循 `ui-design/DESIGN.md` |
| `docs/architecture/10-ui-design-canvas.md` | `design-studio` 三段式管道与安全护栏 | 明确只读注入的 `DESIGN.md` / `tokens.css` 采用 Loom Atelier 双主题契约，与 `DESIGN.md` 5.3 节双向零冲突 |
| `docs/product/glossary.md` | 全仓共享产品术语表 | 补充「工作面（Surface）」与双主题官方命名口径（`Loom Obsidian / Loom Vellum`） |
| `docs/milestones/M1.5.md`、`M1.6.md`、`Later-Workbench.md`、`Later-Canvas-Collab.md` | 里程碑价值闭环与 Feature 验收口径 | 在 M1.5 补充视觉工艺收口口径，在 M1.6/Later 保持对新 `DESIGN.md` 与多 Provider 图标/画布基线的一致引用（历史已交付 `M1.1–M1.4` 与 `docs/plans/archive/` 保持只读不动） |

---

## 4. 开发前四项检查

1. **归属**：视觉令牌唯一真值归 `ui-design/DESIGN.md`（编译到 `apps/desktop/src/styles/tokens.css`）；新增共享原语（`Select`、`SegmentedControl`、`ProviderGlyph`）归 `apps/desktop/src/components/ui/`，严格遵守 C11（纯展示、不读 Store/API）；超过 400 行的业务文件（如后续 Wave 1/2 涉及的 `workbench-shell.tsx`、`composer.tsx`）采用职责拆出子组件方式演进，不向过载文件堆叠新分支。
2. **实现选择**：**复用并扩展现有技术栈**（Tailwind v4 + `@base-ui/react` + `motion/react` + CVA + Lucide + 少量内联定制 SVG 徽标），**零新增第三方 UI 框架或外部字体 CDN**，退出成本为零。
3. **多阶段状态**：Wave 0（文档与令牌真值）→ Wave 1（Storybook 原语与硬伤修复，停在人工签字闸门）→ Wave 2（生产接线与 4A 实页验收）→ Wave 3（未来空间 Design-Only 基线升级）。严格执行 `ADR 0015` 门禁：未获 Storybook 人工签字，不得跳过闸门直接合入大幅布局改版。
4. **旧入口退役**：
   - `Orca Dark` / `T3 Light` 文案（覆盖 `settings-general-section.tsx`、`i18n/{workbench,settings}-resources.ts`、`apps/desktop/.storybook/{preview.tsx,README.md}`、`stories/design-only/modals.stories.tsx`、`ui-design/storyboards/player.html`）与 `settings-general-section.tsx` 原生 `<select>` 在 Wave 1–2 同切片直接删除替换，不留双轨开关；
   - `localStorage['workloom-theme']` 的机器存储值 `'dark' | 'light'` 永久兼容保留，零用户迁移成本；
   - `ui-design/DESIGN.md` 中旧 ADR 0005 画布三源切换/AST 直写文案，以及 `docs/architecture/03-workbench-and-tools.md` 中的旧 `224px` / 多标签栏 / `DESIGN.md` 滞后备注，在 Wave 0 直接清除，对齐 ADR 0022。

## 5. 长期真值提炼目标

本方案在 Wave 0 已直接提炼并同步到所有唯一维护源（`ui-design/DESIGN.md`、`ui-design/README.md`、`docs/architecture/{README,01,03,05,10}`、`docs/product/glossary.md`、`docs/milestones/{M1.5,M1.6,Later-*}`），不存在“方案写一套、正式文档留旧一套”的双写悬空问题。
