---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/840
---
# 侧栏会话标题在快捷操作出现时保持原位
## 验收标准
- [ ] 鼠标移入、移出或键盘聚焦时标题宽度、换行和行高不变，时间与操作互换，成员计数仍可见。
## 执行步骤（Tasks）
- 仅调整桌面侧栏会话行，复核窄栏和运行状态。
## 验收证据
用户截图：第一行末尾从“当前项”变为“当前”。
Chrome 离屏 Story：228、280、340 px 下普通行标题宽度分别保持 115、167、227 px；228 px 运行和成员夹具分别保持 119、97 px。移入、移出、Tab 聚焦行高均为 48 px。待真实 Host 复核。
