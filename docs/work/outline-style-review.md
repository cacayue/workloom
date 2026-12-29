---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/755
---

# 对话目录收展与定位样式评审

## 验收标准

- [x] 人工确认单轮、多轮、窄屏下的目录位置、跳转与执行态。

## 执行步骤（Tasks）

- [x] 复用对话预览，保留同数据现版对照，仅在 Story 中挂载候选。

## 验收证据

- Storybook：Design-Only/Thread Stream & Navigation → Reading Outline Open、Closed、Single、Original。双主题 1440×900、400×900 收展与跳转见 .local/ui-inspect/run-d6MVSc。tokens:check、check:fast 与 storybook:build 通过。用户已确认本版，授权正式重构。

- [x] 正式阅读器共用 ReadingOutline，旧横杠与博客目录只供旧 Story 对照。UI 偏离：无；正式顶栏使用插槽，宽屏按阅读区定位。
- 首次反例：9 轮刚加载时点击第 3 轮，尺寸观察回调滚到底部，选中第 6 轮。内容重排时重新计算跳转目标，用户介入即取消跟随。相同操作复验第 3 轮；切到单轮只留开关。
- 隔离 Host、受控驱动：9 轮深色与 30 轮浅色，1700×880 和 400×850；24 轮分页跨页选第 3、30 轮，窄屏 Esc 还焦。仅使用测试提问，受控驱动无本地回答历史。

## RC.16 复核 · 已关闭

PR #757，2d903e00：单轮、多轮和窄屏目录已获用户确认；run-d6MVSc 双主题两尺寸交互无溢出，隔离 Host 的 9 轮首跳第 3 轮已纠正，30 轮跨页跳转及窄窗收展有实屏记录。
