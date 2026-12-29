---
title: 02. 第一性原理、系统需求与工程红线
status: graduated
non_normative: true
source: Gemini Chat Combined Export (2026-12-09 / exported 2026-12-10)
domains: [ui-design, architecture, requirements, verification]
open_questions: []
adopted_by:
  - docs/decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md
  - docs/architecture/10-ui-design-canvas.md
---

# 02. 第一性原理、系统需求与工程红线

> 覆盖原对话第 11、14–15 轮关于第一性原理建模、系统级功能/非功能需求以及现代 UI 工程分层结构的讨论。

> **与本仓现行规范对齐警告**：本篇为外部讨论需求草案。本仓 [AGENTS.md](../../../AGENTS.md) 与 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 规定：**`apps/desktop` 不设自动化断言套件，固定走 4A（静态检查、同构 Story、离屏观测与实页验收）**。后续若立项实现 Verify UI 闭环，须以本仓 4A 观测机制落地，不得直接照搬通用 E2E/视觉断言门禁。

---

## 一、第一性原理：4 条不可约简公理

剥离 FigCraft、OpenPencil、Stitch 等具体产品外壳，一个 Feature 的本地自然语言 UI 设计与多轮精修闭环，本质上只有 4 个不可约简的问题：

1. **意图到结构的映射（Intent → Structure）**：将自然语言需求快速转化为明确的信息层级、空间排布与状态流转草案（保留 Stitch 式的“快”与“直觉”）。
2. **契约约束与反漂移（Contract & Anti-Drift）**：通过显式视觉规则（`DESIGN.md`）与现有组件/控件白名单（Storybook 或旧系统控件目录）锁死风格边界，防止多轮改稿滑向“AI 模板味”或破坏既有视觉体系。
3. **高确定性增量闭环（Deterministic Incremental Loop）**：核心节奏为“基线起稿 → 人工审阅批注 → Agent 局部 Patch → 再次审阅”。修改必须精准定位到局部节点或源码文件，且每轮 Token 开销与运行时内存严格受控。
4. **跨运行时降维落地（Target Runtime Lowering）**：视觉草案必须能平滑落到目标技术栈的可编译、可维护代码（带 Storybook 的现代 Web，或技术栈受限的旧系统如 Vue、React、Avalonia、WPF），消除“设计稿漂亮、工程还原失真”的断层。

> **核心推论**：画布只是**空间排布与多视图审阅的载体**，CLI Agent 只是**读契约 + 改局部状态/源码 + 跑校验的执行器**。只要满足“低内存开销 + 局部可精准修改 + 视觉可回看 + 能落到目标技术栈”，就不必执着于某一款特定重型画布软件。

---

## 二、现代 UI 开发的 6 层结构与最易遗漏的 5 块工程内容

### 1. 现代 UI 系统的 6 个核心分层

| 分层 | 核心职责 | 典型工程载体 |
| --- | --- | --- |
| **1. 设计 Token 与样式层** | 色彩、字号、间距、圆角、阴影、层级与主题切换 | `DESIGN.md`、CSS Custom Properties、Tailwind 主题、XAML `ResourceDictionary` |
| **2. 组件与视图层** | 基础控件、业务组件与页面/视图编排 | React/Vue/Base UI 组件、Storybook Stories、XAML/AXAML 控件模板 |
| **3. 状态与数据流层** | UI 瞬时态、跨模块状态、服务端缓存与异步副作用 | 状态机/Store、异步缓存、Effect/Stream、ViewModel |
| **4. 布局壳层与导航路由层** | 多工作区切换、侧边栏/顶栏/面板骨架、响应式断点与 URL 同步 | Router、Shell/Layout、Split/Dock 面板 |
| **5. 交互行为、动效与无障碍层** | 键盘导航、焦点管理、拖拽手势、过渡动效、空/加载/错误边界与 ARIA | 交互原语、动效规格、ErrorBoundary/Skeleton、无障碍属性 |
| **6. 契约、校验与可观测层** | 类型/契约检查、组件隔离预览、视觉/结构观测与运行时错误上报 | TS/Lint、Storybook 场景、无头观测截图、日志埋点 |

### 2. “组件”之外最易被 AI 与设计工具遗漏的 5 块内容

1. **状态模型与数据契约（State & Schema）**：组件决定“怎么画”，状态决定“加载中、空数据、部分失败、权限受限、编辑冲突时该画成什么样”，不能靠 AI 临时拼 `if/else`。
2. **布局骨架与视口预算（Layout & Viewport Budget）**：单组件好看但拼入多面板工作台或密集表单后易出现挤压、长文本溢出、嵌套滚动条与窄屏变形。
3. **交互流程与焦点/键盘闭环（Interaction & Accessibility）**：弹窗关闭规则、快捷键、表单校验错误自动聚焦与读屏层级属于行为逻辑，而非静态样式。
4. **副作用与异步边界（Async & Side Effects）**：提交防重禁用态、请求超时重试、乐观更新回滚与本地草稿暂存应与纯展示组件解耦。
5. **回归基线与验收契约（Verification & Golden Baselines）**：多轮局部修改仅靠肉眼极易漏检“改 A 挤坏 B”，需将隔离预览与视觉观测纳入闭环。

---

## 三、系统级功能需求清单（Functional Requirements）

1. **轻量化视觉呈现与审阅工作区（替代重型 Wasm 画布）**：
   - **0→1 多方向发散对比**：单次指令生成 2–3 套有实质布局差异的方案（离线多视口对比），支持桌面/移动端切换与拍板。
   - **Feature 级隔离与侧边多版本审阅**：按 Feature 隔离工作区，侧边保留版本切换，防止新改动顶走正在比对的视图。
   - **元素级精准点选与批注**：直接点选 DOM 区域或组件边界，自动生成含源码路径/节点 ID/当前样式摘要的结构化指令，替代模糊自然语言。
2. **CLI 驱动的增量执行引擎（替代高开销重型 MCP）**：
   - **单指令收口**：将“读局部上下文 → 局部 Patch → 规范与渲染校验 → 返回精简摘要”收口为 CLI 调用，避免常驻挂载上百工具定义浪费 Token。
   - **分阶段防漂移与反模板化**：拆分起稿（`shape`）、评审（`critique`）、审计（`audit`）、精修（`polish`）提示词，内置反模板检查清单与非法布局参数拦截。
3. **双模目标系统适配器**：
   - **模式 A（现代 Web / 可剥离 Storybook）**：导入 Storybook 元数据（Props/Variants）与 `DESIGN.md` 作为约束；隔离沙盒直接渲染真实组件预览，定稿直接输出/更新组件源码与 Stories。
   - **模式 B（受限旧系统：老 Vue / React / WPF / Avalonia）**：前期支持轻量 HTML+CSS 视觉中间层快速定稿，定稿后按目标栈规范与控件白名单转译；支持 Brownfield 扫描提取既有 Token 并在不破坏业务逻辑前提下局部翻新。
4. **自动化视觉与规范校验闭环（Verify UI）**：
   - **静态契约校验**：每次局部修改后自动检查字号、对比度、间距 Token 使用率与溢出风险。
   - **真实运行时观测自检**：捕获多尺寸真实渲染画面，引入无历史构建偏见的独立视角评审修正后，再呈递人工验收（在 Workloom 中需对齐 4A 观测流程）。

---

## 四、非功能性红线（Non-Functional Guardrails）

1. **内存稳定性红线**：放弃长会话全量加载大型 `.fig` 文件与无限深度整树深拷贝撤销栈；按 Feature 拆分轻量上下文，渲染层优先依赖浏览器原生 DOM 排版与垃圾回收，确保中文长会话零 OOM。
2. **Token 经济性红线**：常驻系统提示词保持极简（仅核心 `DESIGN.md` 与精简规则）；多轮修改阶段固定采用单 Agent 定向局部 Patch，禁用易引发布局冲突与 Token 翻倍的盲目并发。
3. **工程主权与可追溯性红线**：所有设计契约（`DESIGN.md`）、规格与决策日志（`ui-spec.md`）及原型产物均以纯文本/结构化源码落盘本地仓库，天然支持 Git Diff 与人类随时接管手改。
