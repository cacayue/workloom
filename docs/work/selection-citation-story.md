---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/876
---

# 选文引用与批注 · P1 同构 Story 评审

[方案 A](../plans/2027-01-01-selection-citation/PLAN.md) · [Story](../../apps/desktop/src/features/thread/citation-review.stories.tsx) · [候选组件](../../apps/desktop/src/features/thread/citation-review.tsx)

## 验收标准

- [x] 人工确认划词浮层、右键、原地批注、草稿密度及回源体验。
- [x] 长摘录、失效快照、重试和只读场景已纳入本次确认版本。

## 执行步骤（Tasks）

- [x] 保留已制作的场景，在 [P0 清理](../plans/2027-01-01-selection-citation/PLAN.md#p0-先清理旧引用)退出条件通过后继续补齐。
- [x] 通过 Design-Only / Citation Review 保留 Review、Reading、Streaming 三场景，并新增 LongExcerpt、StaleSnapshots、HistoryRetry、ReadOnly 四个独立场景。
- [x] 人工确认对应版本后再安排正式输入器、Host 和回放接入。

## 验收证据

本地预览（`artifacts/selection-comment/story-p1/shell.html` 与 `artifacts/selection-comment/story-p1/site/`；旧壳 `artifacts/selection-comment/story/shell.html` 保留不动），发送与历史加载仅更新页面内状态。

### 本轮覆盖与自验结果

- **矩阵检查**：7 个场景 × 双主题（dark / light）× 宽窄屏（1440×900 / 400×900）共 28 组合，无横向溢出、零 `console.error`、零 `pageerror`；英文窄屏（400×900 light）抽检 review、streaming、stale-snapshots、history-retry 零溢出零报错。
- **Review（已有批注）**：点击第二条「30 分钟」精确高亮「02 可售库存」段落并出现「返回原位置」；`Shift+F10` 打开右键菜单，`ArrowDown` / `Enter` 进入编辑，空意见禁用保存，输入后 `Enter` 保存至第 3 条且视口不跳、自动滚动草稿列表；编辑已有批注按 `Esc` 取消不改原文不留空块；删除后点击「撤销」按原位置恢复；模拟发送后变为只读气泡。
- **Streaming（生成中权限）**：生成中第 2 轮首段浮层/右键均无「批注」仅保留「复制」「引用」；同一页面已结束第 1 轮仍可批注；引用按输入框记忆光标位置插入并保留前后文（`前文\n\n> 缓存失效检查清单\n\n后文`）；点击「模拟回答结束」后重新选中同一句开放「批注」。
- **LongExcerpt（长摘录展开）**：默认折叠（`aria-expanded="false"`），展开后完整换行可读（`aria-expanded="true"`），400×900 无横向溢出；已发送气泡同样可展开/收起。
- **StaleSnapshots（失效快照）**：点击「原文已改写」「存在多处匹配」「来源不可访问」三条均不猜位置（正文 `.bg-ink` 高亮计数均为 0），保留摘录快照并提示原因；正常对照摘录精确定位高亮（计数 1）。
- **HistoryRetry（加载重试）**：先输入草稿「保留我的草稿」，点击未加载出处首次模拟失败显示「历史读取失败，未跳转」及「重试」且完整保留草稿；点击「重试」加载第 1 轮回答、精确高亮「30 分钟」并显示「返回原位置」。
- **ReadOnly（归档只读）**：浮层与右键仅保留「复制」（无「引用」「批注」），底部无输入框。

### 首次发现与修复复验

1. 编辑弹窗使用 `<dialog open>` 未覆盖浏览器默认 `position: absolute`，导致确认/取消按钮脱离圆角外框背景 → 增加 `static` 类并放宽高度估算；复验确认 `saveInsidePopup: true`。
2. `HistoryRetry` 加载成功后 `active` 仍携带 `sourceState: "unloaded"`，导致正文未渲染高亮且卡片残留「位于未加载的历史分页」文案 → 加载成功后传 `{ ...item, sourceState: "ok" }` 并修正状态映射；复验 `loadedHighlight: "30 分钟"`、`staleMsgCount: 0`。
3. 「返回原位置」浮条使用固定 `bottom-[132px]`，高草稿框时压入卡片内部 → 改为阅读区容器内 `absolute bottom-3`；复验 `returnAboveComposer: true`、`staleReturnAboveComposer: true`。
4. **评审退回修复（HistoryRetry 按页加载与语义锚点返回）**：
   - 首次问题：原实现 `startHistoryLoad` 仅追加单条 `item.messageId` 且顶部按钮依赖 `items.find(...)`，导致 `u1` 提问仍隐藏、顶部提示残留，删除最后一条草稿或发送后顶部按钮失效；且「返回原位置」照搬加载前旧 `scrollTop`，前插历史后无法回到第 2 轮。
   - 修复：为 `ReviewMessage` 引入 `historyPage`（`u1`、`a1` 同归 `"page-0"`），顶部按钮改为从 `messages` 计算 `nextUnloadedPage`（独立于 `items`），统一按页加载整组消息；删除出错草稿时重置过期 `excerpt` 错误态；手动点顶部仅加载并通过 `useLayoutEffect` 按消息锚点补偿 `scrollTop` 保持第 2 轮位置不动；点击引用则加载前捕获 `u2` 语义锚点，重试成功后精确高亮目标句，点击「返回原位置」按 `u2` 锚点补偿回到第 2 轮原阅读位置；草稿滚动区增加 `overscroll-contain`。
   - 复验结果（`artifacts/selection-comment/story-p1/site/`）：
     - 删除最后一条草稿后顶部仍可用（`draftCount: 0` → `firstFailVisible: true` → 重试后 `ids: ["u1","a1","u2","a2"]`、`hasDuplicates: false`、`bannerVisible: false`、`articleHi: 0`）。
     - 模拟发送后顶部仍可用（`draftCount: 0` → `firstFailVisible: true` → 重试后 `ids: ["u1","a1","u2","a2"]`、`hasDuplicates: false`、`bannerVisible: false`、`articleHi: 0`）。
     - 手动点顶部仅加载且保持锚点（`400×600`：`before.u2RelTop: 94` → `after.u2RelTop: 94`，`deltaU2Top: 0`，`scrollTop: 0 → 450`，`articleHi: 0`）。
     - 点击引用首次失败保留草稿「保留我的草稿」，重试成功 `ids: ["u1","a1","u2","a2"]`、`hasDuplicates: false`、`bannerVisible: false`、`loadedHighlight: "30 分钟"`（高亮时 `scrollTop: 199`）；点击「返回原位置」后 `scrollTop: 450`（大于加载前 `0`）、`u2RelTop: 94`（`returnedDeltaU2Top: 0`）、焦点回到 `locate-draft-rt1`。
     - 窄屏长摘录展开与滚动（light）：`400×900`（`scrollHeight: 314, clientHeight: 306` → `scrollTop: 8`）与 `400×600`（`scrollHeight: 314, clientHeight: 204` → `scrollTop: 110`）均 `reachedBottom: true`、`excerptHasEndText: true`、`lastNoteFullyVisible: true`、`overflowX: false`、`composerVisible: true`、`sendVisible: true`。

### 未覆盖 / 已知待改进项

- 本轮为独立同构 Story 本地预览，未接入正式 Tiptap 输入器、真实 Host、持久化草稿回放、真实网络/撤权校验与 40 万字符 100 轮长对话；`IME` 组词保护仅按 `isComposing` 编码，未在真实中文输入法硬件会话中实测。
- 用户确认提问与回答版及暖灰引用、古铜批注配色 B，授权正式接入。
