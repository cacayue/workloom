# Workloom 活动技能目录

按[任务索引](SKILLS_INDEX.md)选入口。使用 `pnpm skills:check --write-catalog` 更新本目录。

## verbs

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `plan` | 澄清需求、比较方案、拆分里程碑与可验收工作项；不实施。明确直修交 build。 | [入口](plan/SKILL.md) |
| `build` | 按已确认规格和授权实现、重构、接线、交付。未知根因先 debug，独立验收用 verify。 | [入口](build/SKILL.md) |
| `verify` | 独立审查候选、运行门禁和 4A，报告证据与盲区。不代实施或人工签字。 | [入口](verify/SKILL.md) |
| `evolve` | 复盘退回、重复漏检与里程碑，提出治理修订。单次实现缺陷交 build。 | [入口](evolve/SKILL.md) |
| `debug` | 只读定位未知根因，给最小反例、位置和修复建议。根因明确且获权才转 build。 | [入口](debug/SKILL.md) |

## workloom

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `workloom-frontend` | 桌面接线、微调、审查与排障。新布局先走设计。 | [入口](workloom/workloom-frontend/SKILL.md) |
| `workloom-host` | Host 服务、协议、持久化、执行器与协作的实现审查排障。桌面状态归前端。 | [入口](workloom/workloom-host/SKILL.md) |
| `workloom-test` | 仅明确获准的核心包或治理 4B 测试与协议回放。桌面仅 4A。 | [入口](workloom/workloom-test/SKILL.md) |
| `workloom-ui-design` | 在 Storybook 中用真实组件探索已确认需求、比较方案并制作同构页面 Story，停在人工签字。签字后接线用前端。 | [入口](workloom/workloom-ui-design/SKILL.md) |

## tools

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `architecture-challenge` | 重大架构重构前的实证设计评审。用于判断是否值得重构、先拆哪处真实耦合，或检验插件化、模块边界和架构简化方案。普通实现、局部查错和例行代码审查无需使用。 | [入口](tools/architecture-challenge/SKILL.md) |
| `development-handoff` | "根据当前 Issue、已确认计划与源码证据，生成或更新交给其他 Agent 的开发执行提示词。用于开发接手、同范围会话恢复和阻塞交接；生成提示词本身不派发实施。" | [入口](tools/development-handoff/SKILL.md) |
| `humanizer-zh` | 去除文本中的 AI 生成痕迹，使其听起来更自然、更像人类书写。 | [入口](tools/humanizer-zh/SKILL.md) |
| `milestone-audit` | 完成一次或多次里程碑后的只读全维度体检：结合量化热点与跨切片追踪，审查代码风险、模块深度、架构方向、契约接缝与真值漂移，输出按 ROI 分波次的收敛提案与 Global Non-Goals。何时选：里程碑收口前、A1/A2 人工验收前置、或连续迭代 2–3 个里程碑后防结构腐化；何时不选：单 PR/单切片验收（用 `verify`）、定位单一故障根因（用 `debug`）、复发缺陷沉淀门禁（用 `evolve`）。产出：带反例与 `file:line` 的只读体检报告、分波次整改建议与明确不做项。 | [入口](tools/milestone-audit/SKILL.md) |
| `unslop` | Turns vibecoded, AI-looking UI into a designed interface with its own character. Finds a direction from the product itself, then fixes spacing, color, icons, copy, type, layout, details, visuals and motion in that order, and can generate a real hero visual with an image tool when one is available. Use when the user asks to unslop, polish, clean up or redesign a screen so it stops looking AI-generated, or when a UI shows the usual tells like purple gradients, glows, gradient text, emoji labels, "New ✨" badges, glossy blobs, uppercase tracked labels, pulsing elements or uneven spacing. Works on React, Tailwind, HTML and CSS, for dashboards, apps and landing pages. | [入口](tools/unslop/SKILL.md) |
| `visual-answer` | Coordinate visual explanations and diagram deliverables using HTML explainers, Mermaid, stack diagrams, or editable Excalidraw. Use for architecture, relationships, processes, lifecycle, data models, comparisons, reviews, and read-only PostgreSQL DDL documentation, or when visual-answer always-on is configured. Respect explicit plain-text and source-only requests. | [入口](tools/visual-answer/SKILL.md) |
