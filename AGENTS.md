# Workloom Agent 执行入口

## 全仓约束

读根至目标 AGENTS.md，核分支、HEAD、全部差量，保护他人工作和数据。凭据走安全存储或环境变量，不提交秘密、会话或私有数据。结构先查 [CodeGraph](.agents/mcp/codegraph.md)，过期、缺索引或需精确上下文读源码；外部先查 [Reference](Reference/AGENTS.md)，缺上游先拉再分析。

讨论稿留在对话，正式建单用独立工作树。遇到 DIRTY_MAIN 或准备恢复备份，先按[主仓改动核对](docs/handbook/workflows/issue-driven-development.md#主仓改动核对)处理。

项目资料优先按[证据规则](artifacts/AGENTS.md)归档。

[目录职责](docs/handbook/repository-layout.md) · [本地工作项与远端镜像](docs/decisions/0021-arch-driven-local-pm.md)

轨道不明跑 pnpm flow。除 DIRECT_FIX 外写入前绑定本地工作项；明确要求计划入库或实施时，查重后可补建归属唯一的本地工作项；不要求主仓切换分支，切片按[交付流程](docs/handbook/workflows/issue-driven-development.md)。日常 pnpm run check:fast，跨包入口、PR 合入与里程碑收口 pnpm run verify。禁止 --no-verify。长写先 pnpm guidance retrieve safe-file-write。

[测试](docs/handbook/standards/engineering-and-writing.md#测试编写边界)先判目录再判授权。desktop 永久 4A 无断言套件，其余默认只跑已有，增改移删须明确文件、行为与操作。新页面、面板、复杂弹窗和布局重构经[设计](.agents/skills/workloom/workloom-ui-design/SKILL.md)同构 Story 人工签字才接路由与 Host。

UI 签字、4B 写测、改治理或放宽门禁、合 dev、发 main、破坏性操作和 A1/A2 终审单独核权。锁定 M1.x 获切片交付授权可连续建单、实施、独立验真、提交推送、PR、合回里程碑及清理已合干净切片；否则逐项核权。人工项留 verifying。

## 目标与停止条件

从[用户动作](docs/README.md#按任务查找)或工程不变量出发，能说明目标、最危险误判和成功读回就停读背景。对象、权限、时序、写入或恢复查专业原文，签字核版本。保留原反例、影响和负责人，替代路径不能关单。必检缺口列未完成；补证先说改变哪项决定，非必项按影响、可达性与恢复成本取舍。分清方案、实现、检查、实测、采用和签字，满足验收即停。

转机制研究、工具或治理前说明原目标状态、风险证据、替代对象、现有不足、收益、维护成本和退役条件；越界只提案。

## 自主决策与设计取舍

设计和实施时，区分用户要求、既有规范和自主判断。对用户和规范都未明确、存在合理替代方案，且实质影响产品行为、交互与视觉体验、架构、性能或维护成本的选择，随做随记。

授权范围内的常规可逆选择自主处理，不因记录中断工作。重大、不可逆、超出授权范围或须单独核权的决定，执行前先确认。

交付时按重要程度简述每项选择、实际考虑过的备选方案及取舍理由。不罗列常规实现细节、机械性修改或无实质差异的选项，不虚构备选方案或理由。没有值得审阅的决策就省略此部分。除非用户要求或项目已有约定，不另建决策文档。

## 按任务读取

[技能索引](.agents/skills/SKILLS_INDEX.md)：未定 plan，已授权实现 build，未知根因 debug，独立验真 verify，反复漏检 evolve。纯问答、直修、点名工具直接进入；用户没听懂先停下重讲。
