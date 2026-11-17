---
name: frontend-design-guidance
description: Evaluate existing Web and Touch pages against applicable design rules, or guide their design and implementation using design-engineering, Apple, mobile-web, and motion references. Supports read-only evaluation and development guidance, independently or within rd-harness UI, Develop, and Accept.
---

# Web 与 Touch 评估与开发指导

按当前页面和阶段选择参考，评估已有页面或指导设计与实现。Touch 的后续体验改进以 Apple 设计原则为主要指导，同时保留 66Cafe 品牌识别和共享设计系统。

## 选择模式

| 用户意图 | 模式 | 行为 |
| --- | --- | --- |
| 评估、检查是否符合规范、分析现状、审查页面或候选设计 | **评估** | 默认只读，按 [页面评估](references/evaluation.md) 确定范围、查证规则与证据，区分规范问题、体验建议和待验证项 |
| 设计新页面、实现交互、修改页面、修复已确定的问题 | **开发指导** | 按 [开发指导](references/development-guidance.md) 选择参考，在授权范围内提出设计或指导实现 |

按明确意图选择；“评估后修复”先形成评估结果，再仅处理已授权的修复范围。只有评估请求时不自动修复。纯文案、数据或后端修改不因本技能而升级为整页评估。

独立评估已有页面不要求 Initiative、PM approval 或 `uiRef`；缺失页面专属设计时，可按已知适用规范评估，并标注无法核对的页面专属要求。在 rd-harness 内使用时沿用当前阶段的输入、授权和裁决规则。

## 选择参考

先读目标仓库 `DESIGN.md` 和前端标准；目标页面已有已接受设计时一并读取。UI 阶段的新页面以当前已批准的产品/Surface 输入及可用实现为依据，不要求尚未生成的 `uiRef`。Touch 同时读取 `docs2/design/touch-console/README.md` 及其中与任务相关的文档。

| 当前问题 | 按需读取 |
| --- | --- |
| 页面层级、组件反馈、交互细节 | [设计工程](references/design-engineering.md) |
| Touch 设计或体验改进；Apple 交互原则 | [Apple 设计](references/apple-design.md) |
| 触摸、移动视口、安全区、键盘、滚动 | [移动 Web](references/mobile-native.md) |
| 跨页面组件、留白、图标与状态漂移 | [一致性检查](references/ui-consistency.md) |
| 底部遮挡、安全区责任与键盘叠加 | [专项审计](references/safe-area-audit.md)，通用平台依据沿移动 Web |
| 已确认需要新增或调整的动效 | [动效实现](references/animation.md) |
| 评审交互或动效改动 | [动效审查](references/animation-review.md) |

涉及可见元素取舍时，先按根 [DESIGN.md 的 Visible Content](../../../../DESIGN.md#visible-content)
判断必要性，再处理层级、归属或重复；不因元素未在请求中逐项列出而删除必要的状态、错误、风险或可访问性信息。

只读取能改变本次决策的参考。完成项目资料读取后，Touch 评估、设计和体验改进在本技能参考中优先读 Apple，再按问题补充其他项；普通数据、文案或后端改动不触发整套设计审查。

## 共同依据与项目适配

- 参考是指导材料，不是新的治理规则。当前批准的页面设计与共享 token 是实现依据；Apple 方向与现有设计冲突时，在 UI 阶段提出具体改进及影响，确认后同步相应设计依据，再进入实现。不能静默覆盖现有设计，也不能以旧设计为由忽略已授权的改进目标。
- 区分 Apple 官方指导、Emil 的经验和项目取舍。声称某条是 Apple 官方要求前核对对应官方原文；无法核对时标明官方依据未核实，可继续按项目依据和已标注的经验提出建议。若该依据决定当前设计能否成立，将缺口交回所属阶段。来源与更新方式见 [参考来源](references/sources.md)。
- 复用 Vue、Ant Design Vue、Vben 共享组件及项目已有动效能力。引用中的 React、原生 iOS 或 Expo 实现不构成增加依赖、改换技术栈或模拟原生平台能力的理由。
- 页面交付继续使用 [rd-harness-page-ui](../../rd-harness-auto/page-ui/SKILL.md) 的页面诊断、实施及分层证据流程；新页面或 PM 驱动的 UI 基线进入 [rd-harness-ui](../../rd-harness-auto/ui/SKILL.md)。已有 Touch 动效规范的参数优先于上游经验值。
- 参考不扩大 `approvedScope` 或允许路径，不自动增加装饰、原型、功能、测试门禁或第二套 token。具体设计变化超出当前任务时交回所属阶段处理。

## 阶段接入

沿用 rd-harness 阶段已有输入、授权和结果格式；独立使用时以当前任务的明确范围为准。

| 阶段 | 使用方式 | 交回当前阶段的内容 |
| --- | --- | --- |
| [UI](../../rd-harness-auto/ui/SKILL.md) | 候选设计采用开发指导；现状分析和候选审查采用评估。Touch 包含 Apple 方向 | 所选参考、适用原则、屏幕/状态建议及需确认的设计变化，纳入现有候选和交互说明 |
| [Develop](../../rd-harness-auto/develop-change/SKILL.md) | 采用开发指导，读取已接受 `uiRef` 和授权 Unit；需要诊断设计问题时只评估相关部分 | 实现选择及设计依据；设计决定变化交回 UI，Unit、允许路径、Test Intent 或依赖授权变化交回 Review，不自行重定义验收标准 |
| [Accept](../../rd-harness-auto/accept-change/SKILL.md) | 采用评估，按最终 diff、已接受设计与验收范围选择检查项 | 具体问题位置、设计依据、已验证行为及证据缺口，写入现有 Capability Result；参考评估不替代阶段验收 |

交接携带所选参考路径和适用结论，不要求下游加载全部参考。源码审查、浏览器实际交互、真机与人工验收分别表达；截图不能证明连续动效、手势中断或软键盘行为。运行态与浏览器入口遵守所属阶段和仓库测试标准，参考本身不授予执行权限。

## 参考维护

按 [参考来源](references/sources.md) 管理来源与项目适配；本技能只暴露一个可调用入口，设计与专项检查参考按需加载。
