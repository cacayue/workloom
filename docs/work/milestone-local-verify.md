---
milestone: M1.11
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/774
---

# 里程碑 PR 本地验证与统一质量入口

按[交付流程](../handbook/workflows/issue-driven-development.md)和[本地工作项决策](../decisions/0021-arch-driven-local-pm.md)，由交付脚本按目标分支选执行环境，检查本身不认识 PR。一次切片完成。保留独立验收、评审和发布权限。不是计费失败后的自动降级，不新增跳过参数、服务或证据库，不处理 #773 的合并。

## 验收标准

- [ ] 同仓切片到 milestone/*，无远端任务或旧 Check 已通过时，pnpm delivery pr status 和 watch 只读报告待本地验证。主树不在里程碑时，push 和 PR 操作须显式指定与工作项一致的目标；主树已有里程碑时不能覆盖。pr merge --exec 才验证并合并。dry-run 无副作用。保留草稿、冲突、未解决评审、分支归属及其他失败或未知检查阻断；不得笼统放行 UNSTABLE。
- [ ] 在干净隔离 worktree 验证确定的目标与来源合并树。来源单独通过但与目标组合失败时，远端不变、原工作区不变。安装或检查失败、中断、任一端更新均停止；清理只涉及自建资源。执行前重读两端及合并条件，锁定 head；合后核对父提交和树。目标端竞态只能事后检测，异常报告已合入事实，停止后续操作，不重试或自动回滚。
- [ ] dev/main 的 PR 与推送继续跑 Check；缺失或失败不能用本地替代。保留既有交付范围，不增加发布能力。旧 PR 的失败单独处置，不按账单文本或编号放行。

## 执行步骤（Tasks）

- [x] 统一 pnpm run verify 为 pnpm run check && pnpm test；两环境 Node 24、冻结锁安装。仅移除 Check 的里程碑 PR 触发。保留快速检查和其他工作流。
- [x] 复用 scripts/delivery.mts 的状态判定和 Git 进程工具，区分可开始验证与可提交合并。可信交付进程保管凭据，候选执行不继承写凭据；拒绝跨仓。同步操作手册及根入口。
- [ ] 开发负责人跑已有快检、全检与测试，隔离验证上述反例和成功路径；记录首次失败及缺证。独立验收复核实际入口，真实写入须在获权切片进行。恢复时成对还原触发与判定，不关闭全仓 CI。

## 验收证据

首败：[PR #773 的 Check](https://github.com/cacayue/workloom/actions/runs/52552102181/job/162596839546) 因计费未启动；仅停用工作流仍触发 CHECKS_NONE。既有 436 项结果不作为本候选证据。

- 候选：`chore/issue-774-milestone-local-verify`，基线 `origin/milestone/m1.11@83f9e79f`。切片归属读回：#774，`PR_WKT_SLICE`，允许提交。
- 开发检查：首次快检与全检因重构后两处旧 `pr` 引用失败（TS2304）；改为读取快照结果后，快检 155 项脚本测试通过，全检六阶段及全仓 43 文件 / 436 项测试通过。
- 隔离自验：首次演练的临时仓锁文件不完整，冻结安装正确阻断。用 pnpm 生成锁文件后，来源树通过；组合树触发业务断言失败，未改原仓 HEAD 或工作区。运行过程中未读到宿主环境哨兵或宿主文件；两次验证均清理了自建验证目录。
- 缺口：GitHub 实际合并写入及合后父提交/树读回未执行。由获授权的独立 Verifier 验真；本项保持 open。

### a401b772 验收失败与修复

- 首败：主工作树在 `main` 时，`pnpm delivery pr status --base milestone/m1.11 --json` 退出 2，仍提示“无法确定切片目标里程碑，请指定 --base”。旧绿色 Check 也会误将里程碑 PR 判为可直接合并。
- 修复后，原 status 命令及 watch、merge dry-run 均到达 GitHub，返回当前切片尚无 PR。create dry-run 显示目标 `milestone/m1.11` 和 `Refs #774`；传 `milestone/m1.10` 返回 `WRONG_BASE_BRANCH`。
- 判定复验：旧绿色 Check 与空检查均只得出 `LOCAL_VERIFY_REQUIRED`；失败、未知、待完成和草稿不放行，dev 仍要求远端 Check。真实 PR 写入及独立验收继续待办。
- 真实旧检查读回：历史里程碑 PR #767 的 Check 已通过，当前判定仍包含 `LOCAL_VERIFY_REQUIRED`；已合入状态和其他阻断照常保留。
- 本轮快检 155 项通过，全检六阶段通过。首次全仓测试 435/436：P15 缓存属性测试超过既有 5 秒限制，首败日志保留。
- 按原配置单独重跑 `pnpm test`：43 文件、436 项全部通过。
- 独立评审复核了阻断条件。只读环境不能启动 Bubblewrap；随后在 Linux、Node 24.21.0、pnpm 12.21.0 下对 83f9e79f 与 88ca196f 执行隔离验证，返回树 9f392650，全量 436 项通过。来源单独通过的反例在组合后被拒绝，取消路径正常停止。合入前须以最新两端重新验证。
