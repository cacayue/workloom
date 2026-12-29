---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/747
---

# 输入框右侧动作与带稿停止

## 验收标准

- [ ] 正式对话运行中空稿右侧红色停止；键入或附文件切换引导或排队，清空恢复。切换修饰键只在允许引导时生效，图标、提示及实际投递一致。
- [ ] 带稿或编辑队列时从状态行停止原运行，重读终态和草稿，无额外派发。空框 Enter 不停止，停止后 500ms 连点不误发。取消待启动与停止运行区分。
- [ ] 空闲发送、禁用、提交中、保存编辑、暂停恢复、失败重读按原语义；双主题窄屏可操作。

## 执行步骤（Tasks）

- [ ] 基线 f24bf0d7。复用 composerAction 和 ComposerPrimaryAction，在 TiptapComposer 同构 Story 评审。优先显示实际动作，避免第二个常驻工具栏按钮。
- [ ] 签字后从 composer.tsx 移除显示覆盖和左侧停止，沿用原控制目标与防重入。保留手动继续。Host、协议与历史数据不变，不因超时臆测成功。
- [ ] 快检、独立全检与真实 Host 旅程，读回运行、投递记录与草稿后合入 milestone/m1.10。出现误发退回原组件接线。

## 验收证据

v1：features-thread-tiptapcomposer--run-actions。浅色 1440×900 和深色 400×900，空稿停止→输入引导→Ctrl 排队→状态行停止→发送，草稿保留。Story 模拟回执，用户已批准 81b95946，正式接入 UnifiedComposer，待独立验真。
