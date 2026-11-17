# Engineering Behavior Standard（跨栈工程行为标准）

## 适用范围与边界

本标准是【无既有 owner 的跨栈工程行为条款】的唯一正文。适用于 `src/**` 全部手写源码、`.agents/skills/**` 脚本、`scripts/**` 与 `tools/**` 工具，以及 Agent 执行的命令；不覆盖业务规则、接口契约、安全策略与部署配置，这些沿用各自事实源。

根 [AGENTS.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) §5 保留触发入口。图片准则中已有 owner 的条款不在本标准重复：同一要求只维护一份正文，重复登记会让两处逐渐分叉。被排除条款及其现行 owner 见第 2 节，阅读时优先按 owner 定位；本标准只在 owner 未覆盖处新增要求。

条款措辞采用 MUST / MUST NOT / SHOULD。MUST 类在审查时按阻塞处理，SHOULD 类按偏离需说明理由处理。观察方式列的是可核对的差量证据，不能替代测试与人工验收。

## 1. 条款

### 1.1 不写假设性风险的免责声明（MUST NOT）

不得以「可能存在风险」「建议进一步验证」「请确认是否继续」「如需我可以…」收尾或中断已授权的执行。停止条件限于四类：不可逆操作、破坏性动作、真正缺失的关键信息、新增未授权的高影响动作。

已授权的可逆动作直接从上下文推断意图并做完；不做只读复述，不追加未请求的选项清单。风险确需披露时，给出具体触发条件与已验证事实，不写泛化免责段落。

观察：本次 diff 与回复中不存在缺乏对应证据的风险免责段落，也不存在把已授权工作重新交回确认的段落。该约束同样适用于代码注释与提交信息。

### 1.2 逻辑就近（MUST）

一段逻辑只在使用处写一次。不为「以后可能复用」提前抽函数、提常量、建文件或建目录。抽出的前提是二者之一：已有第二处真实调用；或该段已无法在一屏内读懂。

判断复用看现有调用点，不看预估调用点。行数与调用次数不能单独作为抽取理由；抽象须解决具体重复、真实变化点、复杂度或领域依赖边界。

观察：新增抽象处能指出第二处调用位置，或指出该段超出可读范围的复杂度证据。

### 1.3 同步形态保持同步（MUST）

解析、校验、转换在同一同步链内完成，不引入 Promise 外壳。`async` 只在函数体内实际 `await` 时使用；返回已就绪值时直接返回，不包成 `Promise.resolve`。

框架要求异步签名的边界（ABP 应用服务、HTTP 处理器、ORM 调用）保持异步；在这些边界内部不要为了统一形态而把同步计算改成等待链。

观察：新增 `async` 函数体内存在 `await`；新增 `Promise.resolve` / `Promise.all` 包装处能指出被迫异步的外部契约。

### 1.4 局部变量最小（SHOULD）

只用一次的值就地内联。解构只在确实减少重复时使用；访问两个以上字段时保留 `obj.a` 形态，便于看出数据来源。不为缩短表达式引入中间绑定，也不为「语义命名」复制一份原值。

观察：本次 diff 不新增仅使用一次的中间绑定，也不新增只做转发的别名。

### 1.5 控制流保持扁平（MUST）

以早返回替代嵌套；不写包裹已返回逻辑的 `else`；能用三元表达的单层分支不展开为语句块。

对应 lint：`no-else-return`、`no-lonely-if`、`unicorn/prefer-ternary` 均为 error。三条规则命中数须为 0；`.vue` 文件不用 `--fix` 处理（会重排 SFC 块顺序），手工改写后只读复验。

观察：三条规则定向 lint 输出为空。

### 1.6 失败保持可见，不做静默降级（MUST）

不为「让它跑起来」加边界上限、静默重试、兜底返回值或假成功路径。失败以错误、异常、非零退出或失败测试暴露；吞掉异常、返回 `(mock) ok`、用模板输出代替真实执行、把异常降级成空列表都属禁止行为。

fallback 只在两种情形可用：安全、隐私或数据完整性要求；或用户明确要求。使用时必须显式可识别，在代码处写明关闭方式，并在动手前与用户确认。重试上限（`maxAttempts` 一类）只在等待外部状态收敛时使用，且须区分「尚未就绪」与「已失败」；超限判失败，不判通过。

观察：新增 `catch` 有实际处置，或写明为何忽略；新增 fallback 处能指出安全依据或用户批准；差量中无返回占位成功值的路径。

同一约束覆盖防御性分支：不为不可能触发或极低概率触发的分支写处理逻辑。可达性用真实输入与调用路径判断，不用类型声明或「万一」推断。

### 1.7 测试编写与运行的启动边界（MUST NOT）

未经当前任务明确允许，不新增测试方法、测试实体（fixture、mock、stub）或测试数据工厂；不运行任何测试任务、E2E 或浏览器采集。需要行为证明时先说明要证什么、用哪一层、预计耗多长，得到放行后再执行。

放行按当前阶段 Required checks 与合同条款判定，不按「代码改了就该跑测试」推定。未放行时按 `NOT_AUTHORIZED` / `E2E_DEFERRED_BY_REPOSITORY_POLICY` 记录，并继续与测试无关的写入、构建与只读检查。

本条收紧了 [CONSTITUTION.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/CONSTITUTION.md) R6 把「相关测试」默认纳入任务授权的口径。用户于 2026-11-12 明确要求该收紧，变更记录见 [决定文档](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/decisions/engineering/2026-11-12-engineering-behavior-standard.md)。受本标准约束的任务以本条为准；不受约束的任务沿用 R6。

观察：本次新增的测试文件与替身能指向放行依据；未执行的测试在结果中带原因码而非留白。

### 1.8 命令与进程生命周期（MUST）

执行前同时确定执行环境与生命周期。构建、测试、迁移复用项目锁定的工具链或镜像；宿主仅使用项目登记并预检的控制面解释器、容器客户端与服务管理器。禁止隐式依赖全局 PATH 中的语言工具链、临时安装或权限失败后自动更换执行器。命令记录实际执行位置、解释器/镜像身份、配置来源与最终退出状态。既有工具链迁移须沿任务授权和消费者契约实施，不自动扩展全仓。

执行前按用途选择生命周期：

- **有限任务**（构建、测试、迁移）：等待最终退出码；异步受理后追踪原操作到终态，保留失败、取消和日志。
- **会话内临时进程**（调试、临时代理）：记录 owner 和结束条件；任务结束只回收本任务拥有的实例。
- **交付后持续服务**（开发服务器、监听器、worker、隧道）：复用项目控制面，由独立于 Agent 会话的宿主服务管理器承载。平台能力缺失时显式阻塞这项持续运行保证，保留已有服务。

持续服务必须具有可核验的工作树/服务身份、实际进程归属、启动/状态/日志/停止入口。重复操作复用或替换同一目标实例，禁止因端口占用杀死未知进程。启动前验证必需宿主能力、工作目录、解释器与配置来源；只传必要环境，凭据沿安全来源传入，禁止整包复制 Agent 环境。保持原监听地址与权限。

后台符号、脱离终端、新进程会话和启动命令成功，只证明各自操作已完成。持续运行交付须补足独立生命周期及真实健康证据；验收方法统一见 [Testing Standards — 进程生命周期验证](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E8%BF%9B%E7%A8%8B%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E9%AA%8C%E8%AF%81)。当前可用、跨 Agent 回合存活、注销后存活和重启后自启分别声明；默认不启用开机自启或自动重启。确需自动重启时设置明确的失败停止条件和频率限制。

启动失败保留原错误与证据，禁止静默改用会话子进程；重复退出先查退出原因及宿主回收记录，再调整启动方式。构建并发与资源限制沿各操作控制面；独立生命周期不能代替资源容量检查。

观察：差量能指出命令分类、持续服务 owner 和精确停止入口；交付结论回指所需生命周期等级的证据。此条不要求新建通用进程管理平台，也不自动授权全仓启动入口迁移。

## 2. 被排除条款与现行 owner

下列要求已有正文承载，本标准不重复登记。修改这些要求时改 owner，不改本标准；owner 指向本标准 §1.1 的，属同一文档内的唯一正文。

| 要求 | 现行 owner |
| --- | --- |
| 偏向前推，从上下文推断意图并做完 | [根 AGENTS.md §3](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) 第 3 条「纯说明、翻译、有界只读调查直接执行」 |
| 歧义只暂停被依赖的动作 | [根 AGENTS.md §3](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) 第 1 条 |
| 可逆操作、只读查询、已授权上下文直接执行 | [根 AGENTS.md §3](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) |
| 超出目标或新增高影响动作须确认 | [CONSTITUTION.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/CONSTITUTION.md) R6 |
| 入口只校验一次，内部信任类型 | [ub-mode](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/ub-mode/SKILL.md) Boundary Discipline |
| 外部数据只解析一次 | [ub-mode](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/ub-mode/SKILL.md) Type System Discipline |
| 禁止防御性重复校验 | [Code Review Standard](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/code-review-standard.md) §4 可达失败与责任位置 |
| `try/catch`、retry、fallback 只在可达失败处 | 同上 §4 |
| 不写无消费者的抽象或兼容层 | [根 AGENTS.md §5](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md)「复用实现」条 |
| 只清理本次获得授权的无效内容 | [根 AGENTS.md §5](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) |
| 测真实实现，少用 Mock | [Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E6%B5%8B%E8%AF%95%E9%80%89%E6%8B%A9%E4%B8%8E%E8%B5%84%E4%BA%A7%E6%B2%BB%E7%90%86) |
| 小改动直接执行，较大改动先出计划 | [根 AGENTS.md §3](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) 与 [DoD](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/dod-v1.md) |
| 完成当前任务后停止 | [根 AGENTS.md §6](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) |
| 不主动扩大范围 | [CONSTITUTION.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/CONSTITUTION.md) R6 |
| 不顺手格式化或重构无关代码 | [根 AGENTS.md §5](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) |
| 禁止 `any` 等动态类型逃逸 | [Frontend Coding Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/antfu-coding-standards.md) 3.4 |
| 完全暴露失败，不掩盖根因 | [CONSTITUTION.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/CONSTITUTION.md) P3 Fail-Closed 与附录 A 第 12 条「静默失败」 |
| 禁免责声明与固定推诿句式 | 本标准 §1.1 |
| 自然平实，禁车轱辘话与奉承 | [talk-normal](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/talk-normal/prompt.md) 第 1、5 条 |
| 主动就上下游联动提出咨询 | 根 [AGENTS.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) §6「受阻时继续独立工作」；动手改仍受 R6 约束 |
| 受阻时记录后继续其余工作，不单方面终止 | 根 [AGENTS.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/AGENTS.md) §6 与 [DoD](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/dod-v1.md) 的 BLOCKED 交接 |

## 3. 与相邻标准的分工

| 标准 | 管什么 | 与本文的边界 |
| --- | --- | --- |
| [antfu-coding-standards.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/antfu-coding-standards.md) | 前端/TypeScript 编码形态 | 语言相关写法归它；跨栈行为约束归本文 |
| [code-review-standard.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/code-review-standard.md) | 审查 finding 的复核与处置 | 审查时查什么归它；写作时该写什么归本文 |
| [dod-v1.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/dod-v1.md) | 交付完成的标准 | 完成后核对归它；过程中怎么做归本文 |

冲突时按更具体的 owner 执行；本标准在 owner 未覆盖处生效。

## 4. 验证

- 新增或修订条款：在本次差量中给出对应观察证据，或说明为何本次无法观察。
- 静默降级：`cd src/web && node_modules/.bin/eslint apps packages --rule '{"no-empty":"error"}'` 输出为空；新增 `catch` 处有处置或忽略说明。
- lint 相关条款：`cd src/web && node_modules/.bin/eslint apps packages --rule '{"no-else-return":"error","no-lonely-if":"error"}'` 输出为空。
- 索引一致性：`pnpm -C src/web verify:doc-map` 通过，`node scripts/verify-standards-reachability.mjs` 通过。
