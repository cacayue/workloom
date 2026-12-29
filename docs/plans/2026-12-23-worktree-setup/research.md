# 技术调研与取舍

[返回方案](PLAN.md) · 源码阅读，非运行验收。T3 采用本地 Reference 快照 66cc44d75b（2026-11-30），不推断后续版本。

| T3 证据 | 对 Workloom 的影响 |
| --- | --- |
| [配置合同](https://github.com/pingdotgg/t3code/blob/66cc44d75b/packages/contracts/src/t3ProjectFile.ts#L38) 与 [解析顺序](https://github.com/pingdotgg/t3code/blob/66cc44d75b/packages/shared/src/projectScripts.ts#L11)：项目覆盖与默认设置参与解析，首个 runOnWorktreeCreate 生效 | 一期只设一个入口，消除多脚本优先级歧义。 |
| [终端执行](https://github.com/pingdotgg/t3code/blob/66cc44d75b/apps/server/src/project/ProjectSetupScriptRunner.ts#L274) 与 [首次启动](https://github.com/pingdotgg/t3code/blob/66cc44d75b/apps/server/src/orchestration-v2/ThreadLaunchService.ts#L1167)：默认并行，async 为 false 时等待并拦截异常退出 | 依赖未装完就读代码会产生误判。A 只做阻塞式执行，直接观察进程退出，不从终端提示符推断结果。 |
| [恢复检出](https://github.com/pingdotgg/t3code/blob/66cc44d75b/apps/server/src/orchestration-v2/ProviderTurnStartService.ts#L982) 另有启动前处理 | 恢复也检查准备状态，区分重建目录和重连已有进程。 |

Workloom 基线 618ecd88：[建树](../../../apps/server/src/runtime/workspace-git.ts)区分项目基线和委派来源 HEAD；[首发](../../../apps/server/src/runtime/launch-thread.ts)与[委派](../../../apps/server/src/runtime/orchestration-facade.ts)各自负责登记、解锁和回滚。在创建函数内执行安装会混淆登记失败与脚本失败；只在桌面等待则覆盖不了委派和恢复。因此由 Host 统一决定请求是否可执行。

[仓库交付工具](../../../scripts/delivery.mts)已有[安装命令](../../../package.json)，可作为未来验收样例，不是产品默认值。项目导入静态扫描仍不执行脚本。不自动探测包管理器、不共享可写 node_modules，不引入第二套编排器。实施前核对 Host 现有进程取消与日志能力；缺口仅限本次初始化所需的退出、终止与恢复。
