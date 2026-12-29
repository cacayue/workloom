# Issue #29：Agentic Coding 代码注释规范与治理方案

关联 Issue：[cacayue/workloom#29](https://github.com/cacayue/workloom/issues/29)  
规范正文：[docs/handbook/standards/engineering-and-writing.md](../../../../handbook/standards/engineering-and-writing.md#代码注释)  
编码入口路由：[apps/AGENTS.md](../../../../../apps/AGENTS.md)

---

## 一、规范分析报告

### 1.1 仓库现状核对

基于当前 Workloom 仓库只读检索（不含任何未授权修改）：

| 检查项 | 核对结果 | 对本规范的约束 |
| --- | --- | --- |
| 宪法与规则层级 | 根工作树无活动 `CONSTITUTION.md`；仅在 `SourceProject/handbook/original/CONSTITUTION.source.md` 存在原工程宪法快照。`SourceProject/AGENTS.md` 明确快照保留原范围，不授予本仓权限。 | 不修改参考快照，不把原快照条款移植为本仓新章程。 |
| 工程规范与交付流 | `docs/handbook/standards/engineering-and-writing.md` 已定义工程变更与面向文档的 ASD-STE100 技术写作；`docs/handbook/workflows/issue-driven-development.md` 定义接入、实施、验证与交接；`SourceProject/skills/rd-harness-auto.source.md` 中正式 Review 在 Develop 之前，验证在交接前完成。 | 不新建独立 Stage，不借用文档句长规则裁决代码注释。 |
| ADR、文档与记忆 | `docs/handbook/standards/document-lifecycle.md` 与 `docs/decisions/README.md` 已明确文档与 ADR 归属；`.agents/notes/` 承载 Agent 工具经验。 | 复用既有 ADR 体系，不引入 `AIDEV-NOTE` 作为第二套记忆系统。 |
| 现有工具与 CI | 根 `package.json` 含 `typecheck`、`build`；`apps/desktop/eslint.config.js` 使用 JS/TS/React 规则；Server `test` 尚为占位脚本；未见根级 Prettier 或 CI 门禁配置。 | 不虚报自动检查覆盖率，不预装新 Lint 插件或新增未评估 CI 门禁。 |

**核心空白**：现有规范缺少“生成代码时的注释决策基线”、缺少“修改代码后追踪受影响旧注释”的动作、缺少“高风险声明需要行为证据”及“注释与实现/ADR 冲突时不得默认代码正确”的分流规则。

### 1.2 四种思想对比与取舍

| 来源 | 已核实核心主张 | 本仓决策（采纳 / 调整 / 拒绝） |
| --- | --- | --- |
| **Robert C. Martin / Clean Code** | 在 [aposd-vs-clean-code](https://github.com/johnousterhout/aposd-vs-clean-code#comments-summary) 对谈中指出坏注释维护代价高，鼓励优先以清晰命名与结构表达，同时承认存在必要注释。 | **采纳**：能用改名、提函数、收窄类型表达的，不写注释。<br>**拒绝**：为消灭一句话把内聚逻辑拆碎；把可读性当成正确性。 |
| **John Ousterhout / APOSD** | 在 [aposd-vs-clean-code](https://github.com/johnousterhout/aposd-vs-clean-code#comments) 中强调接口应让调用者不读实现即可正确使用抽象；非显然的 *what*（如空值条件、契约边界）与设计意图具有独立价值。 | **采纳**：公开接口与跨模块契约就近写清调用者必须知道的边界；接口契约与 ADR 各司其职，不能互相替代。 |
| **Matt Pocock / Agentic Coding** | 上游 [mattpocock/skills#88](https://github.com/mattpocock/skills/issues/88) 主张消除多个 Skill 重复携带工程文档假设，服从项目单一约定；本仓适配版 `.agents/skills/mattpocock/domain-modeling/SKILL.md` 给出 ADR 三条件（难逆转、脱离上下文令人意外、存在真实取舍）。 | **采纳**：单一规范正文、按需加载、严格控制 ADR 门槛。<br>**说明**：未核实到 Matt 本人对“注释删除比例”或“workaround 判词”的一手声明，相关规则作为本仓工程决策，不署其名。 |
| **Lauren Tan / pstack (`no-comments`)** | [no-comments/SKILL.md](https://github.com/cursor/plugins/blob/main/pstack/skills/no-comments/SKILL.md) 限定文件或 diff 范围，调用独立 `comment-sicko` 审查、保护许可/公开 API/外部限制，追踪可疑符号，并优先将约束转化为类型、测试或 Lint；对存疑注释偏向删除。 | **采纳**：限定 diff 范围、追符号查根因、优先可执行约束。<br>**拒绝**：“存疑即删”、按删除数计功、默认启用第二个独立 Agent。 |

### 1.3 为什么 Agent 容易生成无效或有害注释

1. **生成惯性**：模型习惯用注释充当分段草稿（`// step 1...`）并留在产物中。
2. **局部合理化成本低于查证成本**：遇到边界不清时，写一句“临时兼容/防重”比核对上游契约与测试便宜得多；且同一轮对话中“写补丁”和“写解释”往往共享同一未经验证的假设。
3. **契约与实现混淆**：若只下达“少写注释”，Agent 会把调用者依赖的空值语义、状态约定一并删除。

---

## 二、Agent 执行指南（生成与自查决策）

所有 Coding Agent（Codex、Pi、DeepSeek 等）通过根 `AGENTS.md` 与 `apps/AGENTS.md` 加载同一份规范正文 [engineering-and-writing.md](../../../../handbook/standards/engineering-and-writing.md#代码注释)，按以下决策表执行：

| 动作 | 触发条件 | 具体做法 |
| --- | --- | --- |
| **删除** | 复述代码字面行为、无增量信息、会话/评审过程痕迹。 | 直接删除；若其中混有真实契约（如重试次数上限），提炼为契约说明与测试。 |
| **保留** | 公开 API 契约、非显然业务约束、外部协议/版本限制、许可证与必要工具抑制指令。 | 保留并确保准确；外部限制附来源，工具抑制指令限定精确规则与原因。 |
| **重构 / 查根因** | 因命名模糊或职责混杂需要长段解释；或出现“临时绕过偶发失败”类注释。 | 先改名或重构；对 workaround 追查上游根因，范围外缺陷挂 Issue 并写明撤除条件。 |
| **补测试** | 注释包含并发、幂等、事务、权限、数据保全等高风险声明。 | 构造能证伪该声明的测试（正常、失败、竞争/重放）；未覆盖路径如实标注待确认。 |
| **关联 ADR** | 涉及难逆转、脱离上下文令人意外、存在真实取舍的长期架构决策。 | 写入 `docs/decisions/`，代码旁仅留当前操作所需的最小说明与 ADR 引用。 |
| **请求人工确认** | 注释、实现、ADR 冲突且存在多种合理契约，或高风险声明缺乏验收依据。 | 列出冲突条款、实际行为与受影响调用方，交现有 Human Gate，只暂停依赖该决定的动作。 |

### 分层真实性验证模型

**注释与当前实现一致，不代表当前实现正确。** 按以下五层判断，不得把低层通过偷换为高层成立：

1. **语法层**：语言解析器、TypeScript 编译与已有 ESLint 覆盖的语法/指令检查（通过 ≠ 语义正确）。
2. **结构层**：参数名、类型、符号引用、文档与 ADR 链接是否有效（现有 ESLint 不自动验证所有 JSDoc 与链接）。
3. **行为层**：沿生产者与调用者核对，并用针对性测试验证声明在正常、失败与竞争路径下是否成立。
4. **设计层**：对照已接受的业务契约与有效 ADR 条款（实现与注释一致也可能两者同时违约）。
5. **变更层**：修改字段、时序、条件或配置后，反向核对所有受影响符号的既有注释是否仍然成立。

---

## 三、真实仓库样本只读试判

以下样本在分析阶段只读抽检，验证规则可区分“删、留、改、验、限缩”，本次不修改样本源码：

| 样本位置 | 现状观察 | 按规范判定 |
| --- | --- | --- |
| `apps/desktop/vite.config.ts` | `/healthz` 代理配置上方复述“Vite 收到请求并转发给本机 Server”。 | **删除候选**：配置键与 `server.proxy` 已表达；若存在同源限制，仅写该限制与来源。 |
| `apps/packages/contracts/src/worktree-slot.ts:15`（在途） | 说明 `branch`、`head`、`git` 三个 `null` 分别对应的三种不同状态。 | **保留**：类型只表达可空性，删除会把查证成本转嫁给每个调用者。 |
| `apps/packages/contracts/src/attempt.ts:10`（在途） | 定义 `dispatchedAt` 为记录派发意图的时间，区别于可缺失的 `startedAt`。 | **保留并补行为验证**：不得简化为开始时间；需验证“已派发但未启动即失败”路径。 |
| `.agents/skills/agent-tools/pi-agent-cli/sdk/runtime/pi-result-adapter.mjs:8` | 注释称为“重新导出共享工厂”，实际为注入默认指引后展开 `options` 的包装函数。 | **修正过期描述，不擅改行为**：删除不实的“重新导出”；是否允许覆盖指引须查调用契约与测试。 |
| `apps/desktop/src/App.tsx:11` | 注释声称请求由 Vite 转发，组件自身只执行相对路径 `fetch`，代理仅见于开发配置。 | **限缩适用范围**：注明仅在 Vite 开发代理下成立；改动代理配置时须同步复核该注释。 |

---

## 四、最小可执行验证与试点评估方案

### 4.1 现有工具与治理机制取舍

| 手段 | 本期决策 | 理由（成本 / 误报 / 维护） |
| --- | --- | --- |
| **单一规范正文 + 源码目录路由** | **立即采纳** | 维护成本最低，零额外依赖，Codex / Pi / DeepSeek 共用同一入口。 |
| **复用既有 `typecheck` / `build` / `eslint` 与交接记录** | **立即采纳** | 覆盖语法与类型层，语义发现直接写入既有验证记录，不新增流程阶段。 |
| **独立 Comment Audit Agent** | **暂不引入** | 常规 diff 增加上下文与等待成本；高风险变更沿用既有独立复核触发条件即可。 |
| **Hook / 新 Lint 插件 / 强制 CI 门禁** | **暂不引入** | 注释长度/密度启发式误报高，且无法检查语义失真；仅当某确定性规则反复出错且能低成本判定时再先以 warning 试点。 |
| **专用注释 Skill** | **暂不引入** | 仅当跨 Agent 试点证明某一操作（如追踪受影响旧注释）反复漏做时再提炼短 Skill，正文仍只维护一份。 |

### 4.2 试点评估方式（证明新规范更有效）

1. **对照样本**：选取 5–10 个真实开发 diff（覆盖无效复述、公开契约、高风险行为声明、代码与注释冲突四类）及少量带标准答案的高风险反例。
2. **评估指标**（不以“删除注释条数”计分）：
   - 必要接口契约误删数（目标：0）；
   - 真实代码/注释冲突检出率；
   - 无依据高风险断言拦截率；
   - 审查误报率、额外耗时与 Token 增量。
3. **扩展门槛**：仅在“契约零误删 + 冲突漏报下降 + 成本可接受”时，才讨论是否增加轻量 Lint 提示或专项 Skill。

---

## 五、验收核对与核心问题回答

### 5.1 交付状态

| 类别 | 当前状态 |
| --- | --- |
| 已写入仓库的规则 | `docs/handbook/standards/engineering-and-writing.md`（`## 代码注释`）、`apps/AGENTS.md`（1 行源码路由）、本文档（`docs/plans/archive/legacy-work-items/issue-29/proposal.md`）。 |
| 已具备自动检查能力 | 语法与类型层复用既有 `pnpm typecheck`、`pnpm build` 及桌面端 `eslint`（本次仅修改文档，未运行应用测试）。 |
| 仍依赖 Agent 自查 | 注释信息增量判断、受影响旧注释追踪、workaround 根因排查、高风险声明与测试匹配度核对。 |
| 仍需人工决策 | 契约/ADR 冲突裁决、高风险行为在证据不足时的验收放行、试点后是否引入 Lint/Skill。 |
| 流程兼容性确认 | 未修改 `CONSTITUTION` 快照、未新增 rd-harness 阶段、未触碰当前工作树中他人的未提交改动。 |

### 5.2 十项核心问题索引

1. **Agent 为何易产生无效注释**：分段草稿惯性、局部合理化比查契约更便宜、契约与实现混为一谈（见 1.3）。
2. **禁止哪些注释**：逐行复述、会话/评审痕迹、未经验证的 workaround 辩护、`AIDEV-NOTE` 等第二记忆、未经查证默认改注（见规范 `MUST NOT`）。
3. **必须保留哪些注释**：类型无法唯一表达的公开接口/跨模块契约、非显然业务与外部协议约束、许可证与精确的工具抑制指令（见规范 `MUST` / `SHOULD` / `MAY`）。
4. **哪些内容进 ADR**：同时满足难逆转、脱离上下文令人意外、存在真实取舍的长期架构决策（见 1.2 与规范 `SHOULD`）。
5. **如何检查注释与真实行为一致**：语法 → 结构 → 行为 → 设计 → 变更五层核对，高风险声明须有对应测试证据（见第二节）。
6. **如何避免用注释掩盖设计缺陷**：禁止为未经验证的 fallback/workaround 编造理由，强制追查根因、挂 Issue 并标注撤除条件（见第二节与规范 `MUST NOT`）。
7. **如何让多个 Agent 遵守同一规范**：单一规范正文（`engineering-and-writing.md`）+ 根与 `apps/AGENTS.md` 路由，不维护分模型 Prompt（见 4.1）。
8. **如何与现有 rd-harness 集成**：嵌入 Develop 实现后、验证交接前的范围自查，结果写入既有验证记录，不建新阶段（见规范末尾）。
9. **如何减少 Token、时间与人工成本**：规范正文压缩在单文件内按需加载，审查范围限定“当前 diff + 受影响旧注释”，不默认加独立 Agent 或全仓扫 ADR（见 4.1）。
10. **如何证明新规范更有效**：通过同批真实 diff 与高风险反例做前后对照，衡量契约误删、冲突检出、误报率与耗时增量（见 4.2）。

### 5.3 尚未解决的风险与建议下一步

- **未验证项**：尚未进行跨 Agent（Codex / Pi / DeepSeek）真实 diff 对照试点，也未验证上游独立 rd-harness 仓库的集成效果。
- **下一步顺序**：
  1. 人工复核本次新增规范与 `issue-29` 归档文档；
  2. 按授权决定在独立分支或当前分支提交并回写 `#29`；
  3. 在后续 2–3 个真实编码任务（如 `#5` 契约与实现）中按新规范试点并记录漏报/误报；
  4. 根据试点数据决定是否补充轻量 Lint 规则或追踪旧注释的短 Skill。
