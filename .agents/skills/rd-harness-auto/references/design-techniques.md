# 按场景选用的设计方法

优先级表示迁移顺序；各项独立、按需使用。沿当前 LIGHT / STANDARD 任务的授权和验收路径工作。下列方法改编自 MengToSkills（MIT，版本 d6324a0）；链接指向来源，本地执行无需联网。

## Motion performance

**P0 · 动画卡顿、切后台仍耗电，或反复进出后变慢。** 先选一个可复现的动作和观察量。以咖啡机为例：记录可见时的动画活动，切去活动卡、切回，再离开页面；按同一顺序重复，比较帧间隔、活动循环数或定时器数量中的相关一项。注明设备、视口和采样方法。隐藏时应停掉无需继续的工作；返回后只恢复一份，用户手动暂停和系统减少动态效果的偏好仍生效。

有异常才沿动画、监听器、定时器或媒体资源追到其所有者；修正后用相同场景和指标复测。工具无法采样时记未知，静态截图不能证明流畅或无泄漏。已有轮播手感问题先看[轮播动效](../page-ui/references/touch-carousel-motion.md)。
[来源：optimize-web-animations](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/codex/optimize-web-animations/SKILL.md)

## Product motion

**P1 · 动效需要解释状态变化。** 在现有交互说明写出触发、先给什么反馈、何时完成、反向或打断后停在哪、减少动态效果时如何操作。选券示例：点选后立即显示选中态；价格是否生效以实际计价结果为准；连续选券时旧反馈不能覆盖新选择。弹层示例：关闭过程中重新打开，最终焦点应落在可见弹层。

先用现有组件、时长和缓动；只有动作承担了具体反馈职责才添加动画。把正常、打断、减少动态效果三个有意义的结果交给开发；轮播的时长不自动成为全站标准。
[来源：animation-systems](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/web-design/animation-systems/SKILL.md)

## Interaction extraction

**P1 · 用户提供可操作 HTML 或授权访问的交互参考。** 只分析要复用的一段：记初态、输入、过渡中可见的变化、落位结果，再尝试取消或逆向。将“观察到的行为”和“项目决定采用的部分”分开。把关键帧或短录屏链接及一句可操作的验收条件附在原 UI→开发交接中。

例如：参考卡片拖到一半松开会回位；是否触发详情要实际点击核对。只有静图时，未知时序和阈值保持未知。跳过灵感文章、整站采集及发布。
[来源：html-to-interaction-prompts](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/codex/html-to-interaction-prompts/SKILL.md)

## Redundancy review

**P1 · 有具体的界面拥挤、重复提示或主操作难找问题。** 先说出用户此刻要做的决定，在截图或实际页面上定位干扰它的元素，再提出最小删减。例如，筛选栏标题重复了每个输入标签且没有说明范围，可删标题；退款失败原因是重试决策所需，应保留。将“位置 → 对任务的影响 → 建议”写入已有问题清单。仅审查时保持只读，避免以风格偏好或总分代替依据。
[来源：audit-ai-design-slop](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/ui/audit-ai-design-slop/SKILL.md)

## Reference overlap

**P2 · 对客活动页、品牌页使用了外部参考。** 对照获准使用的来源和当前候选，分别检查品牌标识、文案、素材、独特构图。每个实质重叠留一对具体位置，并区分通用做法、已有授权素材、需替换或需确认来源。交付一条可执行决定，例如“保留双栏结构，将参考品牌的商品图换为自有咖啡图”。资料不足时将该资产标为待确认；相似性观察不能裁定法律归属。日常后台页面无需普查。
[来源：audit-reference-originality](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/codex/audit-reference-originality/SKILL.md)

## Two-colour illustration

**P2 · Touch 有获准的品牌插画需求。** 从一个场景和一个动作起稿，例如优惠券空态的一只手递出咖啡杯。用深色粗笔触勾轮廓、第二种品牌色铺一个主色块，保留留白；自行绘制，颜色取现有主题。先做一张 SVG，在目标窄屏比较有图和无图时标题、说明及主操作是否仍清晰。纯装饰图从读屏中排除；图若表达必要信息，应有等价文字。

候选图和采用理由归当前设计任务。未获采用前不扩展插画库；订单错误、支付状态优先保留清楚的业务提示。
[来源：illustration-two-colour-brush](https://github.com/MengTo/Skills/blob/d6324a0/agent-skills/illustration/illustration-two-colour-brush/SKILL.md)

### 实际使用后的反馈

首次用于真实任务时，在该任务既有设计记录、评审发现或验收记录中留一条：“用了哪一项 → 对哪个决定有帮助或造成了什么阻碍 → 证据与建议”。影响通用指南时回链管理任务 #503；无需新建日报、专门采样任务或额外门禁。
