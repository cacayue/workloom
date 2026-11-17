---
template: doc
theme: shadcn
title: Workloom · 双布局工作台
subtitle: T3 规则提炼后的 OpenPencil 设计 · Issue 2 · 等待评审
cols: 1
---

## A 通用工作台：对话推进，右侧查看成果

T3 当前参考快照没有产品级 DESIGN.md。规则分布在 web-ui.md、主题 tokens 与控件源码。

Workloom 继承安静的中性外壳和紧凑控件。业务决定集中到输入附近，右侧保留可检查的契约。

![业务设计与契约](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/02-business.png)

## B UI/UX：上方画布，下方完整对话

保留图层、选区、批注和版本确认。画布与对话独立滚动，共用项目与任务。

![UIUX 画布与对话](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/04-design.png)

## C 专业入口更轻，任务组织不变

减少大标题与卡片边框。保留四个专业工作台、项目树，以及接口和页面各自的依赖。

![工作台入口](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/01-workbenches.png)

![项目计划与依赖](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/05-project.png)

## D 记忆可审核，执行有状态

记忆保留来源与确认。开发区分运行状态与任务状态，不把执行结束当作验收。

![记忆候选与确认](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/06-memory.png)

![开发与变更](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/03-development.png)

![共享组件与状态](/home/cacayue/Workspaces/MyAgent/ui-design/features/workbench/previews/07-components.png)

[共享 DESIGN.md](../../../system/DESIGN.md) · [打开可编辑原件](../source/workloom.fig) · [阅读交互说明](../interaction.md) · [设计入口](../README.md)

画面数据均为示例。各画板展示不同阶段，不代表真实执行结果。
产品代码、插件联动、键盘和窄屏交互尚未实现或验证。
