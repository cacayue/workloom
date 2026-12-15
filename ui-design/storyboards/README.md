# 逻辑动画原型

[工作台设计（Storybook）](../README.md)审阅界面；Logic Studio（按需运行 `pnpm storyboards:build` 生成 `ui-design/logic-studio.html`）审阅一次业务动作如何跨越边界、改变状态。

在 `stories/*.story.json` 按 [StoryboardSpec](schema.json) 添加剧本。capabilityIds 填里程碑代码或 Feature ID（例如 `M1.6`、`M1.5/workbench-tools`）。用 reviewQuestion 明确要判断什么；lanes 为有序泳道名，entities 定义初始值。每条分支独立从初始值开始，逐步覆盖 stateChanges 中的键。payload 是供审阅的语义字段，不是完整抓包。guards 描述本步不能突破的条件。

implemented 表示分支均有实现依据；partial 只演示已落地的部分，在解说中写清缺口；proposed 表示规划，尚不存在的代码显示紫灯。锚点绿灯只表示文件及指定符号文本存在，不等于行为测试通过。

从仓库根运行 `pnpm storyboards:check` 检查结构、能力和路径；源码用仓库相对 path 和可选 symbol，文档可附 #标题（只核验文件）。运行 `pnpm storyboards:build` 将剧本与 player.html 模板合成为离线页面，不直接改生成文件。

在「Roadmap 演进」按里程碑查看能力和红线，点 S 编号回到对应剧本。里程碑和 Feature 直接读取本地记录，构建时校验架构引用和验收记录；工作项总览按 open、verifying、done 分列。「架构依赖边界」统计静态 import 和 re-export（含类型引用）；点击节点或箭头查看证据。虚线表示规划，不计入实际依赖。
