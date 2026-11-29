# Workloom 前端开发

先读[技术栈](../../../../../docs/architecture/01-technology-stack.md)、[UI 维护规则](../../../../../ui-design/AGENTS.md)和[共享设计规范](../../../../../ui-design/DESIGN.md)。设计批准以任务 Issue 为准；目标架构不代表已有组件或已安装依赖。

## 先复用项目实现

- 主前端方向是 React、TypeScript、Vite 和 TanStack Router。基础 UI 使用 Tailwind、Base UI 和 Workloom 设计约定；从目标包核对实际版本。
- 查找已有控件、设计变量和相邻页面。复用控件的键盘、焦点、禁用与错误处理，不另建一套基础组件。
- 沿共享契约检查命令、状态与订阅。普通布局和画布布局使用同一对话状态；页面断开不表示执行停止。
- 设计编辑区域的 Vue SDK 按既有边界挂载，不将主前端改为 Vue。

## 按前端任务查上游

先从目标包及锁文件确认依赖，再按下表读取。架构正文的 T3 快照使用 React 19.3 和 Vite Plus 1.4；下表指向各自固定提交的上游资料，不是上述版本的兼容证明。每个项目说明含本地源码目录、专题路径和恢复方法。带 `SKILL.md` 的入口是技能，其余是官方文档或实现；不安装为新的活动 Skill。

| 正在改什么 | 阅读入口与用法 |
|---|---|
| React、TypeScript | [react-docs](../../../../../Reference/catalog/agent-skills/react-docs/README.md) 查组件和状态归属；[编译与模块解析](../../workloom-toolchain/references/typescript.md)查项目范围与编译选项。不要用类型断言代替外部输入校验。 |
| Vite 构建 | [Vite 构建与消费方验证](../../workloom-toolchain/references/vite.md) |
| TanStack Router | [tanstack-router](../../../../../Reference/catalog/agent-skills/tanstack-router/README.md) 的 React Router 技能解释路由树与加载。重开路由读取已有 Thread，不重新发起 Run。 |
| Tailwind CSS 4、CSS Variables | [tailwindcss](../../../../../Reference/catalog/agent-skills/tailwindcss/README.md) 查主题变量；颜色与焦点使用项目语义变量。用目标浏览器检查实际样式。 |
| Base UI、shadcn | [base-ui](../../../../../Reference/catalog/agent-skills/base-ui/README.md) 查交互原语，[shadcn-ui](../../../../../Reference/catalog/agent-skills/shadcn-ui/README.md) 查本地组件组织。先修改已有控件，不引入平行组件体系。 |
| 样式组合与图标 | [cva](../../../../../Reference/catalog/agent-skills/cva/README.md) 定义有限的控件变体；[tailwind-merge](../../../../../Reference/catalog/agent-skills/tailwind-merge/README.md) 处理冲突的实用类；[lucide](../../../../../Reference/catalog/agent-skills/lucide/README.md) 查 React 图标。仅图标按钮仍须有可访问名称。 |
| Zustand、Effect Atom React | [zustand](../../../../../Reference/catalog/agent-skills/zustand/README.md) 查选择器与订阅，[effect-smol](../../../../../Reference/catalog/agent-skills/effect-smol/README.md) 查 `@effect/atom-react` 绑定。T3 两者都有调用，Workloom 不因此引入两个 ThreadStore。 |
| Tiptap / ProseMirror | [tiptap](../../../../../Reference/catalog/agent-skills/tiptap/README.md) 的集成技能查扩展与编辑器生命周期；[prosemirror](../../../../../Reference/catalog/agent-skills/prosemirror/README.md) 查 schema、transaction、view。用 Markdown 往返检查无损保存。 |
| Markdown 展示 | [react-markdown](../../../../../Reference/catalog/agent-skills/react-markdown/README.md) 渲染 React 视图，[remark-gfm](../../../../../Reference/catalog/agent-skills/remark-gfm/README.md) 解析扩展语法，[katex](../../../../../Reference/catalog/agent-skills/katex/README.md) 查数学排版选项。按需启用数学解析和渲染；保持不可信内容边界。 |
| 测试与浏览器 | 按 [Vitest 定向测试](../../workloom-toolchain/references/vitest.md)验证目标包；目标包采用浏览器模式时核对 Playwright provider 配置。[playwright-cli](../../../../../Reference/catalog/agent-skills/playwright-cli/README.md) 是浏览器操作参考，不替代目标项目的测试套件。 |

## 浏览器行为与兼容性

优先读本仓的[弹窗](../../../frontend-and-design/modern-web-guidance/guides/ui-components/dialog.md)、[动画](../../../frontend-and-design/modern-web-guidance/guides/ui-behaviors/motion.md)和[无障碍错误播报](../../../frontend-and-design/modern-web-guidance/guides/accessibility/accessible-error-announcement.md)专题。用目标浏览器验证焦点返回、减少动态效果偏好和错误提示。[modern-web-guidance-src](../../../../../Reference/catalog/agent-skills/modern-web-guidance-src/README.md) 只用于核对上游；日常开发无需联网运行安装器。

## Aceternity：按需取用的视觉参考

[Aceternity 组件目录](https://ui.aceternity.com/components)提供 React / Next.js 组件与动效参考。此处只保留选用规则，不随附上游源码，也不锁定上游版本。

1. 先说明效果解决的实际问题。优先采用清晰布局和必要的状态反馈。
2. 选定组件后核对该版本的源码、许可、付费条件与依赖。未核对前不复制分发。
3. 适配项目样式与设计变量，保留 Base UI 的交互职责。不整库导入，不为效果引入 Next.js 或第二套基础组件库。
4. 优先复用现有 CSS 和动画能力；确需新增 Motion 等依赖时，在实施 Issue 说明原因和影响。

对话流、终端和长列表以阅读与响应速度为先，不默认增加持续背景动画。官方演示不是 Workloom 已接受的设计。

## 验证实际页面

检查正常、加载、空、失败和禁用状态。用键盘完成关键操作，确认焦点可见且弹层关闭后返回合理位置。检查窄屏、长文本、滚动和减少动态效果偏好。涉及流式输出或长列表时，检查更新与滚动是否被动画阻塞。

实际查看页面，并执行关键交互。静态截图不能替代行为验证；组件测试也不能替代浏览器验收。

项目组件和状态归属优先；现代浏览器兼容问题再查 modern-web-guidance，探索性视觉方向再查 frontend-design。Tailwind v4 用 @theme 的语义变量表达颜色，不在组件复制字面色值。

修改交互控件后，按[桌面无障碍指引](../../guidance/framework/desktop-accessibility.md)实机核验双主题、键盘往返及窄屏提交。
