---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/665
---

# 窄窗内保留双语会话标题与正确的平台提示

## 验收标准

- [x] 同一窗口切换中英，在 320、360、400px 下能辨认当前会话，收尾与恢复可达且不串会话；运行时保留禁用原因，宽窗保留全称。
- [x] 侧栏展开和收起、右侧工作面和新建对话的快捷键提示与本平台的快捷键页及实际操作一致。英文检查器对话框使用英文可访问名称。
- [x] 从成员历史切入，正反向键盘聚焦时能看见「对话洞察」和关闭键，不代替用户选中。表单、代码、混排数字仍可读。

## 执行步骤（Tasks）

- [x] 用真实工作台同窗换语言，再改变窗口宽度、历史状态和键盘切入位置，分清实际遮挡与原本可用的情形。
- [x] 同构 Story 对照原版与 V1，在用户选定之前保留正式顶栏。
- [x] 按签字版接入，复用快捷键数据、翻译和标签焦点处理。在新隔离 Host 和干净客户端独立验收。
- [ ] 合入后人工验收：缩窄英文工作台，检查会话名、收尾和恢复操作的完整提示，再切回中文。

## 验收证据

第 26 批 · 2026-12-27。证据在本机 typography-reading/workloom/reading-21/09-locale/。门店结算项目的「四月对账与交易明细」在 360px 英文窗口下只有 37.4px，切到已收尾的同一会话后只剩 26.8px。320px 时均为 0，400px 均能读全。中文标题在 326px 已能读全。Linux 实按 Ctrl+B、Ctrl+N、Ctrl+反斜线有效，四处提示却写了 ⌘。英文外层对话框仍叫「检查器」。见 audit.md、lifecycle.json、edge/active.json。

400px 时，同一排标签从末尾进入后第一项可见；从 d4 切到 d1 后按 Tab，首项的 68px 中文按钮和 126px 英文按钮都只露出约 9px。焦点虽在原按钮上，文字实际不可见。见 edge/{zh,en}-{focus,partial}.json。

**用户已选右侧 V1，并授权接入与独立验收（2026-12-27）。** Story `design-only-bilingual-thread-header--before-after`，组件 features/thread/thread-lifecycle-action.tsx；真实顶栏组合在 components/workbench/bilingual-thread-header.stories.tsx。归档见 09-locale/story/source/、preview/ 和 answer.html。原型与正式界面使用同一 WorkbenchTopBar。320px 英文标题从 0px 到收尾 93px、恢复 82px，360px 为 133px、122px，400px 和 560px 恢复两种动作全称。中英文、两种主题和禁用状态见 story/。首次复核时标题层级错误已修；签字时 addon 双主题 0 违规，1 种待判：原版及候选标题容器带 aria-label 但角色为 generic，在接入时补全分组语义。键盘与长标题见 story/{en,zh}-{key,hover}.json。组件初稿曾逆向导入工作台，组合已移回工作台层；并行计划文档锚点暂缺，恢复后原门禁通过。见 gates/header-v1-fast.log、header-final-fast.log、header-final-recheck-fast.log。

**接入与自查。** 复用签字版 ThreadLifecycleAction 和同一顶栏；UI 偏离：无。四处键帽和快捷键页共用平台映射。窄窗第二次 Ctrl+反斜线曾未关闭工作面，修复外层对话框的焦点归属后，按键可关闭并还焦，设置仍拦截。新建英文提示曾越界 8px，现受可用宽度约束。键盘进入非成员标签时整组滚入视野。详见 formal/verdict.md。命名区域接入后，Story 六个副本名称重复，见 formal/landmarks-before.json；只在对照样例中补上版本和场景。修正后双主题 0 违规、0 待判，见 formal/story-addon-r4.json、integrated-inspect/run-ujNYRg 和 integrated-inspect-keys/run-RHuwru。

**独立验收通过。** 正式工作台 index-DYALCa7t.js，独立 Host build c138ee03，25 项迁移一致。两轮收尾与重开仅更新原线程；新 Host 和空客户端恢复中文、浅色主题和已收尾会话。Linux 四处提示、按键页、工作面开关与设置拦截一致。400px 窗口从 d4 切回 d1，正反 Tab 聚焦首项和关闭键时不改变选中项；英文按钮内部仍省略，名称完整。另用本地命令读取四月预览，运行中双语禁用、成功后恢复。根检查 6 项、已有测试 436 项通过。见 independent/answer.md、before-restart.json、after-restart.json、65-live-read.json 和 66-finish.json。系统与应用缩放下正文和输入区的垂直空间另见 short-window-reading。

## RC.16 复核 · 转入 A2

68e1a16e 的双语顶栏独验：320px 英文标题从 0 恢复至 93/82px，收尾、恢复、平台快捷键和焦点均已验证。

下一步：用户合入后在窄窗由英文切回中文，核对会话名、完整操作提示、运行中禁用原因及收尾与恢复对象。
