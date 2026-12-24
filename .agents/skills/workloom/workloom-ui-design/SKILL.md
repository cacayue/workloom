---
name: workloom-ui-design
description: 对已确认需求制作同构页面 Story，停在人工签字。签字后接线用前端。
---

# 从用户任务到可签字的页面

## 先定范围

只问方案就给观察、影响与推荐，不做候选。文案、间距微调由前端核对相邻布局与可达性；若改变语义或遮住关键信息，不按微调处理。新增默认信息先核批准范围；交互（含悬浮）、布局或状态矩阵变更重审。对象、权限或失败后果未定退 plan。

## 决定默认显示什么

沿[界面地图](../../../../ui-design/README.md)与指定参考走入口到返回。同数据同窗口比较前后。试删一项：不影响判断、操作、风险或找证据就不常驻。讲后果和恢复，不直译内部状态。收起进度再找过程、决定与结果；切换和并发查剩余请求、草稿、焦点与归属。

## 制作同构候选

草图只比方向。试验分支按[设计](../../../../ui-design/DESIGN.md)、词典和生成 Token，用 docs-list/docs-show 或 components/ui 找真实原语，按 componentPath 导入，缺口才扩 CVA。页面与同目录 Story 共用未来路由 TSX，仅传输边界注入 contracts 校验的 fixture。play 只操作查询等待，禁断言、mock、金图、真实 Host、数据库和业务写入；不改保护基线。

## 送审前，找一个能推翻设计的反例

根跑 pnpm tokens:check、pnpm run check:fast、pnpm storybook:build && pnpm storybook:preview。双主题实看默认、加载、空、失败重试、长文本及 a11y。用 pnpm ui:inspect --story <id> --snap --tree --viewport 1440x900,400x900，加 --script 回放连续操作。

在同一 Story 里按实际尺寸自审整屏：第一眼能否看出操作对象、当前值和下一步？看字重、间距、对齐和焦点边线是否让主次更清楚。选最容易误判的一步，查动作前的判断依据、途中的遮挡和返回后的状态。

误导、串写、阻断、丢失或实证偏差先修，同条件复验和查相邻功能；受阻留反例及恢复条件。按[交接](references/page-story.md)等人签对应版本，另需开发权。
