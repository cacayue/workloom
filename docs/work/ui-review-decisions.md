---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/541
---

# UI 设计自审与独立体验 · 本地编号 2026122401

## 验收标准

- [x] 复用现有 Story 自审和真实界面验收，能识别[短窗审批误点](workbench-focus-density.md)与提前获知路径的误判，不增加评审阶段或门禁。
- [x] J-SET-02 区分项目覆盖与继承；J-SET-04 与[设计契约 §4.4](../../ui-design/DESIGN.md)一致，保留五区操作、退出和保存读回。

## 连续操作与恢复

沿原有五个阶段检查用户如何判断结果并继续操作。用 [#601](feedback-recovery.md) 区分写入成功、结果未知和刷新失败，用 [#608](conversation-status-line.md) 区分准备与排队。已知案例只用于回归；下一次独立体验再观察能否提前发现新的误判。不新增门禁或修改产品界面。

## 执行步骤（Tasks）

- [x] 修订设计与验收指引，对照反例和合理替代路径检查。

## 验收证据

对照 #495：范围被遮住时先展开与直接提交可区分，已看清范围时不要求二次确认。已知步骤不能证明首次找到入口。设置卡对照项目设置文案与窄屏换行契约。下次适用交付再看实际收益。

`git diff --check` 通过。主仓首次快检因[本机 humanizer-zh 链接](home-humanizer-link.md)被技能扫描拒绝；恢复普通目录后，主仓 `pnpm run check:fast` 通过（conventions、skills:check、storyboards）。

连续操作续作：核对[体验参考](../../ui-design/ux-reference.md)的 50 个术语和新增链接，快检通过（conventions、skills:check、tokens、storyboards）。已知案例不计作独立体验。

### f998290c 独立复核

UI 设计技能第 24 行与 verify 第 13 行区分已知路径回归和首次发现。features/settings.md 第 14、16 行分别覆盖项目继承与覆盖、设计契约 §4.4 的五区操作及退出和保存读回。
