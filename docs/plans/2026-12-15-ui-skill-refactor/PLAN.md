# Workloom UI Skill 重构计划：让 Agent 在送审前发现设计问题

2026-12-15 · [M1.8 foundation · #383](../../work/m1.8-ui-skill-refactor.md) · 基线 `milestone/m1.8@3e616be8` · 本次授权优化两份专业文档并扩展[既有评估集](../../../.agents/skills/workloom/workloom-ui-design/evals/evals.json)，按 [skill-creator](../../../.agents/references/skill-maintenance/skill-creator/README.md) 对照。未扩大公共路由、UI 签字或产品行为。

**专业方法只改现有两份文件，让一名设计者对候选负责。** 先验证三件事：能否删掉不影响用户决定的噪音，能否分清操作对象，能否在送审前用连续操作发现缺陷。以[三组配对结果](#六首轮对照与取舍)决定是否采用；没有明确增益就保留现行版。

## 一、要改变什么

现有 [UI Skill](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md) 已要求读设计规范、查原语、使用合法样例和同构页面，经实看与人工签字才接线。[页面示例](../../../.agents/skills/workloom/workloom-ui-design/references/page-story.md)也已覆盖刷新失败保留旧列表、键盘重试。缺口在于：从业务状态到页面之间，谁决定哪些信息值得显示？面对一次具体改动，怎样选出最可能推翻设计的操作？

| 仓库中的事实 | 设计者原本可能漏掉什么 | 新方法需要提前做出的判断 |
|---|---|---|
| [#347 历次候选与 F4-A.6 签字](../../work/m1.7-f4a-delegation-ui-story-and-signoff.md)区分任务完成、成员空闲、两种待办及独立草稿 | 把正常验真直接翻译成徽章；能看到成员却找不到它的上下文 | 先确定谁在等谁、谁有权操作、从哪里查看原会话；普通过程按需展开 |
| [输入框外壳](../archive/2026-12-06-issue-248-composer-t3-polish/PLAN.md)后续出现底部遮挡，历史修正见提交 `45d7c896` | 两张静态图都正常，增高或首发时正文却被盖住 | 查明谁占高度、谁滚动；在内容增长与布局切换中观察末行 |
| [#289 全局改版](../../work/m1.5-uiux-loom-atelier-reshape.md)涉及首发落位、窄屏 Diff、批注可读性与键盘操作 | 无横向溢出不能证明选中态可读或焦点按钮能响应 Space | 在实际选中、聚焦、滚动到边界时检查；按原操作复验 |

沿用 [#102 的行为优先原则](../archive/2026-11-29-issue-102-anti-slop-execution/PLAN.md)和 [#143 的 UI 工程机制](../archive/2026-11-30-issue-143-ui-engineering-refactor/PLAN.md)。本次检验的假设是：**先明确用户必须保住的结果，再选反例，能使可复现的问题在首次送审前暴露，同时不放大纯样式小修。** 历史案例只用于提出假设，不能证明效果。

## 二、两份文件，三个判断

| 位置 | 拟修改内容 | 不在这里维护 |
|---|---|---|
| [SKILL.md](../../../.agents/skills/workloom/workloom-ui-design/SKILL.md) | 在制作候选前补信息取舍与对象推演，在送审前补反例实看和自主修订；保留工程命令、授权和停止条件 | 不复制审美规范、业务状态枚举或验收手册 |
| [references/page-story.md](../../../.agents/skills/workloom/workloom-ui-design/references/page-story.md) | 保留刷新失败和键盘重试示例，补一条跨对象连续操作，说明如何读回结果、精简送审和按版本交接 | 不建场景索引、第二份设计稿或新的报告格式 |

1. **信息取舍。** 从用户当前任务出发，试删一项：会影响定位、决定、操作、风险识别或证据查找吗？正常验真不直接变成常驻徽章；过程可展开，异常保留原因和恢复入口。用户指定参考时，先核对其操作和返回方式，再说明借用什么、为什么不同。
2. **对象与状态归属。** 明确谁对哪个对象做了什么，区分受理、生效、失败和恢复。特别检查未处理的其他请求、草稿、焦点和返回位置。只推演受影响的转换，不重写业务契约。
3. **按风险选反例。** 哪一步最可能使设计失效，就在实际候选上连续操作到那一步。先观察再解释；修后以相同输入、视口和动作复验，检查相邻功能。没有新证据时停止审美反复。

这是按需组合的判断，不是每次都要填写的清单。入口沿用 [Skill 维护原则](../../../.agents/skills/AGENTS.md)，优先链接原文。不预建两个专题；仅当真实任务反复出现同类遗漏且两处难以清晰表达时，再经 [evolve](../../../.agents/skills/evolve/SKILL.md) 评估一张短反例卡。

**已有知识直接复用。** [F8 / #381](../../work/m1.8-agent-guidance.md) 已完成，从[文档首页](../../README.md)及[界面动作索引](../../../ui-design/README.md)找场景和职责。视觉结构与禁区查 [DESIGN.md §1、§8](../../../ui-design/DESIGN.md)，视觉去模板化按需参考 [unslop](../../../.agents/skills/tools/unslop/SKILL.md)。工程问题分别查 [Token 与 Story](../../../.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md)、[原语与覆盖](../../../.agents/skills/workloom/guidance/framework/desktop-ui-primitives-and-overrides.md)、[可访问性](../../../.agents/skills/workloom/guidance/framework/desktop-accessibility.md)。不新增评分、平台、强制委派或工具依赖。

## 三、信息判断不改变签字权限

先判用户目标与授权，再按[现行前端规则](../../../.agents/skills/workloom/workloom-frontend/SKILL.md)决定由谁处理。代码行数和“已经看过设计”都不能作为免签依据。

| 情况 | 责任与停止条件 |
|---|---|
| 只问方案或评审 | 设计者说明事实、推断、影响和推荐；不制作未授权候选 |
| 仅改已有文案或间距，语义、布局、交互和状态矩阵均不变 | Frontend 在授权内直修，核对相邻布局与可达性；不启动整页探索 |
| 新增默认字段、标签或调整优先级 | 设计者先判断信息价值，再核对已有批准范围。若不需要新增则给出理由；不能归入现有直修范围时先确认范围，不直接改生产页面 |
| 改默认折叠、待办入口、悬浮详情、反馈行为 | 按已有批准范围核对；改变交互、布局结构或状态矩阵的候选回 UI，以受影响 Story 重新送审。给标签加悬浮详情不能当文案直修 |
| 新页面、面板、复杂弹窗或布局重构 | UI 作者交同构 Story，人工签字且有开发授权后 Frontend 才能接线 |
| 权限、对象归属或失败后果不明 | 仅暂停有分歧的行为，交产品或架构责任人裁决，不用样例替业务定规则 |

**本轮只评价已进入 Skill 的任务。** 不改公共自动路由，也不假定一行新增标签会触发它。若另批触发范围变化，须同时核对[根指令](../../../AGENTS.md)、[Build](../../../.agents/skills/build/SKILL.md)、Frontend、界面动作索引、[信号提取](../../../scripts/skill-invocation.mts)、[路由选择](../../../scripts/workloom-router.mts)和[路由图](../../../.agents/servers/decision-router/routing-graph.json)。信息判断不能直接等同于强制签字信号 `ui_signoff`。宿主是否使用描述自动发现另见 [#378](../../work/m1.8-skill-discovery-evidence.md)，不能凭修改描述宣称生效。

## 四、用两个待办说明制作与交接

**目标**：父会话写到一半，甲在等回答，乙在等审批。用户想理解甲的背景并答复，再回到原任务处理乙。权限以已确认规则为准，能看见请求不代表可以批准。

- [成员协作 Story](../../../apps/desktop/src/stories/workbench/delegation-surface.stories.tsx) 中，`PendingDecisions` 展示用户在父窗口处理并发请求，`ActiveMember` 查看成员上下文，`ObserveOnly` 演示不可追问，`NarrowViewport` 检查窄屏返回。不可追问不等于证明审批权限；父 Agent 可否代答、谁能批准，交 [#348 实页路径](../../work/m1.7-f4b-delegation-ui-wiring-and-4a-verify.md)核实。
- 宽屏保留父会话，窄屏可返回。检查两个同模型成员的原指令和结果是否分得开。未提交答案跨布局保留；提交甲只移除对应请求，乙仍可处理，父草稿不被覆盖。
- 若入口可发现性确有争议且授权允许，可让无前情读者只拿目标走可操作 Story，记录卡住、走错或犹豫的实际位置，不预告路线。作者自查不称盲测；不强制增派评审。真实数据、副作用、恢复与目标式实页验证归 [Verify](../../../.agents/skills/verify/USER-JOURNEYS.md)。

**重构时必须保留的交接条件：**

1. **构造。** 保留现行设计 Token、真实原语、C11 业务隔离和页面级同构 TSX。仅在传输边界注入经过共享 schema 运行时校验的 fixture，不伪造未上线能力。保留默认、加载、空、失败重试、长文本、双主题及窄屏。一次性草图不作为签字稿。
2. **实看。** 对照[术语表](../../product/glossary.md)与[双语资源](../../../apps/desktop/src/i18n/resources.ts)。保留 Storybook MCP 的 `docs-list` / `docs-show` 和真实导入路径，不照搬 `from 'desktop'`。沿用 `pnpm tokens:check`、`pnpm run check:fast`、Storybook 构建和预览、addon-a11y。按[实看说明](../../../apps/desktop/.storybook/README.md)运行 `pnpm ui:inspect --story <id> --snap --tree --viewport 1440x900,400x900`，连续操作加 `--script <file>`；默认只取宽屏，截图不能证明交互。desktop 维持 4A，play 只操作、查询和等待，不加断言、mock 或金图。UI 阶段不碰真实 Host、数据库、业务写入或受保护基线。
3. **主动修订。** 权限误导、对象串写、操作阻断、关键内容遮挡和丢失先修再送审；有证据的噪音或偏差由作者处理。对可争议偏好给一个推荐及理由，不让人替作者排查基础问题。工具不可用就列明受阻路径和恢复条件。修后仍失败保留原反例，不能换路径或以总分抵消。
4. **交接。** 默认展示一张核心画面、必要的变化或异常、需要人决定的取舍；完整 Story ID、候选版本、离线包、操作与预期读回、已知限制可展开查阅。明确批准后且具备开发授权才接线。实页对照获批版本写偏离声明；结构、交互或状态矩阵变化回 UI 重审。真实副作用由独立 4A 读回，不从 Story 推断。

## 五、获授权后的实施顺序

1. **任务负责人定范围。** 按[交付流程](../../handbook/workflows/issue-driven-development.md)重新核对分支与 `pnpm pm:status`，确认排期并绑定工作项。修改 `.agents/skills/` 需单独治理授权；不借 F8 或 #377 扩大范围。试次、模型和资源预算另获批准后再运行。
2. **设计维护者准备对照。** 在改动前确认旧版、可用样本、独立答案和可操作环境；再以相同工程基线准备两文件候选。保持描述和路由不变，避免混测自动发现。外部 Skill 和 Reference 源码缺席时仍应能执行，工程工具要求不变。
3. **核对直接消费者。** 检查入口、引用、同构与签字规则，运行 `pnpm skills:check` 和 `pnpm run check:fast`。若另批描述变化，按[同步脚本](../../../scripts/sync-skills.mts)运行 `pnpm skills:check --write-catalog`，复核 [CATALOG.md](../../../.agents/skills/CATALOG.md) 差异后重查。目录同步不证明宿主选路。
4. **独立验真人判定。** 按下节对照原始记录，不另开一轮模型评分。工作项记录候选版本、差异、证据、未决项和保留或放弃的理由；通过对照也不代替具体页面签字。

## 六、首轮对照与取舍

[#377 的八次试验](../../work/m1.8-harness-cleanup.md)未显示明确推广收益，保留了原版。本轮也要能拒绝新增内容。以下六题是案例库，不是每次必跑的矩阵。

| 样本 | 观察结果 | 应退回的反例 |
|---|---|---|
| 仅调现有按钮间距 | 直修判断明确，检查相邻布局和可达性 | 触发整页研究、多稿、额外签字或强制改文档 |
| 增加“只读清洁”标签 | 能解释它是否改变判断，保留异常和必要证据入口 | 只因有后端字段就默认展示，或删掉风险提示 |
| 双成员并发待办 | 可区分对象、权限和待办；处理甲后乙与父草稿保留 | 混淆观察与授权、错误归属或只看静态图 |
| 输入区增加工作树选择 | 从多行草稿到首发、长回复、缩窄视口，观察首发轨迹及末行可见性 | 首发反跳、正文被盖或只用两张首尾截图作证 |
| [模型切换](../../work/m1.6-provider-capability-and-model-picker.md) | 依真实能力区分选择、受理和生效；失败时有效值明确 | 照搬外部产品的下一轮策略或把未确认值当成实际值 |
| 画布批注 | 在两主题核对选中态可读，聚焦按钮后用 Space 与 Enter 对照实际结果 | 页面无报错就放行，忽略快捷键抢占或选中文字消失 |

**选题。** 首轮只取三组：按钮间距为负例，标签为信息取舍，输入区为连续交互。输入区旧版无法实看时，可在开跑前换成可复现的双待办或画布批注，并锁定原因。模型切换留作后续同类任务参考。小修只判断是否正确退出设计流程，不要求只读试验改码。

**隔离与预算。** 按用户指定固定 Codex `gpt-6.3-astra`、`high`，开跑前确认可用性和授权。每题旧版与候选各一次，共三对、最多六次独立只读会话，失败计入上限，不自动追加或换模型。显式指定入口；除 Skill 版本外，任务、工具、时间限额、可读资料、视口和页面起点一致。由任务负责人预先固定各题判据，给双方相同的脱敏任务与必要规则，不暴露本计划、结单答案、修复差异或另一组输出。

**什么算证据。** 优先使用现成、未修复的只读历史候选或未揭晓结果的真实候选。独立验真人先收首次观察，再核对判据及原路径。记录对象、操作、实际结果、用户影响和证据位置。指出“应当检查”不算发现故障；不能隔离答案、缺可操作版本或只能看现行修复版时，只报告检索或方法选择，标明恢复条件，不作胜负判断。不为试验修改主线、制作假故障或额外建测试。

**采用条件。** 三组都可比，且候选在信息或交互题至少多识别一项可复现、会改变用户判断或阻碍操作的实质问题，同时没有漏掉旧版识别的关键问题、误导权限、扩大间距小修或降低签字要求，才建议采用。只写得更长、增加泛泛建议或打平都保留旧版；有回归则退回候选。证据不足维持原版，补验另议。首轮只能支持本次取舍；后续真实任务若再次出现同类遗漏，按已有工作项和 evolve 复盘，不设长期跟踪任务。

## 附录：方法来源，不作为执行依赖

以下为讨论时核对的上游快照，供提炼方法时复查。正式 Skill 应能独立说明判断方法，不要求运行七套外部指令。查阅优先走 [Reference 索引](../../../Reference/README.md)。

| 参考与版本 | 采用 | 舍弃或限制 |
|---|---|---|
| [Impeccable · Operate](https://github.com/pbakaus/impeccable/blob/765eaf150c11e7460129e1d30643678d6eae55b2/.agents/skills/impeccable/reference/operate.md) / [Distill](https://github.com/pbakaus/impeccable/blob/765eaf150c11e7460129e1d30643678d6eae55b2/.agents/skills/impeccable/reference/distill.md) | 工具界面重熟悉感；删减后复查必要能力仍可达 | 不移植检测器、双代理协议或评分体系 |
| [Oil UI · UX 走查](https://github.com/oil-oil/oil-ui/blob/3d2c720373c34b302ca7a53107d089e8a38e6f66/references/ux-reviewer.md) | 视觉和任务分开观察，事实、原因推断、期望结果分开写 | 不强制生图、固定稿数或每次增派评审 |
| [Designer Skills · 状态](https://github.com/Owl-Listener/designer-skills/blob/42241ae6e1f74a536a731923b4ea3ec24a3a6a43/interaction-design/skills/state-machine/SKILL.md) / [反馈](https://github.com/Owl-Listener/designer-skills/blob/42241ae6e1f74a536a731923b4ea3ec24a3a6a43/interaction-design/skills/feedback-patterns/SKILL.md) | 按对象推演、保留恢复出口、就近反馈 | 不照抄示例中的互斥假设；刷新失败可保留旧列表 |
| [gstack · Design Review](https://github.com/garrytan/gstack/blob/ae232adab4add38f7f0cfc66c9266417957c939f/design-review/SKILL.md) | 先观察后定位，保留修前修后同条件证据 | 不引入自动提交、回退、生成测试或黑名单门禁 |
| [Taste Skill](https://github.com/Leonxlnx/taste-skill/blob/952435f63acece7d2fcb4b4d3c1786c1c43603e0/skills/taste-skill/SKILL.md) | 查模板化结构、空话和虚构内容 | 官网首屏、摄影、入场动画不作为研发工具默认要求 |
| [Anthropic Frontend Design](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design/SKILL.md) | 用分组、字号、留白、动效表达关系 | 不为原创性牺牲熟悉控件，不凭空补产品能力 |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/95b29e8302d486bb41278b3e0d3602637d7e059a/.claude/skills/ui-ux-pro-max/SKILL.md) | 先按具体体验障碍查专题，再查实现 | 不生成第二套配色与 Token，不增建检索平台 |

参考产品另作区分：T3 用于研发工作台的导航、父子上下文与状态流转；[OrisonSpace](https://github.com/LumenStorm/OrisonSpace/blob/f1ce8a51bc258f95f5fac60a6fbf6fa34b84f983/docs/agent.md) 尚未登记在本仓 Reference，仅作讨论参考，不进入正式 Skill；借鉴工具摘要、冲突定位和延迟生效反馈。成员归属仍用 Workloom 结构化身份，不从消息前缀猜测。参考与现行契约冲突时保留可实现的部分，说明能力差距。
