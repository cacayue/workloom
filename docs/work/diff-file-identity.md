---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/666
---

# Diff 折叠时辨认同前缀与同名文件

## 验收标准

- [x] 在真实 Git 工作区折叠所有文件，不展开文件树即可分辨同前缀、同名异目录、超长名称和中文路径；核对文件扩展名、重命名与短文件。
- [x] 窄窗、默认侧栏和宽栏中，完整路径可查，键盘可切换；复制、打开源文件及补丁与目标文件一致。
- [x] 同窗同数据双主题 Story 经人工选版后才接入正式工作台；独立验收在新隔离 Host 中从正式入口重走。

## 执行步骤（Tasks）

- [x] 从工作台检查折叠行、文件树和原路径入口，记录不改也能辨认的反例。
- [x] 复用检查器、既有按钮和路径数据，只调整文件身份展示，提交同构候选供评审。
- [x] 经确认后接入，保留原回调和文件身份；按[工作台工具旅程](../../.agents/skills/verify/features/workbench-tools.md)核对同次操作与文件读回。
- [ ] 合入后人工验收：在窄栏中从折叠标题区分同名文件，用键盘查看完整路径并打开目标文件。

## 验收证据

2026-12-27 · 基线 4cdfecde。隔离工作区九条真实路径中，两条用量路径均需超过 330px。360px 窗口和默认侧栏分别只剩 126px、210px。文件树和键盘能选对并打开，短名本就完整；折叠时两行相同。

2026-12-27 用户确认右侧 V1，已接入[正式标题](../../apps/desktop/src/features/inspector/diff-file-header.tsx)和[同构对照](../../apps/desktop/src/features/inspector/diff-identity-header.stories.tsx)，Story ID `design-only-diff-file-identity--before-after`。中文浅色、英文深色下核对 276/316/400/680px 面板。修正初稿大数挤压和可访问名称不匹配后，快检、令牌、双主题 Accessibility、键盘和复制回放通过。评审和首次失败记录见本机 typography-reading/workloom/reading-21/01-diff 与 gates。独立验真通过：构建 3c8d5246、实例 f3dcf1c0，25 项迁移一致。360px 窗口、400/680px 侧栏与明暗主题下，12 项真实工作区 Git 变更（含两项 R095）逐一比对磁盘、剪贴板、补丁和源码。键盘切换及缺失文件恢复通过。全检六项、43 文件 436 测试通过。逐文件记录见 01-diff/independent/readback.tsv 与 verification.md。此结论限工作区差异，不外推到无快照的逐轮模式。

## RC.16 复核 · 转入 A2

9509dec6 对应的 01-diff/independent/readback.tsv 核对 12 条真实 Git 变更，折叠行、剪贴板、补丁及源文件目标一致。

下一步：用户在窄栏折叠所有文件，不展开树即可区分同名异目录和长路径，再用键盘查看完整路径并打开目标文件。
