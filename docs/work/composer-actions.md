---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/747
---

# 输入框右侧动作与带稿停止

## 验收标准

- [x] 正式对话运行中空稿右侧红色停止；键入或附文件切换引导或排队，清空恢复。切换修饰键只在允许引导时生效，图标、提示及实际投递一致。
- [x] 带稿或编辑队列时从状态行停止原运行，重读终态和草稿，无额外派发。空框 Enter 不停止，停止后 500ms 连点不误发。取消待启动与停止运行区分。
- [x] 空闲发送、禁用、提交中、保存编辑、暂停恢复、失败重读按原语义；双主题窄屏可操作。

## 执行步骤（Tasks）

- [x] 基线 f24bf0d7。复用 composerAction 和 ComposerPrimaryAction，在 TiptapComposer 同构 Story 评审。优先显示实际动作，避免第二个常驻工具栏按钮。
- [x] 签字后从 composer.tsx 移除显示覆盖和左侧停止，沿用原控制目标与防重入。保留手动继续。Host、协议与历史数据不变，不因超时臆测成功。
- [x] 快检、独立全检与真实 Host 旅程，读回运行、投递记录与草稿后合入 milestone/m1.10。出现误发退回原组件接线。

## 验收证据

v1：features-thread-tiptapcomposer--run-actions。浅色 1440×900 和深色 400×900，空稿停止→输入引导→Ctrl 排队→状态行停止→发送，草稿保留。Story 模拟回执，用户已批准 81b95946，正式接入 UnifiedComposer。

独立验收：16c2024a 正式对话首次悬停无提示。14bbfeb5 稳定触发器后，隔离真实 Host、Desktop 和受控驱动复验通过。空稿停止、附件、双向 Ctrl 切换和受限命令的图标、提示与实际投递一致。停止读回 cancelled，编辑及丢回包刷新保稿，无额外派发；空框 Enter、500ms 连点保护、恢复队列、手动继续和双主题窄屏通过。待启动取消前后执行尝试均为零。

独立 check 6/6。[远端默认 CI](https://github.com/cacayue/workloom/actions/runs/52498989394) 通过。本地默认并发 P15 两次分别为 6928ms、5172ms，均超过 5000ms。14bbfeb5 仅限制 VITEST_MAX_WORKERS=2，原预算、零重试，43 文件 436/436 通过。并发争用未确证。独立取证目录 .local/verify/747-14bbfeb5（验收树），保留 l2.log、workers2.log 和 hints.png。
