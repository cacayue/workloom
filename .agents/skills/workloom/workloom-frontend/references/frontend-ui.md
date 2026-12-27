# Workloom 前端开发

先读[技术栈](../../../../../docs/architecture/01-technology-stack.md)、[UI 维护规则](../../../../../ui-design/AGENTS.md)和[共享设计规范](../../../../../ui-design/DESIGN.md)。设计批准以任务 Issue 为准；目标架构不代表已有组件或已安装依赖。

## 从签字版本接入真实数据

新页面、新面板、新复杂弹窗或布局重构，先对照 [UI 设计交接](../../workloom-ui-design/references/page-story.md)找到已签字的 TSX、Story ID 与版本。将真实路由指向该页面；业务容器用 TanStack Query 读取 Host API，由所属 Store 管理客户端状态，把数据和动作传给同一组件。保留 Story 的 fixture 在预览侧，生产包不导入 Story，也不为实页复制渲染分支。

## 组件复用与技术选型

- 主前端方向是 React、TypeScript、Vite 和 TanStack Router。基础 UI 使用 Tailwind、Base UI 和 Workloom 设计约定；从目标包核对实际版本。
- 先查真实调用、相邻页面、共享控件与直接依赖的公开 API。锁文件里的间接依赖不能直接导入。沿用 Base UI 原语和设计变量，保留键盘、焦点、禁用与错误处理，不另建平行组件体系。
- 结合现有调用方的约束，比较复用、局部实现与成熟方案的维护成本。新增依赖前核对许可、兼容性和升级风险。
- 沿共享契约检查命令、状态与订阅。普通布局和画布布局使用同一对话状态；页面断开不表示执行停止。
- 设计编辑区域的 Vue SDK 按既有边界挂载，不将主前端改为 Vue。

## 按前端任务查上游

先从目标包及锁文件确认依赖，再按下表读取。架构正文的 T3 快照使用 React 19.3 和 Vite Plus 1.4；下表指向各自固定提交的上游资料，不是上述版本的兼容证明。每个项目说明含本地源码目录、专题路径和恢复方法。带 `SKILL.md` 的入口是技能，其余是官方文档或实现；不安装为新的活动 Skill。

| 正在改什么 | 阅读入口与用法 |
|---|---|
| React、TypeScript | [react-docs](../../../../../Reference/catalog/agent-skills/react-docs/README.md) 查组件和状态归属；[编译与模块解析](../../../../references/workloom-toolchain/references/typescript.md)查项目范围与编译选项。不要用类型断言代替外部输入校验。 |
| Vite 构建 | [Vite 构建与消费方验证](../../../../references/workloom-toolchain/references/vite.md) |
| TanStack Router | [tanstack-router](../../../../../Reference/catalog/agent-skills/tanstack-router/README.md) 的 React Router 技能解释路由树与加载。重开路由读取已有 Thread，不重新发起 Run。 |
| Tailwind CSS 4、CSS Variables | [tailwindcss](../../../../../Reference/catalog/agent-skills/tailwindcss/README.md) 查主题变量；颜色与焦点使用项目语义变量。用目标浏览器检查实际样式。 |
| Base UI、shadcn | [base-ui](../../../../../Reference/catalog/agent-skills/base-ui/README.md) 查交互原语，[shadcn-ui](../../../../../Reference/catalog/agent-skills/shadcn-ui/README.md) 查本地组件组织。先核对已有控件的用途和调用方。 |
| 样式组合与图标 | [cva](../../../../../Reference/catalog/agent-skills/cva/README.md) 定义有限的控件变体；[tailwind-merge](../../../../../Reference/catalog/agent-skills/tailwind-merge/README.md) 处理冲突的实用类；[lucide](../../../../../Reference/catalog/agent-skills/lucide/README.md) 查 React 图标。仅图标按钮仍须有可访问名称。 |
| Zustand、Effect Atom React | [zustand](../../../../../Reference/catalog/agent-skills/zustand/README.md) 查选择器与订阅，[effect-smol](../../../../../Reference/catalog/agent-skills/effect-smol/README.md) 查 `@effect/atom-react` 绑定。T3 两者都有调用，Workloom 不因此引入两个 ThreadStore。 |
| Tiptap / ProseMirror | [tiptap](../../../../../Reference/catalog/agent-skills/tiptap/README.md) 的集成技能查扩展与编辑器生命周期；[prosemirror](../../../../../Reference/catalog/agent-skills/prosemirror/README.md) 查 schema、transaction、view。用 Markdown 往返检查无损保存。 |
| Markdown 展示 | [react-markdown](../../../../../Reference/catalog/agent-skills/react-markdown/README.md) 渲染 React 视图，[remark-gfm](../../../../../Reference/catalog/agent-skills/remark-gfm/README.md) 解析扩展语法，[katex](../../../../../Reference/catalog/agent-skills/katex/README.md) 查数学排版选项。按需启用数学解析和渲染；保持不可信内容边界。 |
| 桌面交互与恢复 | desktop 不设自动化断言套件。用 `pnpm ui:inspect` 回放同构 Story 的关键动作，再连接真实 Host，按下文三段验证读回业务结果。 |

## 浏览器行为与兼容性

优先读本仓的[弹窗](../../../../references/modern-web-guidance/guides/ui-components/dialog.md)、[动画](../../../../references/modern-web-guidance/guides/ui-behaviors/motion.md)和[无障碍错误播报](../../../../references/modern-web-guidance/guides/accessibility/accessible-error-announcement.md)专题。用目标浏览器验证焦点返回、减少动态效果偏好和错误提示。[modern-web-guidance-src](../../../../../Reference/catalog/agent-skills/modern-web-guidance-src/README.md) 只用于核对上游；日常开发无需联网运行安装器。

## Aceternity：按需取用的视觉参考

[Aceternity 组件目录](https://ui.aceternity.com/components)提供 React / Next.js 组件与动效参考。此处只保留选用规则，不随附上游源码，也不锁定上游版本。

1. 先说明效果解决的实际问题。优先采用清晰布局和必要的状态反馈。
2. 选定组件后核对该版本的源码、许可、付费条件与依赖。未核对前不复制分发。
3. 适配项目样式与设计变量，保留 Base UI 的交互职责。不整库导入，不为效果引入 Next.js 或第二套基础组件库。
4. 优先复用现有 CSS 和动画能力；确需新增 Motion 等依赖时，在实施 Issue 说明原因和影响。

对话流、终端和长列表以阅读与响应速度为先，不默认增加持续背景动画。官方演示不是 Workloom 已接受的设计。

## 接线后的验证与偏离声明

A. 静态：运行 `pnpm tokens:check` 和 `pnpm run check:fast`（C11–C18）。跨包入口、PR 合入或里程碑收口运行 `pnpm run check && pnpm test`。

B. 场景：在签字的页面 Story 中回放加载、空、失败重试、禁用与长文本等适用状态，切换 [设计契约](../../../../../ui-design/DESIGN.md)规定的双主题 并查看 addon-a11y。运行 `pnpm ui:inspect --story <id> --snap --tree` 保存双主题截图与可访问性树；追加 `--script <file>` 查看每步焦点。

C. 真实 Host：在两种主题下从真实路由执行关键操作并读回结果。按[桌面无障碍指引](../../guidance/framework/desktop-accessibility.md)检查键盘往返、焦点与窄屏提交。涉及流式输出或长列表时核对滚动及减少动态效果偏好。独立记录未核验或失败的项目。

**UI 偏离声明**：对照签字版本，无偏离写“无”。真实业务迫使界面微调时，逐条列出受影响的 Story / 状态、批准稿与实页的差异、业务原因及实页证据。改变布局结构、交互或状态矩阵时回到 UI 重新送审，不用声明代替批准。
