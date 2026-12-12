# 线程引用设计

复制操作生成可转贴的链接；Composer 把它当作待核验引用；Host 决定可以查看和消费什么。标题只供显示，链接只负责定位。

## v1 协议与剪贴板

- 地址：`workloom-thread://v1/<threadId>`。新建草稿和从回合分叉在 Desktop 使用 `crypto.randomUUID()`（`draft-store.ts`、`transcript-reader.tsx`）；[发送回执](../../../packages/contracts/src/runtime/send-command.ts) 的 `threadId` 为 `z.string()`，发送内部载荷为 `threadId: string`，HTTP 线程路由只要求非空字符串。Host 的 SQLite 回放已有 `t-replay` 非 UUID 用例。生成器不定义持久化身份格式。
- v1 视 ID 为大小写敏感的不透明字符串。编码时把原值百分号转义为一个路径段（包括 Markdown 链接目标中的括号）；解码时在任何 URL 路径归一化之前校验固定前缀、单段、无额外路径段/查询/片段及合法转义，恰好解码一次并拒绝空 ID，不截断、不改大小写、不套 UUID 正则。编码后的分隔符属于 ID 数据，不能被解释为路由结构；导航使用已解析的原 ID 和应用内路由参数。旧记录无需迁移、重发或重写；未来多机器按新协议版本扩展，不改变 v1。
- `text/plain`：`[<escapedTitle>](workloom-thread://v1/<encodedThreadId>)`，同时接受纯 v1 地址。标题按 Markdown 转义，不参与定位。
- `application/x-workloom-context`：版本化 JSON，内部 `threadId` 使用未做 URL 转义的原值：

  ```json
  {
    "version": 1,
    "records": [
      {
        "kind": "thread",
        "threadId": "t-replay",
        "title": "修复登录状态机",
        "projectId": null
      }
    ]
  }
  ```

  `projectId` 是可为空的来源提示；不携带权限、认证材料、checkout 路径或上下文正文。剪贴板不支持或拒绝组合写入时，尝试只写文本；文本也写不进去才报告复制失败。

## 从粘贴到消息回放

1. 优先解析且校验 v1 MIME。MIME 缺失、版本不支持或载荷非法时，回退到同一 v1 codec 解析 `text/plain`。都不匹配则保留普通粘贴行为；非本协议（包括 `javascript:`、`data:`、`file:`）不转为线程芯片，也不改变现有文件链接策略。保留混合粘贴中的普通文字。
2. 语法匹配插入原子 `kind: "thread"` 芯片；支持悬停状态、Backspace 整块删除、草稿内保留与 `renderText` 序列化为 Markdown v1 链接。结构化 `references` 从芯片生成，不把普通正文里出现的链接自动提升为上下文引用。
3. 消息渲染保持 `skipHtml`；受控 transformer 和链接 renderer 共享 v1 解码，在应用内渲染按钮而非交给系统打开。消息正文保留链接以支持复制及历史回放；能渲染的链接仍要经 Host 核验才能导航或显示权威元数据。

## 发送和读取的授权边界

按 [Composer 架构](../../architecture/03-workbench-and-tools.md#composer-只编辑对话输入)，发送端随 send/launch 提交轻引用，Host 在受理和交给 Provider 前，以真实发送目标（新线程则用拟启动的绑定）与当前授权作用域，解析来源线程及其真实项目、checkout 和有效状态，校验项目和 checkout 的访问关系、调用者权限以及来源存在性。项目或 checkout 不同不自动放行；无法证明边界允许就拒绝该引用。标题、剪贴板项目提示和线程 ID 均不能授予访问权限，不能靠显示名猜测或换目标。

发送前失效时保留草稿，标记对应芯片，提示移除或重选；不静默丢弃引用后发送。Host 接受后只存轻引用，不存隐式复制的来源正文。发送命令的指纹覆盖用户提交的引用身份，不依赖随后可能变化的标题或授权结果；省略引用维持旧载荷和旧回执兼容。菜单预览、点击导航与延迟消费分别按当前授权重验，权限或来源已变化时不得暴露来源内容。复用现有 Host 读取及授权边界，仅按需投影摘要/上下文，不开放跨线程写入。

| Host 判定 | 展示 | 行为 |
| --- | --- | --- |
| 活跃且获授权 | 对话图标、截断后的权威标题 | 可预览、跳转，允许只读消费 |
| 已收尾且获授权 | 可交互芯片 | 可跳转和只读消费，不因为引用而重开对话 |
| 已归档且获授权 | 标记「已归档」 | 仅在允许时提供只读查看；继续对话须由用户经既有入口恢复 |
| 缺失、无权限或来源无效 | 禁用并提示「线程不可用」 | 不跳转，不读上下文；可保留原文标签，不能显示 Host 元数据，也不区分缺失与越权 |

功能验收后，将稳定的授权与引用规则提炼至[工作台架构](../../architecture/03-workbench-and-tools.md)，将交互状态提炼至 [UI 规范](../../../ui-design/DESIGN.md)，证据回填[本地工作项](../../work/m1.5-thread-reference-chips.md)。
