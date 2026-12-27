---
milestone: M1.10
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/591
---

# 对话洞察重构：窗口和运行的同构 Story

衔接 [#581 展示修复](conversation-insights-presentation.md)，不覆盖其安装版验收。基线 `73ccfff9`。

产品负责人于 2026-12-25 批准设计候选 `0f7037c5`，授权接入正式路由和 Host。#591 合回 `milestone/m1.10` 时例外免独立 Agent 验真，保留全量工程门禁；合并后由人验收，工作项保持 `verifying`。该例外不适用于其他切片。

## 验收标准

- [x] Story 整段以最新窗口为主；选历史点、补页和查看运行不改顶部。未知不报百分比，断点不插值。
- [x] Story 本次常驻状态、时长、调用数和失败摘要；通知、重试、成员、审批与原消息各归其位，Diff 独立。
- [x] Story 同一行左键、右键或键盘打开单个锚定详情；切行不推移，内滚可复制，Esc 还焦，外点关闭，换线程或撤权不残留。
- [x] 产品负责人批准 Story 设计 `0f7037c5`。
- [ ] 正式接入、合回里程碑后人工验收。

## 执行步骤（Tasks）

- [x] 按 [重构计划](../plans/2026-12-25-conversation-insights/redesign.md) 制作 Story 和评审入口。
- [x] 完成候选开发自检；保留首次失败和同路径复验。
- [x] 接入正式双入口，沿真实 Host 路径做开发自检。
- [ ] 合回 `milestone/m1.10` 后交人工实机验收。

## 已批准的设计

[整段对话](http://127.0.0.1:6017/?path=/story/design-only-conversationinsights--overview) · [取消运行与工具失败](http://127.0.0.1:6017/?path=/story/design-only-conversationinsights--cancelled-run) · [成员协作（有委派）](http://127.0.0.1:6017/?path=/story/design-only-conversationinsights--collaboration)。
离线包和评审页位于本机 `~/.local/share/agent/artifacts/MyAgent/insight-dsh-1225/story-review/`。预览服务停止后，按 [Storybook 离线预览说明](../../apps/desktop/.storybook/README.md) 启动归档的 `storybook/` 目录。

[候选组件](../../apps/desktop/src/features/thread/conversation-insight-panel.tsx) · [Story 与入口](../../apps/desktop/src/stories/workbench/conversation-insights.stories.tsx)。

## 验收证据

### 正式入口接线

顶栏和消息结束卡复用批准的双视图。运行历史和较早观测分别分页；选旧运行不替换窗口首页。审批定位、成员原任务、队列和发送回执仍走原入口，文件差异保留独立标签。权限读回失败时撤下窗口、运行和详情数据。

UI 偏离：真实检查器沿用可调整的宽度和标签栏；本次运行恢复现有「更多运行操作」按钮，保留复制摘要、复制诊断和执行时间轴。Story 渲染同一按钮；执行时间轴入口仅在有正式检查器上下文时可用。其余沿用 `0f7037c5` 的双视图布局和详情交互。

开发自检记录在评审目录的 `integration/`：使用既有隔离库副本与实际 Host 检查顶栏、消息卡、趋势保留、成员原任务和独立 Diff。用隔离 Host 的受控 Provider 验证等待审批无结束卡、定位原审批并还焦，不提交选择。真实读口返回 404 时清除旧窗口和详情。首次编译问题与工具栏关闭焦点反例保留在该目录；它们不替代合并后的人工验收。

### 人工反馈修订

旧候选 `c3a6127f` 中，趋势下的日期行和上下文记录左击都没有打开浮层；普通预览含成员通知，整段有重复的累计用量链接，完成运行还会打开空用量。首次复现保留在评审目录的 `row-revision/first-feedback.json`。

日期和 Token 摘要没有单独的点击逻辑。所有详情行使用同一个整行按钮，右键与键盘也打开同一浮层；原成员入口单独操作。普通预览不再注入成员和通知，协作 Story 只在拥有委派的运行展示成员。整段删去重复运行链接，本次运行用量按 Run 与 Attempt 查历史页；没有可报告数据时只显示状态，读取失败可重新读取。

同候选在明暗主题及宽窄屏回放。日期正文、上下文标题、行内空白、图标、轨迹和用量均可打开；复制与原成员跳转各执行一次，Esc 回到触发行。用量验证了无数据、读取中、失败后重新读取和撤权；重试场景的两次历史尝试分别显示 9,200 与 24,130 输入 Token，不混入另一次运行的 64,823。开发取证见 `row-revision/final/`。

### 初版开发自检（`c3a6127f`）

- `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build` 通过。Story 双主题以 1440×900 和 400×900 检查；浮层另查 320×640。正式路由和真实 Host 留到签字后验收。
- 选历史点、补页、进入旧运行再返回，顶部一贯为 18.1%，选点、滚动位置及原运行行焦点保留。缺占用只显示 258,400 Token 容量，未定位丢样不连线。
- 右键「运行测试」看到退出码 1，换到「执行命令」看到退出码 127。桌面向左展开，窄屏翻到上下；侧栏滚动高度不变。浮层可用 PageDown 与滚轮读日志，复制包含第 40 条。验证了 Esc/Shift+F10、外点、切线程、撤权、重新读取、尝试切换、审批定位、成员返回和独立 Diff。
- 首次失败在 `check-fast-first.log`：Story 跨域引用 Diff，被 C11 拦下；组合移到工作台 Story 层。首次浏览器反例在 `gesture-first/`：时间线的裸工具 ID 未匹配已按尝试归属的历史记录。修正共享投影后，4 条调用显示为 3 行（合并两次读文件），两个失败的证据可分别读取。窄屏键盘滚动反例在 `gesture-projection/`；滚动移到含固定操作栏的浮层本体后，`gesture-final/` 的浮层 axe 检查无违规。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

旧轮、工具、用量、Esc 和归位已复测。0f7037c5 只签 Story，合并例外不代正式签字；待人工核对锚点、切行、内滚、撤权清除与返回。

## 2026-12-26 RC.9 独立验收（安装版 b4c3b819，Host 4a109244）

冻结历史补页从 37 增至 48 点，所选 22,346 从第 1 移至第 12，顶部仍为 36,476 / 258,400。Pi 副本五页 20 条无重复。真实 Codex 工具行鼠标及键盘只开一个详情，切行不移位，内滚可复制到底，Esc 还焦，换线程清空。隔离副本触发拒读后旧游标返回 404，浮层和运行行清空、提示获焦；解除标记后恢复 200，原 10 轮仍在。正式入口待人工签收。
