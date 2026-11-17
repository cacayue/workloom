# wg-skills 来源与适配

维护任务：[66Cafe #482](https://github.com/66cafe/66cafe_development/issues/482)。开发正文保持小段提炼，原技能与项目规范保留维护职责。

## 来源、许可与分发身份

来源：[jiushiwon/wg-skills](https://github.com/jiushiwon/wg-skills/tree/94fd9e0eac86b81cc057d1a0076fc4381351fd7a)，pin `94fd9e0eac86b81cc057d1a0076fc4381351fd7a`。2026-11-09核对用户指定本地checkout的HEAD与干净状态，逐项152个SKILL的SHA256与输入清单一致；此pin不声称远端最新。

该revision README写MIT，根LICENSE实际为Apache-2.0。[wg-skills.LICENSE](wg-skills.LICENSE)保留原字节；本轮仅在项目内对选定方法作中文重述/项目适配，文件均说明改编身份，未复制上游实现/模板/脚本，未对外分发。原来源声明与实际许可并列，未裁定差异的法律含义。该pin根目录未发现NOTICE文件。扩大复制/分发前由来源维护者核清具体文件许可、嵌套NOTICE和贡献者身份；本记录不授予额外授权。

## 八项适配及唯一落点

| 上游入口（相对上述revision） | 采用段落 / 本地正文 | 未迁入与项目适配 |
| --- | --- | --- |
| frontend/frontend-request-skill/SKILL.md | 定位/解决的问题/两层规范；[共享请求](../shared/requests.md) | 现有request-semantics/response-mode/Query工厂；不迁信封、分页、showError/5xx或固定去重 |
| frontend/frontend-style-harmonizer-skill/SKILL.md | 基线决策/组件状态；[既有一致性参考](../../frontend-experience/frontend-design-guidance/references/ui-consistency.md) | 保留DESIGN、Token、合法variant；不复制第二份参考 |
| frontend/frontend-code-doctor/SKILL.md | 类型/监听清理/i18n/a11y题纲；[TS检查](../frontend/typescript.md) | 关键词只建候选，按可达影响定级；跨端题纲合并进唯一矩阵 |
| frontend/uniapp/uniapp-standard-skill/SKILL.md | 组件/状态/生命周期题纲；[uni-app开发](../frontend/uniapp.md) | 不迁循环禁令、固定阈值、防抖、npm/提交和模板默认 |
| frontend/uniapp/uniapp-auth-skill/SKILL.md | 认证/401/403/登出/回跳；[uni-app认证](../frontend/uniapp.md) | 原平台/身份合同优先；Storage-only不采用 |
| frontend/uniapp/uniapp-crossplatform-audit-skill/SKILL.md | 证据判定/九项清单；[既有跨端矩阵](../../uniapp-multiplatform/references/crossplatform-audit.md) | 分端版本/可达路径/真实证据；不复制执行器 |
| frontend/mobile-safe-area-audit-skill/SKILL.md | 流程/责任表；[既有安全区参考](../../frontend-experience/frontend-design-guidance/references/safe-area-audit.md) | 复用真实shell，键盘/设备证据保持边界 |
| frontend/mobile-uiux-spec-skill/SKILL.md | 工作流程/交付输出；[移动交付](../frontend/uniapp.md) | 端与单位映射/布局责任；固定数值与强制布局逐任务核验 |

另采用 `backend/shared/api-contract-template.md` 的接口说明维度：方法、路径、DTO类型/必填/校验、鉴权、响应和错误，落在共享请求专题；同族的分页/信封/JWT/错误码实际规则均不迁入。该目录是文档族，不是Skill，不计入152项。

## 152项处置

[wg-skills-selection.csv](wg-skills-selection.csv)记录每个入口的路径、hash、revision、处置、目标、理由、选段、适配和许可状态：8适配提炼、69现有能力覆盖、25仅参考、50不迁入，合计152。CSV的target统一相对项目根目录。分类只证明入口处置；深读聚焦选定段落，不宣称逐篇审计所有参考/脚本或运行全部技能。

- uniapp-request合并到请求专题；uniapp-code-audit的跨端与代码检查题纲去重，不引入另一套自动定级。
- WG Vue CRUD/Table/Form由当前CRUD/AntDV承接；自建base-card/div控件不迁入。
- uni-app页面模板仅在有真实消费者与接受设计时参考；本轮没有迁入模板。
- Java/Python微信支付仅参考场景目录，接口事实沿现有官方支付技能，签名和业务实现不迁入.NET。
- 入口枚举未检出WG地图JSAPI专用技能，沿现有AMap能力。

旧三项草稿清单与改写前字节保存在本任务写前快照，当前CSV是本轮处置；共享WIP和原历史报告保持。更新沿skill-govern，进度/验证回原Issue及本地run，不在本文件登记完成状态。
