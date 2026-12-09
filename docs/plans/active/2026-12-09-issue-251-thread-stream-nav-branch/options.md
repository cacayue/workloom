# 方案选型：对话展示、目录导航与 40 万字性能架构

## 背景与约束

Workloom 定位为桌面级工程工作台，左侧已有 `44px 图标轨 + 228px 会话侧栏`，右侧可展开 `400px Surface`；同时存在高达 **40 万字** 的长构想与设计讨论场景。需要在视觉美感、信息密度、阅读零干扰与超长会话性能之间取得平衡。

## 备选方案对比矩阵

| 议题 | 方案 A | 方案 B（已采用） | 成本与风险 |
| --- | --- | --- | --- |
| **1. 底部输入框布局** | 常规 Flex 上下分栏（硬横线一刀切） | **T3 风格毛玻璃浮层卡 + 活跃会话移除底部上下文文字栏** + `pb-36` 尾距 | 方案 B 视觉更通透且无文字叠字；需确保消息滚区底部 `pb-36` 随输入框增高同步留白。 |
| **2. 左侧目录形态** | 常驻 200px 带边框第三侧栏 | **居中 760px 左侧自然空位三档自适应**（`>=216px` 博客 TOC / `48-215px` T3 鱼眼波形横杠 + 毛玻璃预览卡 / `<48px` 隐藏） | 方案 B 不抢正文宽度且交互轻盈；需监听滚动容器宽度变化（`ResizeObserver`）。 |
| **3. 折叠边界策略** | 沿用 2400 字/24 行截断助手回复 | **助手最终回答永不折叠**；仅折「中间过程（含播报）」「超长用户输入（>220px）」「超 12 行代码块」 | 方案 B 彻底消除阅读断层；长回答渲染成本交由虚拟化与分块缓存承担。 |
| **4. 40 万字长对话承载** | 前端全量 DOM + 原生 `Ctrl+F` | **四层组合**：Host 尾部窗口分页 + 轻量 `outline` + 虚拟列表（`virtua` / `@legendapp/list`）+ Markdown 块级冻结 + 线程内 `⌘F` 检索 | 方案 B 需分两期落地（P0+P1 先止血并完成 UI 闭环，P2 补协议与虚拟化）。 |
| **5. 对话分支（Fork）** | 一步到位改全量 Provider 协议 | **UI 入口与状态诚实门控先随 P1 落地**，真实 `threads.forkFromRun` 拆为 P2 后端子单按 Provider 能力渐进开放 | 降低单次切片风险，避免在不支持历史分叉的 Provider 上伪装成功。 |

## 实测证据

- 环境：`.worktrees/thread-stream-nav-branch`，Storybook 10.6.9 + Playwright Chromium 离屏采集（`1440x900` & `390px`，Orca Dark / T3 Light）。
- 证据路径：
  - v2 双主题毛玻璃浮层与鱼眼波形横杠截图：`.local/ui-inspect/v2/design-only-thread-stream-navigation--medium-gutter-minimap-preview-{light,dark}-1440x900.png`
  - 宽屏左侧自然空位博客目录截图：`.local/ui-inspect/v2/design-only-thread-stream-navigation--wide-gutter-auto-blog-outline-{light,dark}-1440x900.png`
  - 交互态 `...` 分支菜单与窄屏验证截图：`.local/ui-inspect/interactive-menu/`、`.local/ui-inspect/design-only-thread-stream-navigation--narrow-viewport-dark-1440x900.png`
- 门禁实测：`pnpm tokens:check`、`pnpm run check:fast`（7.8s）、`pnpm storybook:build`（3.18s）与全部 `ui:inspect` 均零错误、零横向溢出。

## 选型结论与未决项

- **已拍板**：全部采用表内「方案 B」，UI 候选已获人工签字。
- **P2 阶段待定项**：虚拟列表具体选 `virtua`（轻量、Codeg 验证过动态高度）还是 `@legendapp/list`（T3 验证过流式吸底），在进入 Slice 3 时用 40 万字压测基准拍板。
