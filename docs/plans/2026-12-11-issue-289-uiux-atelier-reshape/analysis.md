# 分析范围：Workloom 现有 UI/UX 实拍审计与全仓规范漂移基线

## 分析范围与基线

- **分析基线**：`milestone/m1.5` @ `e5b1d10b`（2026-12-11），结合由 `codex/gpt-6.2-sol` 重建 190 个 Story 的 Storybook 并采集的 **26 张实拍截图**（12 场景 × 1440×900 深浅双主题 + 2 场景 × 400×900 窄屏深色，见 `.local/ux-audit-snaps/run-50D9X5/` 与 `.local/ux-audit-snaps-narrow/run-4sVAF3/`）。
- **审计范围**：桌面端生产 UI（`apps/desktop/src/`）、设计规范与令牌真值（`ui-design/DESIGN.md`、`ui-design/README.md`）、全部涉及 UI/UX 要求的架构文档（`docs/architecture/{01,03,05,10}`）、产品术语（`docs/product/glossary.md`）与活跃/规划里程碑（`docs/milestones/{M1.5,M1.6,Later-*}`）。
- **对标标杆**：超越 Awwwards 顶级数字产品 / 行业顶级生产力工作台（Linear、Raycast、Arc、T3 Code、Vercel）的工艺精度与品牌独特性，而非盲目照搬营销站动效。

## 核心结论

### 观察（第一手源码与 26 张实拍截图证实）

1. **工程底座扎实**：26 次离屏观测零 `consoleErrors`、零 `pageErrors`、零根页面 `overflowX`；C14 对比度、四道动效抑制门禁（`apps/desktop/src/styles/workbench.css`）、`LazyMotion` 基础设施均已就绪。
2. **7 处肉眼可见的 UX/UI 硬伤直接拉低产品档次**：
   - **D1 · 窄屏工作台抽屉穿帮**：400×900 下侧栏抽屉缺少遮罩层（Scrim）、高度半途截断露出底层 Composer，且首焦触发 `切换对话侧栏 ⌘B` Tooltip 直接压住导航与搜索栏。
   - **D2 · 窄屏设置页 Tab 硬裁切**：400×900 下新版设置页第 5 个 Tab「系统与存储」被截断仅剩半个图标，无渐隐滚动指示。
   - **D3 · 阻塞级审批卡视觉哑火**：`features-conversation--approval` 作为高危阻塞闸门，与普通暗灰卡片无异；「允许本次」「本会话允许」「拒绝」三钮权重完全相同，无安全色分级或快捷键提示。
   - **D4 · 模型三栏浮层遮挡与内部割裂**：`features-conversation--model-and-reasoning` 弹出时拦腰截断左上角权限告警；搜索框亮白聚焦边刺眼；右栏选中态贴边粗糙；全站所有 Provider 共用同一 `<Terminal />` 图标（`apps/desktop/src/features/thread/composer.tsx:98`）。
   - **D5 · 新版设置页残留原生控件与拼装感**：`apps/desktop/src/components/workbench/settings-general-section.tsx:51` 仍用原生 `<select>`；主题与发送行为二选一采用两颗分离方角按钮而非统一 `SegmentedControl`；单项重置图标 `↺` 紧贴标题右侧；主题名直接挂出竞品名称 `Orca Dark` / `T3 Light`。
   - **D6 · 侧栏卡片语言分裂与顶栏空间浪费**：浅色侧栏同时存在纯平草稿块、裸置顶行、发虚 drop-shadow 选中卡三套冲突风格；对话顶栏下方多切一条全宽灰字横条（`运行结束或停止后可收尾。`），浪费 32px 垂直黄金空间；助手消息底部复制图标与代码块复制图标重复漂浮。
   - **D7 · Diff 工作面双栏挤压与空态/PM 视觉贫血**：右侧面板内 180px 树 + 400px Diff 导致文件名大面积截断、长行硬裁切；Draft Hero 停留在通用聊天窗公模；`Design-Only` PM 视图通篇灰底套灰框，决策方案对比缺乏 3 秒可拍板结构。
3. **5 处跨文档 UI/UX 规格漂移（必须以 MECE 原则同步收口，严禁补丁式局部修改）**：
   - **S1 · 画布规格严重过期**：`ui-design/DESIGN.md` 第 5.3 节仍写着已被 ADR 0022 废止的「`[ 原型 | 画廊 | 实页 ]` 三源切换 + 画布内 `@shadcn/lint` 门禁 + 右侧 248px AST 属性直写」，与 `docs/architecture/03-workbench-and-tools.md`、`docs/architecture/10-ui-design-canvas.md`、`docs/milestones/Later-Canvas-Collab.md` 直接矛盾。
   - **S2 · 壳层几何参数双写打架**：`docs/architecture/03-workbench-and-tools.md:12` 与 `:203` 写左侧面板 `224px` 且仍提「无模式前缀的多标签栏」，而 `ui-design/DESIGN.md` 早已收敛为 `228px` + 顶栏面包屑（对话不设多标签）。
   - **S3 · 品牌主题名全仓耦合竞品名**：`Orca Dark` / `T3 Light` 散落于 `ui-design/DESIGN.md`、`ui-design/README.md`、`docs/architecture/README.md`、`ui-design/storyboards/player.html`、`apps/desktop/.storybook/{preview.tsx,README.md}`、`apps/desktop/src/stories/design-only/modals.stories.tsx`、`apps/desktop/src/components/workbench/settings-general-section.tsx` 与 `apps/desktop/src/i18n/*`。
   - **S4 · 字阶与材质契约封顶过低**：`ui-design/DESIGN.md` 令牌仅提供 `11px–15px` 平坦字阶与纯平三层冷灰底色，缺少 Display/Heading 层级与光学镜面边/凹槽边原语，导致界面难以突破“干净工具模板”的天花板。
   - **S5 · 动效能力闲置**：`apps/desktop/src/components/ui/motion.tsx` 已实现 `MotionMenuHighlight`（高阻尼无过冲弹簧 `stiffness: 520, damping: 38`），但未在侧栏、设置导航、模型选择器和分段控件中形成统一交互规范。

### 推断与根因

- **根本原因并非工程师粗心，而是前期“先对齐 T3/Orca 跑通功能，再局部修补细节”的渐进模式已触及天花板**：借用竞品审美词汇（`Orca Dark` / `T3 Light`）锁死了产品辨识度上限；多份架构与里程碑文档各自夹带过期的 UI 细节，造成规范分裂。
- **结论**：必须停止打补丁，以统一创意种子 `652v42vc57v2578596bd455` 自顶向下重建 **MECE UI/UX 体系**——先统一全仓真值文档与 Token 契约（Wave 0），再经 Storybook 人工签字闸门分波次落地生产实现（Wave 1–3）。

### 源码调用链与证据锚点

- 令牌真值与编译门禁：`ui-design/DESIGN.md`（底部 `yaml design-tokens`）→ `scripts/design-tokens.mts` → `apps/desktop/src/styles/tokens.css` → `scripts/conventions/desktop-ui.mts`（C14 对比度 / C15–C19 静态护栏）。
- 外壳与窄屏抽屉：`apps/desktop/src/components/workbench/workbench-shell.tsx`（`IconRail`、`useOverlayFocus`、`drawerOpen`）。
- 控件与动效原语：`apps/desktop/src/components/ui/button.tsx`、`card.tsx`、`motion.tsx`、`apps/desktop/src/styles/workbench.css`。
- 高暴露交互痛点：`apps/desktop/src/components/workbench/settings-general-section.tsx`（原生 `<select>` 与竞品主题名）、`apps/desktop/src/features/thread/composer.tsx`（模型三栏浮层与通用 `<Terminal />`）、`apps/desktop/src/features/thread/runtime-request-card.tsx`（审批卡）、`apps/desktop/src/features/inspector/diff-tab-view.tsx`（Diff 双栏）。
