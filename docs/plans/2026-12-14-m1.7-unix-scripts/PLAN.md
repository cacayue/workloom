# Workloom 工程脚本完整重构

[工作项](../../work/m1.7-unix-scripts.md) · [ADR 0021](../../decisions/0021-arch-driven-local-pm.md) · M1.7 / foundation · 基线 11a7d360

## 交付边界
保留根命令名、参数、已有管道、机器输出和退出码语义。重构全部自有脚本的执行边界，保留正确的领域算法与第三方工具。根入口清单见下表，向下追踪 workspace、直接 node 调用、Git Hooks、CI、技能与手册。不开第二套 CLI，不改 T3、模型、UI、测试或门禁强度。历史 #277 已完成，不复用其验收。

## 入口清单与归属
| 范围 | 根命令 | 目标职责 |
|---|---|---|
| 项目账本 | pm:scan pm:check pm:view pm:new pm:gh pm:status pm:roadmap | 数据源、校验、渲染、写入、远端适配和组合分离 |
| 检查 | check:fast check check:conventions check:knip lint test typecheck typecheck:scripts | 保留选择与缓存策略，逐项报告，汇总真实状态 |
| 仓库交付 | flow delivery prepare worktree:setup | 钩子协议独立，查询和写入分离，安装明确生命周期 |
| 工程资料 | reference guidance skills:check skills:sync storyboards:build storyboards:check tokens:sync tokens:check | 只读检查不写；生成成功后才替换目标 |
| 外部工具 | router metrics:crap metrics:dry metrics:mutate db:verify-migration | 区分安装、计算与验证，管理临时目录和锁 |
| 构建 | build desktop:unpacked desktop:package storybook:build | 保留原生构建器；依赖失败不继续打包 |
| 服务与人工操作 | dev storybook:dev storybook:preview ui:inspect ui:verify | 区分常驻、自动采集和显式人工模式；保留现有授权要求 |

## 目标结构与调用方向
package.json 只做命令映射和简单转发。领域 CLI 负责参数、输入源、展示与退出；领域函数接收类型化数据，不直接退出进程。复用 scripts/pm/jsonl.mts 和现有 runCli，不改变 ADR 0021 的跨工具 JSONL。

只在 scripts/lib/process.mts 共享子进程启动、取消、限时、信号与收尾；不把业务重试、GitHub 写入、检查选择或输出格式塞进执行器。已有 dev 进程组清理作为平台参考，避免重复托管。第三方直通命令不套空壳。

## 输入与管道契约
- pm:check --scan 明确忽略 stdin，作为 Agent 本地检查标准用法。终端裸调检查本地；管道、文件仍校验原数据。保留 --root、--strict-drift 组合。pm:view、pm:gh enrich 裸终端立即打印用法并非零退出；pm:gh sync 保留本地和管道来源，不能因输入异常切换为全仓写入。
- 非 TTY 开放管道和慢上游无法可靠区分。仓内自动调用必须显式选扫描或连接真正的生产者；短任务由调用者设截止时间，超时报告等待来源。外部无限开放管道仍按原协议等 EOF，不承诺自动识别。空流、坏行不能回退本地。保留 Git pre-push 的 stdin 和人工 UI 取证。
- pm:status 与 pm:roadmap 用 Node 组合现有工具，逐段核对结果，避免依赖默认 Shell 的 pipefail。上游失败取消下游；生成文件先写同目录临时文件，所有阶段成功再替换。保留远端不可用时现有明确降级语义。CI 仍使用 pipefail；远端写入前完成输入校验和生产者成功确认，不靠事后退出码撤销写入。

## 执行、输出和取消
- stdout 保留原 JSON、JSONL、视图或既有结果；新增诊断、进度、耗时只走 stderr。check:fast 复用选择逻辑，任务结束立即报告，未完项定期报名称和耗时，限制诊断缓存并保留失败详情。guidance scan 对启动失败、信号、非零退出分别报告；保留 Knip 等工具特定状态解释。
- 启动后只能进入成功、失败、超时、取消之一。取消后停止调度，先终止自有子进程，宽限后收回仍存活的自有进程树，等待输出关闭再释放锁、清理临时文件。超时或信号不得转成成功。常驻服务仅限制启动探测，不限制正常运行时长。
- delivery 的查询取单次上限与总剩余时间较小值，保留状态变化及退出码 3；reference 分开配置 clone、fetch，禁用隐式询问。router setup 拆出安装和模型准备，仅成功写标记。写操作超时结果未知时先读回，禁止盲重试。保留原 Git、gh、pnpm、uv 工具链及平台兼容性，不引入守护进程。

## 同一候选内的实施顺序
1. 记录所有根入口、子命令、直接调用方的输入、输出、退出、写入及取消基线。对照 scripts/__tests__ 与 CI；复核超过 400 行的 reference.mts、workloom-router.mts，只抽出外部执行职责。
2. 修改共享进程边界，同步重构 PM、检查、远端、安装和服务调用方。替换隐式读入、批次结束才报错、信号误判、未检查的组合管道；保留明确的原生工具直通。
3. 同一差量更新 package.json、工作流、钩子、手册和技能示例，刷新受影响的路线图并检查差量。清除无调用旧实现，不保留双轨开关。顺序仅表示依赖，不分批合入。

## 一次切换的验收门槛
- 输入：终端直调不误等；保持打开的非交互输入下 --scan 能结束；慢管道不截断；坏快照与空流失败。用与本地结果相反的快照证明消费了上游数据。
- 组合：上游输出部分有效记录后失败，整体失败，路线图未替换、同步未开始；机器输出仍能由原消费者解析。
- 调度：快失败与慢任务并行时立即看到失败；信号中止不能返回成功。取消后无自有孤儿进程、残锁或错误成功标记。用隔离目录核对，不触碰真实远端写入。
- 核对原 41 项及实际增量，运行 pnpm run check:fast、pnpm run check && pnpm test 和已有 PM 管道检查。只运行现有测试；需要新增测试或真实远端写入时另核授权。缺必验项不合入。
- 任一契约不满足，整体退回候选，保留已知可用版本。已发生的外部写入按回执核对，不以代码回退代替数据恢复。
