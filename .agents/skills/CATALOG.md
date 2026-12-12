# Workloom 活动技能目录

按[任务索引](SKILLS_INDEX.md)选入口。使用 `pnpm skills:check --write-catalog` 更新本目录。

## verbs

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `plan` | 需求探索、里程碑校准、架构边界设计与收敛可执行实施计划/工作项。何时选：方向未定需头脑风暴取舍、需求澄清与领域建模、按 Feature 拆可独立验收切片、或获授权编写正式 `PLAN.md` 与工作项；何时不选：已有明确计划准备写代码（用 `build`）、排查故障根因（用 `debug`）、验证已有实现（用 `verify`）、纯概念问答或主仓 `DIRECT_FIX` 小修。产出：对话决策草案、按需 BDD 补盲行为列表、或获授权落盘的 `docs/work/<slug>.md` 与 `docs/plans/.../PLAN.md`。 | [入口](plan/SKILL.md) |
| `build` | 在授权范围内编写或重构代码并跑通静态与已有测试底座。何时选：已有明确规格或计划需落地实现、执行直修或重构、接线已签字 UI、或按授权执行提交与 PR 交付；何时不选：方向未定需先做方案设计（用 `plan`）、仅排查不明根因（用 `debug`）、仅做独立验收/审查/实机验证（用 `verify`）。产出：符合分层契约的代码改动、同波次删除的旧路径、以及 L1/L2 护栏实跑结果。 | [入口](build/SKILL.md) |
| `verify` | AI 时代三层验证塔总控：运行底座门禁、执行真机/离屏副作用读回验证、开展独立代码与目标审查，并按 4B 风险雷达决定是否提示人工特批补测。何时选：代码完成后验收、审阅 diff/PR/既有模块、核对工作项验收进度、或执行 4A 实页取证；何时不选：需求规划（用 `plan`）、编码实现（用 `build`）、深挖未知根因（用 `debug`）。产出：分层的直接运行证据、独立审查结论（区分已实证与待证调用链）、明示未覆盖盲区及人工签字/4B 特批建议。 | [入口](verify/SKILL.md) |
| `evolve` | 闭环复盘与系统自进化：把评审退回、同类复发故障与里程碑复盘沉淀为更可靠的机械门禁、guidance 卡或文档规则，并同步删减失效文字。何时选：PR/验收被打回、同类缺陷第二次复发、或里程碑收口复盘与技能/文档漂移治理；何时不选：常规新功能开发（用 `plan`/`build`）、当场定位生产故障（用 `debug`）。产出：分歧诊断结论、按四级阶梯落位的治理提案或授权变更、以及新硬门禁的三段反例验证记录。 | [入口](evolve/SKILL.md) |
| `debug` | 只读根因定位与最小复现反例构造。何时选：一眼看不出根因的 Bug、偶现并发/状态异常、回归定位、性能回退或跨层故障归因；何时不选：根因已明准备直接编码修复（用 `build`）、做整模块例行审查（用 `verify`）、讨论新需求方案（用 `plan`）。产出：可复现的最小反例、沿调用链确认的根因 `file:line` 与波及面、以及修复层建议。 | [入口](debug/SKILL.md) |

## workloom

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `workloom-frontend` | Workloom 前端 Dev 接线、审查与排障：复用已签字的页面 TSX，接入真实路由、状态与 Host API。 | [入口](workloom/workloom-frontend/SKILL.md) |
| `workloom-host` | Workloom Host 服务、协议、存储、执行器与协作服务的实现、审查和排障。 | [入口](workloom/workloom-host/SKILL.md) |
| `workloom-test` | 仅在核心包或治理脚本的确定性边界获明确写测授权时，交付 Vitest 用例、协议回放及独立验收证据。 | [入口](workloom/workloom-test/SKILL.md) |
| `workloom-ui-design` | Workloom 新页面、新面板、复杂弹窗或布局重构的 UI 设计。用真实原语和契约 fixture 生成页面级 Story，供人工签字后接线。 | [入口](workloom/workloom-ui-design/SKILL.md) |

## tools

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `development-handoff` | "根据当前 Issue、已确认计划与源码证据，生成或更新交给其他 Agent 的开发执行提示词。用于开发接手、同范围会话恢复和阻塞交接；生成提示词本身不派发实施。" | [入口](tools/development-handoff/SKILL.md) |
| `humanizer-zh` | 去除文本中的 AI 生成痕迹，使其听起来更自然、更像人类书写。 | [入口](tools/humanizer-zh/SKILL.md) |
| `milestone-audit` | 完成一次或多次里程碑后的只读全维度体检：结合量化热点与跨切片追踪，审查代码风险、模块深度、架构方向、契约接缝与真值漂移，输出按 ROI 分波次的收敛提案与 Global Non-Goals。何时选：里程碑收口前、A1/A2 人工验收前置、或连续迭代 2–3 个里程碑后防结构腐化；何时不选：单 PR/单切片验收（用 `verify`）、定位单一故障根因（用 `debug`）、复发缺陷沉淀门禁（用 `evolve`）。产出：带反例与 `file:line` 的只读体检报告、分波次整改建议与明确不做项。 | [入口](tools/milestone-audit/SKILL.md) |
| `unslop` | Turns vibecoded, AI-looking UI into a designed interface with its own character. Finds a direction from the product itself, then fixes spacing, color, icons, copy, type, layout, details, visuals and motion in that order, and can generate a real hero visual with an image tool when one is available. Use when the user asks to unslop, polish, clean up or redesign a screen so it stops looking AI-generated, or when a UI shows the usual tells like purple gradients, glows, gradient text, emoji labels, "New ✨" badges, glossy blobs, uppercase tracked labels, pulsing elements or uneven spacing. Works on React, Tailwind, HTML and CSS, for dashboards, apps and landing pages. | [入口](tools/unslop/SKILL.md) |
| `visual-answer` | Coordinate visual explanations and diagram deliverables using HTML explainers, Mermaid, stack diagrams, or editable Excalidraw. Use for architecture, relationships, processes, lifecycle, data models, comparisons, reviews, and read-only PostgreSQL DDL documentation, or when visual-answer always-on is configured. Respect explicit plain-text and source-only requests. | [入口](tools/visual-answer/SKILL.md) |
