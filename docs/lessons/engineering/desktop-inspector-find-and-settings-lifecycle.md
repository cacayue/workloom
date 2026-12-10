# 桌面端检查器、页内查找与设置面板的生命周期隔离

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D7（桌面端检查器、工作台设置与页内查找）
> **状态**：工程经验与自检清单（遵循 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 4A 验收边界）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 将 React Query 的 `dataUpdatedAt` 用作子树组件 `key`，导致每次重新获取数据就卸载重建整个视图（折叠态、滚动位置、一次性 ref 全部丢失）；
- `IntersectionObserver` 在懒加载失败后把失败 key 从 `seen` 集合中删除，导致任一依赖变动重建 Observer 时自动无限重试失败接口；
- 页内查找全量搜索数据模型但仅高亮已挂载 DOM，或在流式输出期间用 `MutationObserver` 对每个 token 触发 `scrollBy` 劫持用户滚动；
- 筛选页签切换静默回退到列表第一项，但父组件异步查询仍指向旧 ID，导致不同项目的 Git/Worktree 状态错配展示。

## 2. 已证实原因与源码证据

### 2.1 `DiffReview` 重挂载与失败补丁静默重放（P1）
- **源码定位**：[diff-review.tsx](../../../apps/desktop/src/features/inspector/diff-review.tsx)（约 L24–L38、L50）、[diff-tab-view.tsx](../../../apps/desktop/src/features/inspector/diff-tab-view.tsx)（约 L78–L104）。
- **机制事实**：
  1. `<DiffTabView key={result.dataUpdatedAt} />` 在刷新或 `refetchOnMount: "always"` 时销毁并重挂整个 Diff 视图，丢失 `showTree`、手动折叠状态 `collapsedAt` 与滚动位置，并重置 `handledRevealRef` 强制滚回旧 `focusPath`；
  2. 单文件补丁请求失败时 `seen.delete(path)`，而折叠/展开任意其他文件会重建 `IntersectionObserver` 并重新 `observe` 视口内所有未折叠文件，导致失败文件自动重发请求。

### 2.2 `ThreadFind` 跨窗口命中失联与流式滚动劫持（P1）
- **源码定位**：[thread-find.tsx](../../../apps/desktop/src/features/thread/thread-find.tsx)（约 L72–L75、L118–L145）。
- **机制事实**：
  1. `ThreadFind` 拉取全量无窗口限制的历史建立匹配索引，但 `useFindHighlight` 只查已挂载 DOM，命中已翻页或折叠条目时静默 `return`；
  2. 命中当前流式 `run` 时，`MutationObserver` 监听整棵子树，每个新 token 均触发 `locate()` 与 `el.scrollBy(...)`，强行拉回用户视角。

### 2.3 `OpenSettings` 与 `SettingsWorkspaceSection` 跨项目状态错配（P1）
- **源码定位**：[workbench-settings.tsx](../../../apps/desktop/src/components/workbench/workbench-settings.tsx)（约 L102–L110、L243–L265）、[settings-workspace-section.tsx](../../../apps/desktop/src/components/workbench/settings-workspace-section.tsx)（约 L56、L70–L73）。
- **机制事实**：`OpenSettings` 仅按当前 `id` 拉取 `useWorkspaceBranches`，却将 `projectGit`/`dirtySlots`/`slotsStatus` 无差别赋给所有项目；当活跃/归档页签切换使子组件静默回退到 `visibleProjects[0]` 时，父组件不知情，界面会把原项目的 Git 状态与未重置的 `branchPreservedReason` 错配渲染到新项目面板。

### 2.4 大 Diff/源码无缓存解析与滚动/附件小缺陷（P2）
- **源码定位**：[diff-file-body.tsx](../../../apps/desktop/src/features/inspector/diff-file-body.tsx)（约 L82–L199）、[inspector-tab-views.tsx](../../../apps/desktop/src/features/inspector/inspector-tab-views.tsx)（约 L59–L87）、[viewport-scroll-store.ts](../../../apps/desktop/src/features/thread/viewport-scroll-store.ts)（约 L115–L162、L202）、[use-attachment-input.tsx](../../../apps/desktop/src/features/thread/use-attachment-input.tsx)（约 L48–L53）。
- **机制事实**：`DiffFileBody` 每次父组件状态更新都无 `useMemo` 重跑 `parseUnifiedDiff`/`toSplitDiffRows`，且与 `CodeSourceView` 均直接全量渲染无虚拟化 `<table>`；`useReadingViewport` 直接 observe `view.firstElementChild` 在子节点替换时失灵；`useAttachmentInput` 释放报错在下次上传时未清零。

## 3. 推荐零破坏改法

1. **稳定组件 Key 与显式重试**：`DiffTabView` 改用稳定 `key={tab.id}`；`useDiffPatches` 失败项保留在 `seen` 中，通过显式 `retryPatch(path)` 按钮触发重试；`DiffFileBody` 用 `memo` + `useMemo` 缓存补丁解析，大文件设折叠/分批展开阈值。
2. **查找定位与流式解耦**：`useFindHighlight` 首次定位成功后停止自动 `scrollBy`，不与用户手动滚动冲突；对未挂载 DOM 的历史命中提供明确提示或触发加载窗口回调。
3. **跨项目查询严格按 ID 门控**：`OpenSettings` 对 `projectGit`/`dirtySlots`/`slotsStatus` 统一加 `project.id === id` 门控；页签切换或归档回退时同步调用 `onSelectProject` 并执行 `branches.remove.reset()`。
4. **独立回调 ref 与错误清零**：`viewport-scroll-store` 用独立内容节点回调 ref 挂载 `ResizeObserver` 并补齐 `providerThreadId` 键维度；`useAttachmentInput` 在新上传/重试入口清空旧错误。

## 4. 验证与后续自检清单

- **验收（Desktop 4A）**：`pnpm run check:fast` + 同构 Story 核验「Diff 刷新保留折叠态与滚动位置」「失败补丁不自动重刷」「流式输出期间查找不劫持滚动」「设置页归档/切页签无跨项目状态错配」+ `pnpm ui:inspect`。
- [ ] 是否误把请求时间戳（如 `dataUpdatedAt`）或易变临时状态当成了 React `key`？
- [ ] 懒加载 `IntersectionObserver` 是否保证了失败项仅靠显式 Retry 触发，而非随依赖重建反复重发？
- [ ] 当子组件因过滤条件静默回退选中项时，是否同步通知父组件并重置关联的异步变更状态？
- [ ] DOM `MutationObserver` 是否避免在流式高频更新中反复调用 `scrollBy` 抢占用户视口？
