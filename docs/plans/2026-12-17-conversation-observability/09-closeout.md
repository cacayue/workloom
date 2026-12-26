# M1.10 收口复盘｜插话投递和运行终态仍会混淆

2026-12-23 21:49:31 +08:00 开始。[里程碑](../../milestones/M1.10.md)保持 active。主仓与远端候选 4d98f4e8，基线 dev 41b2535d。单机、多线程并发、成员插话与重启。覆盖全量工作项及高风险调用链，未逐行审查所有驱动与迁移。

## 判定依据

- 独立 L2（21:50:29–21:51:49 +08:00）：check 六项通过，含 knip、9 个剧本、双端构建与 Storybook；test 43 文件 434/434。仅文档并行变化。原始本机日志目录 /tmp/workloom-m110-4d98f4e8-l2-pytdTL。回归通过不推翻下列新反例。
- 197 个提交、461 个变更文件，+43,021/−11,060。产品手写源码 66,946 行，脚本 9,457、文档 38,398、技能 6,227。非合并提交中 run-query、provider-registry、runtime-host 分别改动 12、11、10 次。
- run-query、runtime-host、measurement-writer 三文件：CRAP 输出 11 个函数，无 LCOV；DRY 空表未报告有效扫描量。二者均无有效质量样本，不据此拆模块。
- 以主仓 39 项为准，跨分支汇总状态不作分母。24 done、12 verifying、3 撤项 open → 32、4、3。核销 D8 规划、W0、P1、P3b、P4a/b、测试试点与纠偏。原 F1A–F4A 七单既有验收不覆盖下列新发现。历史 [46 场](../../work/m1.10-test-system-rebuild.md)为各场候选累计，非本版全量重跑。
- [测试 P4](../../work/m1.10-test-system-pilot.md#p4-index)按复盘启动时间封存，0/4，无新样本证明推广收益。复盘发现不是截止前送验样本。

## Wave 1 · 修正后才能放行

1. **F3B，Desktop：插话未确认或遭拒，标题却为已完成。** [队列](../../../apps/server/src/persistence/runtime/queue-store.ts#L40)将未知插话置为 queue 并保留目标；拒绝为 cancelled/steer。[摘要](../../../apps/desktop/src/features/thread/run-evidence.ts#L62)优先采用目标 Run 成功，未知判断只认 steer。候选函数复现：按输入、命令两种入口分别查询未知与拒绝，四组均为 completed/sage。先按所查输入的投递事实判标题、色调，再显示实际执行背景。按真实队列状态修正同构场景；在原页面复核两入口、正常送达与改排队后新 Run，查看不得重发。
2. **F3A / F4A，Host 与 Desktop：同一成功插话被判成未发送。** [成员结算](../../../apps/server/src/persistence/runtime/delegation-store.ts#L395)生成结算 Run B，共享原执行 A 的 Attempt。[投递投影](../../../apps/server/src/persistence/runtime/run-continuity.ts#L6)按 A 得 delivered/seq9，按输入、线程或 B 得 notSent/null（生产函数对照）。[原件定位](../../../apps/desktop/src/features/thread/original-member.tsx#L32)要求 B 自有 Attempt，定位失败待实页确认。按[真实执行归属](../../../apps/server/src/runtime/runtime-host.ts#L875)核对授权委派、目标、绑定和 Attempt，三入口对照同一输入、序号、原件与消费，不复制 Attempt 或用量；错绑必须拒绝。

同批修后由独立验收者重跑原反例、4A 及 L2。不得将纯函数读回写成端到端通过。

## Wave 2 · 定向核查

3. [成员详情](../../../apps/server/src/runtime/orchestration-facade.ts#L356)及同文件 574–595 行目录在子授权后等待父授权。动态权限源在等待中撤销成员时，旧判断可能仍返回正文。静态待证，默认本机未注入动态源。Host 负责人控制等待窗口复现，检查最终同步授权与失权裁剪。
4. [协作投影](../../../apps/server/src/persistence/runtime/run-collaboration.ts#L41)在分页前按委派、运行逐项查询。先测大库首屏与续页再决定批读，不以缩小权限检查或截断历史换速度。
5. [线程说明](../../../apps/desktop/src/features/thread/DOCUMENTATION.md)第 87 行原与同文第 67 行及控制器第 59 行矛盾。本次已校正：编辑保留冻结请求，另存新稿。

## 仍需补证与交付边界

- [P2](../../work/m1.10-d8-p2.md) 的 J5 后续已由 [P3b](../../work/m1.10-d8-p3b.md) 补齐；与 [P3a](../../work/m1.10-d8-p3a.md) 共用 J4 缺口。Codex、Pi 已各用完四轮。真实旧凭据失效、前缀次数、驱动失活与升级需补证；Antigravity 无强制只读，不按只读授权运行。
- 既有 Provider 关单记录不能代替 [Pi 同线程改档后实际调用](../../work/m1.10-provider-p1.md)第 46 行及[旧托管委派跨升级](../../work/m1.10-provider-p3.md)第 80 行。迁移负责人先证明旧写者安全退出且保留排队委派，再验同库新旧任务与追问。不得绕过 cutover_guard，普通主线程排队不是替代样本。
- [B3](../../work/ux-b3-project-input-story.md) 输入、选区、草稿与项目切换及 [B4](../../work/ux-b4-paper-scale.md) 小图、持续阅读与动效仍待人体验，见 [A2](../../milestones/A2.md)。[PM 校验](../../../scripts/pm/check.mts#L62)拒绝 shipped 下任何非 done 项。

### 2026-12-26 · [范围处理](../../work/m1.10-closeout-archive.md)

[F4B](m1.10-f4b.md)、[F5A](m1.10-f5a.md)、[F5B](m1.10-f5b.md) 按撤项归档，不计交付。B3、B4 仅余上述真人体验，移交 A2，仍为 verifying。原候选统计不回改，技术补证仍由 M1.10 负责。

**Global Non-Goals**：不恢复撤项，不改默认采集，不合并本机与 MCP 授权，不弱化写者退出保护，不因热点引入新框架。[P5](../2026-12-23-d8-p5/PLAN.md)仅进 M1.11 草案。
