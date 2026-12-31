---
milestone: M1.11
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/845
---
# 会话目录悬停时保持短线稳定
## 验收标准
- [x] 普通和窄栏悬停均无背景块，当前轮保留强调色，点击返回对应轮次。
## 执行步骤（Tasks）
- 仅调整折叠目录短线的悬停反馈，保留点击区域。
## 验收证据
Chrome 离屏组件实测：深色悬停第三项，普通和窄栏线宽为 8 和 4 px，背景透明；浅色悬停当前项保持橙色。点击分别回传索引 2 和 6。
