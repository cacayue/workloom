# 架构图示

[打开三图总览](index.html) · [返回目标架构](../README.md)

图示描述目标架构。图 03 中的本机 Host、SQLite 输入队列及独立线程驱动已有实现：命令和快照走 oRPC HTTP，线程列表和单线程更新分别走 `/api/threads/stream` 和 `/api/threads/:threadId/stream`。终端与协作 WebSocket 属于后续通道。

| 图示 | 解决的问题 | 可编辑源 | 查看与导出 |
| --- | --- | --- | --- |
| 图 01 · 研发流程图 | 普通入口与可选开发流程如何分开 | [delivery-flow.mmd](delivery-flow.mmd) | [SVG](delivery-flow.svg) · [PNG](delivery-flow.png) |
| 图 02 · 协作泳道图 | 谁维护正文，谁保存文件，谁更新索引 | [collaboration-swimlane.mmd](collaboration-swimlane.mmd) | [SVG](collaboration-swimlane.svg) · [PNG](collaboration-swimlane.png) |
| 图 03 · 架构堆叠图 | 系统各层负责什么，集成能力位于哪里 | [stack-draft.html](stack-draft.html) 与 [图标清单](icons/manifest.json) | [HTML](stack.html) · [浅色 PNG](stack.png) · [深色 PNG](stack-dark.png) |

编排专题的[三层架构](../09-orchestrator.md#总体架构与三层分层)描述完整目标；[只读委派时序](../09-orchestrator.md#只读委派与结果回传)仅描述 M1.7 的只读复核路径，不代表全部派发能力。两图的 Mermaid 源码与正文同处维护。M1.8 增加[预设与 Plan 派发](../09-orchestrator.md#执行预设与计划派发)、成员索引和[可选底稿](../09-orchestrator.md#共享工作底稿)，底稿不负责通信或调度；[分期和编排器完成条件](../09-orchestrator.md#分阶段落地路线)区分 M1.7 委派、M1.9 主子线程切换、恢复与接管与之后的 A2。审查按项目规则和 Skill 执行。

知识专题另提供[图 04–06 阅读页](knowledge.html)。

| 图示 | 内容 | 源文件 | 预览 |
| --- | --- | --- | --- |
| 图 04 | 知识与记忆系统架构 | [Mermaid](knowledge-architecture.mmd) | [SVG](knowledge-architecture.svg) · [PNG](knowledge-architecture.png) |
| 图 05 | 项目资料维护流程 | [Mermaid](knowledge-maintenance.mmd) | [SVG](knowledge-maintenance.svg) · [PNG](knowledge-maintenance.png) |
| 图 06 | 当前正文生命周期 | [Mermaid](knowledge-lifecycle.mmd) | [SVG](knowledge-lifecycle.svg) · [PNG](knowledge-lifecycle.png) |

三图含义由[知识专题](../07-knowledge-memory.md)维护。
生命周期图表达操作过程，不引入文档审批状态。
图 04–06 使用下述 Mermaid 命令，替换对应源文件与输出前缀即可。
知识阅读页使用下述 HTML 命令，将 index.md/index.html 替换为 knowledge.md/knowledge.html。

总览页面源文件为 [index.md](index.md)。
流程含义由[运行核心与可选流程](../02-runtime-and-providers.md)维护。
泳道含义由[协作专题](../04-collaboration.md)维护。
堆叠图的层次职责由[架构总览](../README.md)维护。

## 阅读约定

- 流程图的菱形表示条件分支。
- 流程图的虚线表示有条件的后续动作。
- 泳道的四列表示责任边界，编号表示交接顺序。
- 泳道展示普通文档维护，不是强制阶段；运行异常规则由专题 02 维护。
- 堆叠图表示逻辑分层，不表示五组微服务或每条 API 调用。

泳道使用 Mermaid `block-beta` 固定列布局。
此布局避免自动排列把参与者和交接顺序打乱。
语法依据见 [Mermaid Block 文档](https://mermaid.js.org/syntax/block.html)。
导出已在 Mermaid CLI 12.2.0 / Mermaid 11.17.2 下检查。
不支持该语法的 Markdown 阅读器可直接打开 SVG 或 PNG。

## 待更新项

[Issue #23](https://github.com/cacayue/workloom/issues/23) 将目标收敛为 Agent 驱动的 ToB 1–3 人交付工厂，并更新 M1–M4 分期。图 03 已同步当前通信与持久化方式，以下设计细节仍待补充；阅读页已提示差异，正文为维护源。

| 图示 | 待补充内容 | 当前阅读边界 |
| --- | --- | --- |
| 图 01 · 研发流程 | 决策卡片、Dev 的 EvidenceRef 门禁、目标清单与待我处理分栏及可选模型路由 | 本地 Markdown 台账与外部可选合同分开；派发不是强制研发入口，人类作业务取舍与验收；现有完成条件按专题 02 解释，不增加普通对话门禁 |
| 图 03 · 架构堆叠 | 宿主资源与执行编排的细分、Composer/源码/预览分工、设计画布回嵌（`design-studio` 经 `StudioHostAdapter`）与开发侧 DesignLinter、画像驱动 Bootstrap、M1–M4。原待补的「三源画布、组件感知 Inspector」已由 [ADR 0022](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 取消，不再补画 | 生产代码以项目源码为准，设计基准以交接包为准，不依赖矢量编辑 SDK；首版为单 Host + Git 分支协作；Yjs/Awareness 与多人权限属于后续，M5 仅条件评估 |
| 图 04–05 · 知识架构与维护 | FTS5 + AST 本地无模型筛选、项目/全局两层知识、项目画像→经验匹配→接入确认、规则与实现偏差及规则变更 Diff | Agent 分析仍消耗 Token；规则 Diff 在保存后供任务验收，不阻断召回；接入确认不转化为知识审批 |
| 新增 · UI 设计画布管道（尚无静态图） | 「工具 1 `design-studio` → `design-handoff/<feature>/` → 工具 2 开发侧中间件」三段式管道、PNG 对比与 `review-diff.md` 回路、`LocalHttpStudioAdapter` / `WorkloomThreadStudioAdapter` 单缝回嵌。是否单独成图或并入图 03，由重绘时决定 | 目前只有 [10 UI 设计画布](../10-ui-design-canvas.md#三段式管道)内嵌的 Mermaid，未导出 SVG/PNG，也未加入本目录图示表；以专题正文为准 |
| 三图总览 [index.md](index.md) / index.html | 阅读目录已同步编排器分期与[设计交接](../10-ui-design-canvas.md)入口；静态图仍保留原布局 | 当前执行边界以专题 02、09、10 为准 |

本轮另补规则—方法—检查—证据关系：图 01 待展开本次采用记录、候选适用性和完成前校验；图 03 待展开项目绑定与统一检查执行；图 04–05 待展开规则、实施位置、检查证据和反例经验的关联。DesignLinter 作为开发侧项目检查，与验收视图消费同一记录，不画成独立门禁核心，也不画进设计画布；画板版本与代码候选须分别标明。

[Issue #26](https://github.com/cacayue/workloom/issues/26) 更新知识保存的可见性、业务效力及原生历史所有权。图 04–06 保留历史版本，当前三方所有权与维护流程以[知识专题内嵌图](../07-knowledge-memory.md#系统组成与三方所有权边界)为准。

图 02 与图 06 仍可用于理解文件操作和生命周期，不表述业务决定何时适用。重绘时由对应图示 owner 同步原生源、SVG/PNG 与阅读页，并检查实际呈现；不得把本轮文字检查记为图形已更新。

## 更新流程图与泳道图

1. 修改对应 `.mmd` 原生源。
2. 将 `VISUAL_ANSWER_ROOT` 指向已准备的 visual-answer Skill。
3. 在仓库根目录运行导出命令。

```bash
node "$VISUAL_ANSWER_ROOT/runtime/diagrams/render.mjs" mermaid \
  docs/architecture/diagrams/delivery-flow.mmd \
  docs/architecture/diagrams/delivery-flow \
  --browser /usr/bin/google-chrome --overwrite

node "$VISUAL_ANSWER_ROOT/runtime/diagrams/render.mjs" mermaid \
  docs/architecture/diagrams/collaboration-swimlane.mmd \
  docs/architecture/diagrams/collaboration-swimlane \
  --browser /usr/bin/google-chrome --overwrite
```

4. 检查标签、箭头、责任边界和异常分支。
5. 同步所属正文和总览页面。
6. 将机器路径渲染报告留在本地证据目录。

`--overwrite` 只用于重新生成本人维护的派生文件。
渲染报告成功不等于视觉检查通过。

## 更新架构堆叠图

1. 修改 `stack-draft.html`。
2. 在仓库根目录构建页面。

```bash
python3 .agents/servers/visual-answer-runtime/stack/scripts/build.py \
  docs/architecture/diagrams/stack-draft.html \
  docs/architecture/diagrams/icons \
  docs/architecture/diagrams/stack.html \
  --fonts .agents/servers/visual-answer-runtime/stack/assets/fonts
```

3. 使用已准备的 Chrome 导出整页预览。

整页截图保留标题、图例与完整图标。
本机裁剪截图曾遗漏 SVG 图标，不用该结果替代完整导出。
4. 检查浅色和深色预览中的文字、图标与边界。
5. 同步总览的图示说明。

导出复用 visual-answer 的 Stack 模式。
图标是通用符号，不是品牌标识。
模板许可见 [STACK-LICENSE](STACK-LICENSE)。
字体许可见 [Geist](OFL-Geist.txt) 与 [JetBrains Mono](OFL-JetBrainsMono.txt)。

## 更新三图总览

1. 修改 `index.md`。
2. 使用 visual-answer 的 HTML CLI 构建页面。

```bash
AM_NO_UPDATE_CHECK=1 AM_HOME="$PWD/.local/issue-4/am-state" \
node .agents/servers/visual-answer-runtime/html/scripts/am.mjs render \
  docs/architecture/diagrams/index.md --no-open \
  -o docs/architecture/diagrams/index.html
```

3. 保留图示完整比例，不裁掉流程节点。
4. 检查本地图片与链接。
5. 使用宿主预览检查实际呈现。

输出保持本地，不自动打开浏览器或安装依赖。
迁移宿主时重新确认浏览器路径与渲染依赖。
