---
type: dev-plan
issue: 242
related_issues: [237]
milestone: M1.5
track: flow
status: active
code_status: implemented
verify_status: human-pending
prs: []
created_at: 2026-12-12
updated_at: 2026-12-12
---

# #242 线程协议链接与跨线程引用芯片

## 目标边界与授权

[Issue #242](https://github.com/cacayue/workloom/issues/242) · [本地工作项](../../work/m1.5-thread-reference-chips.md) · [M1.5](../../milestones/M1.5.md)。在 #237 的纯文本复制上补齐「复制线程引用 → Composer 粘贴 → 消息中跳回来源 → Host 只读提供授权上下文」。S1–S3 已接线，S2 已签字；[S3 实页复核](../../work/m1.5-thread-reference-chips.md#s3-实页复核)按受控 Provider 记录，人工终审待办。

首版不引入跨机器 `environmentId` 路由、标题自动重生成或跨线程写入；不改变旧消息和无引用发送的行为。

## 设计与分析索引

[协议、状态与降级设计](design.md) · [Composer 校验边界](../../architecture/03-workbench-and-tools.md#composer-只编辑对话输入) · [本地 PM](../../decisions/0021-arch-driven-local-pm.md) · [Desktop 4A](../../decisions/0012-desktop-verification-without-test-suite.md)。

## 开发前检查

1. **模块归属与过载适配**：Contracts 拥有编解码与输入契约；Host 运行时拥有来源解析、授权与只读投影；Desktop 拥有菜单、剪贴板、芯片和导航。协议解析置于独立模块，组件只负责接线；实施前按[四项检查](../../handbook/workflows/issue-driven-development.md#开发前四项检查)复核修改对象体量。
2. **复用并扩展**：`sidebar-context-menus.tsx` 有复制子菜单和四项纯文本动作；`ComposerChipExtension` 有原子节点与 `renderText`，现有类型为文件、技能、粘贴文本；`TiptapComposer` 有 `handlePaste`；`message-markdown.tsx` 以 `skipHtml` 和受控链接 transformer/renderer 渲染。缺口分别是双格式写入、线程类型和两级解析、工作台线程跳转与 Host 授权。不引入新编辑器或第二套 Host 权限。
3. **互斥状态**：有效语法只产生候选；失效候选不能进入授权上下文，已归档不能自动恢复。发送及后续消费的校验和失败恢复见[设计](design.md#发送和读取的授权边界)。
4. **保留旧入口**：保留复制标题、线程 ID、分支名与路径。纯文本降级是兼容路径，覆盖仅支持文本剪贴板的宿主及跨应用转贴；验证两条路径的语义等价。

## 实施步骤

| 切片 | 交付 | 放行条件 |
| --- | --- | --- |
| S1 · foundation：协议、发送契约、Host 只读读取 | Contracts 定义 v1 codec、MIME schema 和可选 `references`；Host 接入 send/launch 的授权与受理，轻引用随输入持久化及读回，提供受控摘要和上下文读取。 | 核对普通发送、非 UUID、重复受理、来源失效与越权；使用真实 Host 接缝验证。 |
| S2 · flow：同构 Story | 用生产 TSX 表现复制动作、Composer 悬停/整块删除、消息跳转及归档/不可用状态；契约 fixture 覆盖状态。 | 按 [UI 设计](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md)在 Storybook 人工签字；双主题、桌面与窄屏观察焦点及可见反馈。签字前不接真实路由或 Host。 |
| S3 · flow：端到端接线 | 复制双格式并支持纯文本降级；在现有粘贴管线还原芯片，发送附结构化引用，Markdown 路由到受控导航，Provider/Agent 仅消费 Host 放行的只读内容。 | Desktop 4A 在真实 Host 完成复制、粘贴、发送、回放与跳转，并读回最终状态；同时验证归档、无权限、失效和普通链接路径。 |

## 验收与坐标

- 迁移基线：`milestone/m1.5` @ `ca9bd14b`；旧稿来源：`84ea119a`。
- 以 `plan` 维护本计划、`build` 承接获批实施、`verify` 写回验收证据；未知故障交 `debug`，有证据的重复漏检交 `evolve`。状态见 `pnpm pm:status` 和本地工作项；GitHub 为单向镜像。
- 文档迁移跑 `pnpm run check`（含 PM 校验）；未来实施内环使用 `pnpm run check:fast`，跨包与合入前运行 `pnpm run check && pnpm test`。Storybook 人工签字与 Desktop 4A 实页验收分别留证；Desktop 不新增自动化断言套件。
