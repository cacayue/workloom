---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/859
---

# 隐藏回复底部没有文件信息的编辑记录

关联 #802。仅调整对话底部的工具记录，不改变快照采集及工具历史。

## 验收标准

- [ ] 无路径也无目标时不显示空行或空标题；混合记录保留有效路径和目标，操作栏照常可用。

## 执行步骤（Tasks）

- 过滤无内容的编辑项，核对全空、混合和仅有目标的展示。

## 验收证据

Chrome 390px 下加载 RunChangedFilesCard：三条空编辑只保留时间；键盘展开混合记录可见 demo.md 和 src/main.ts；仅有目标时可展开 README.md。待正式 Host 独立复验。
