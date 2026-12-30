# 架构图示维护说明

[打开核心图示总览页](index.html) · [返回架构总览](../README.md)

本目录统一维护 Workloom 架构图示的可编辑源、导出 SVG/PNG 与静态阅读页。每张图严格标明「当前实现（As-Is）」或「目标架构（Target / Later）」，语义以所属专题正文为唯一维护源。

## 现行核心图示清单（默认入口）

图 1A 区分开发 HTTP 与[含客户端的 Linux deb](../01-technology-stack.md#本机客户端接入)，两者和 MCP 共享[运行详情查询](../11-observability.md#查询与运行详情)，权限分别核对。图中 MCP 连线表示工具调用与挂载，不表示 Runtime 构造协议服务。[Host 组合根](../../../apps/server/src/host-program.ts)为派发与 MCP 入口提供同一会话表，并在 HTTP 监听成功后发布端点。图 1A 和图 3 包含预设、底稿授权与派发查账。[当前工具范围](../09-delegation.md)区分普通、父级和直属子级会话。

| 组别 | 图示 | 状态口径 | 可编辑源 | 查看与导出 | 所属正文 |
| --- | --- | --- | --- | --- | --- |
| 图 1A | 当前实现系统图 | **当前实现（As-Is · 含条件性本机 CLI）** | [current-architecture.mmd](current-architecture.mmd) | [SVG](current-architecture.svg) · [PNG](current-architecture.png) | [00 总览](../README.md) · [代码地图](../codebase-domain-map.md) |
| 图 1B | 目标架构堆叠图 | **目标架构（含已交付与 Later 标注）** | [stack-draft.html](stack-draft.html) + [图标清单](icons/manifest.json) | [HTML](stack.html) · [浅色 PNG](stack.png) · [深色 PNG](stack-dark.png) | [00 总览](../README.md) · [01 技术栈](../01-technology-stack.md) |
| 图 2 | 输入受理、执行与恢复 | **当前实现（含插话未知）** | [runtime-execution-recovery.mmd](runtime-execution-recovery.mmd) | [SVG](runtime-execution-recovery.svg) · [PNG](runtime-execution-recovery.png) | [02 运行核心](../02-runtime-and-providers.md#发送原生回合与中断恢复) |
| 图 3 | 成员委派与回执核对 | **当前实现（含原键查账）** | [member-delegation.mmd](member-delegation.mmd) | [SVG](member-delegation.svg) · [PNG](member-delegation.png) | [09 委派](../09-delegation.md) · [09 协作](../09-collaboration.md) |
| 图 4 | 工作区并发与写入隔离 | **当前共享写入 vs 未来受控通道** | [workspace-concurrency.mmd](workspace-concurrency.mmd) | [SVG](workspace-concurrency.svg) · [PNG](workspace-concurrency.png) | [04 协作与并发](../04-collaboration.md) |
| 图 5 | 项目记忆与最佳实践闭环 | **历史与底稿已接线；前台直接提案与 Dream 补漏为 M1.11 目标** | [context-and-knowledge.mmd](context-and-knowledge.mmd) | [SVG](context-and-knowledge.svg) · [PNG](context-and-knowledge.png) | [07 知识与记忆](../07-knowledge-memory.md) |
| 图 6 | 设计交接三段式管道 | **目标架构（Later Canvas-Collab）** | [design-handoff-pipeline.mmd](design-handoff-pipeline.mmd) | [SVG](design-handoff-pipeline.svg) · [PNG](design-handoff-pipeline.png) | [10 UI 设计画布](../10-ui-design-canvas.md#三段式管道) |

正文内嵌 Mermaid 图（[09 三层架构](../09-orchestrator.md#总体架构与三层分层)、[10 三段式管道](../10-ui-design-canvas.md#三段式管道)）与上述导出图保持口径一致。

## 历史图存档（保留证据，退出默认入口）

以下早期图示出自 Issue #4 / #23 阶段，部分细节已被 M1.6–M1.7 实装与 ADR 0021/0022/0024/0031 取代。按证据留存原则保留原件不删除，但不再作为默认架构阅读入口：

| 历史图示 | 原件与导出 | 替代去向 |
| --- | --- | --- |
| 原图 01 · 研发流程图 | [delivery-flow.mmd](delivery-flow.mmd) · [SVG](delivery-flow.svg) · [PNG](delivery-flow.png) | 改读 [图 2 · 输入执行与恢复](runtime-execution-recovery.svg) 与 [02 运行核心](../02-runtime-and-providers.md) |
| 原图 02 · 协作泳道图 | [collaboration-swimlane.mmd](collaboration-swimlane.mmd) · [SVG](collaboration-swimlane.svg) · [PNG](collaboration-swimlane.png) | 改读 [图 4 · 工作区并发](workspace-concurrency.svg) 与 [04 协作专题](../04-collaboration.md) |
| 原图 04–06 · 知识旧图与旧阅读页 | [knowledge.html](knowledge.html) · [knowledge.md](knowledge.md) · `knowledge-{architecture,maintenance,lifecycle}.{mmd,svg,png}` | 改读 [图 5 · 项目记忆与最佳实践闭环](context-and-knowledge.svg) 与 [07 知识正文](../07-knowledge-memory.md) |

<a id="待更新项"></a>

> 原「待更新项」清单中的架构内容已同步至上述六组核心图与各专题正文；后续若新增或修改模块边界，须同批更新对应图源、导出与阅读页并核验实际渲染。

## 导出与重建命令

仓库内置渲染工具链位于 `.agents/servers/visual-answer-runtime/`，统一使用私有 `TMPDIR` 与本地 Chrome，不联网安装依赖：

### 1. 导出 Mermaid 图（`.mmd` → `.svg` + `.png`）

```bash
for name in current-architecture runtime-execution-recovery member-delegation workspace-concurrency context-and-knowledge design-handoff-pipeline; do
  node .agents/servers/visual-answer-runtime/diagrams/render.mjs mermaid \
    "docs/architecture/diagrams/${name}.mmd" \
    "docs/architecture/diagrams/${name}" \
    --browser /usr/bin/google-chrome --overwrite
done
```

> **规范 XML 序列化要求**：若在无独立 `visual-answer-runtime` 依赖的工作树内改用仓内 `mermaid` + `playwright-core` + 本地 Chrome 导出，**必须使用 `new XMLSerializer().serializeToString(svgEl)` 输出 `.svg`**（禁止直接取 DOM `outerHTML` 或未 XML 归一化的 HTML 片段，否则 `<foreignObject>` 内的 `<br/>` 会退化为非法裸 `<br>`，导致独立 XML 解析与浏览器直接打开报 `parsererror`）。导出后须用 `python3` `xml.etree.ElementTree.parse` 逐一验证全部 `docs/architecture/diagrams/*.svg`，并用 Chrome 直接打开新 SVG 核验文字可见且无 `parsererror`。

### 2. 构建与导出目标架构堆叠图（`stack-draft.html` → `stack.html` + `stack.png` + `stack-dark.png`）

```bash
python3 .agents/servers/visual-answer-runtime/stack/scripts/build.py \
  docs/architecture/diagrams/stack-draft.html \
  docs/architecture/diagrams/icons \
  docs/architecture/diagrams/stack.html \
  --fonts .agents/servers/visual-answer-runtime/stack/assets/fonts
```

随后用本地 Chrome / Playwright 整页导出浅色 `stack.png` 与深色 `stack-dark.png`（`data-theme="dark"`），保留标题、图例与完整图标。

### 3. 构建阅读总览页（`index.md` → `index.html`）

```bash
AM_NO_UPDATE_CHECK=1 AM_HOME="/var/tmp/workloom-2026121501/am-state" \
node .agents/servers/visual-answer-runtime/html/scripts/am.mjs render \
  docs/architecture/diagrams/index.md --no-open \
  -o docs/architecture/diagrams/index.html
```

许可说明：模板许可见 [STACK-LICENSE](STACK-LICENSE)，字体许可见 [Geist](OFL-Geist.txt) 与 [JetBrains Mono](OFL-JetBrainsMono.txt)。
