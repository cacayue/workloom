---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/541
---

# UI 设计自审与独立体验 · 本地编号 2026122401

## 验收标准

- 复用现有 Story 自审和真实界面验收，能识别[短窗审批误点](workbench-focus-density.md)与提前获知路径的误判，不增加评审阶段或门禁。
- J-SET-02 区分项目覆盖与继承；J-SET-04 与[设计契约 §4.4](../../ui-design/DESIGN.md)一致，保留五区操作、退出和保存读回。

## 执行步骤（Tasks）

- [x] 修订设计与验收指引，对照反例和合理替代路径检查。

## 验收证据

对照 #495：范围被遮住时先展开与直接提交可区分，已看清范围时不要求二次确认。已知步骤不能证明首次找到入口。设置卡对照项目设置文案与窄屏换行契约。下次适用交付再看实际收益。

`git diff --check` 通过。主仓首次快检因[本机 humanizer-zh 链接](home-humanizer-link.md)被技能扫描拒绝；恢复普通目录后，主仓 `pnpm run check:fast` 通过（conventions、skills:check、storyboards）。
