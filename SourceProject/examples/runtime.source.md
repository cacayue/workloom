# 服务重复启动与状态漂移：先核身份，再看健康

适用：dev-cli 的启动编排、run 隔离与派生 registry 排障。本文维护故障机制和恢复判断；当前入口、授权及验收由[Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md)与[dev-cli 手册](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/tools/dev-cli/README.md)维护。

## 现象与身份检查

2026-04-12 的 legacy gate 失败位置在 recipe spec、租户 readiness 和 backend minimal stack 之间移动；某条 spec 恢复后整条 gate 仍不稳定。2026-04-13 则出现 `stack up` 返回新 `wtId/runId` 与 started，随后 `service status` 却返回旧 run 和大量 stopped。两案分别涉及启动竞争与观测缓存，需分开验证。

今天遇到类似现象，先使用当前支持的 `python tools/dev-cli/dev.py runtime status`、`test debug --json` 或 `service health --service <实际服务名> --json` 确认工作树、runId、startupMode及端点。用当前合同提供的路径定位日志，不猜端口、不按历史地址重启。历史案例比对了 `run-namespace.json`、`processes.json`、`service-registry.json`；只有同一 run 的状态才可互相解释。

## 根因一：同一次 backend 启动由两个阶段持有

legacy 的 `test run` 先调用 `stack.up()` 后台拉起 backend，gate 随后又执行 `backend-minimal-stack`。两条路径争用 build/wrapper/输出目录，产生重复 prebuild、残留 wrapper、端口回收和产物锁问题。反复改 Select、POST 或 locator 只能触及漂移的叶子症状。

当时有效修复是在 `test run` 传入 `defer_legacy_startup_to_gate=True`，让 `stack.up()` 在该模式仅准备 runtime，由 gate 启动一次 backend；`gate-step-plan.mjs` 显式接收 startup mode。配套 prebuild 将 owned-port stop、clean、restore、serial build（`--no-restore`）分离，提高失败定位能力。它们属于2026-04实现，恢复当前环境前须核对现有控制面，不能直接运行旧启动脚本。

## 根因二：registry 存在被误当成仍然有效

`ServiceRegistry.load_or_rebuild()` 曾在文件存在时直接 load/probe，未比较当前 runtime。案例中 namespace/processes 已属新 `run-wt2-...`，registry 仍属旧 `run-wt1-...`，于是旧端口和状态进入新报告。

当时新增 `_load_runtime_metadata()` 读取当前 runId/startupMode；发现任一与 registry 不同就 `rebuild(probe=False)`。恢复的是观测身份。同期 backend startup log 仍卡在 restore、服务确实未监听，这个启动问题需要单独排查，不能随 registry 修复宣布健康。

## 兼容入口：JSON污染会制造虚假的身份不兼容

[3月31日worktree-id复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-03-31-dev-cli-worktree-id-json-warning-pollution.md)记录迁移parity中Python json.loads失败：旧worktree-id.ps1改为deprecated stub后，Write-Warning提示混入调用方捕获的JSON输出。此时还未进入身份字段比较，直接排查分配算法会偏离失败层。诊断应先保留原始输出并检查是否为单个JSON文档，再比较合同字段；原观察限定该PowerShell调用链，不推广为所有宿主的流重定向行为。

历史修复在-Json模式传-SuppressWarning，只输出ConvertTo-Json结果；非JSON人工模式继续提示，legacy-wrapper-usage.log继续记录旧入口使用。清除全部弃用提示及telemetry会丢失迁移观察，给解析器增加任意前缀剥离则会容忍协议漂移；原有效路径保持结构化载荷与人类提示分离。

原test_runtime.py与整个dev-cli测试集均通过，后者46 passed；日期版本为2026-03-31，没有独立commit或原测试报告可读回。本轮确认scripts/worktree-id.ps1已不存在，旧parity命令与stub参数仅作历史解释。恢复现有CLI协议问题时应在实际消费者捕获方式下验证完整载荷可解析、退出状态正确，并分别确认人工提示及telemetry仍按合同产生；禁止为复验恢复已退役启动入口。

此案直接关联的[迁移Plan](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/references/60-plans/dev-cli/dev-cli-sole-control-plane-migration.md)已在[Workspace经验](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/lessons/runtime/2026-10-18-workspace-entry-build-and-cache.md#%E8%BF%81%E7%A7%BB%E8%AE%A1%E5%88%92%E4%B8%AD%E7%9A%84%E9%95%BF%E6%9C%9F%E7%BA%A6%E6%9D%9F%E4%B8%8E%E5%BE%85%E6%A0%B8%E5%86%B3%E5%AE%9A)核对：parity承担兼容基线职责，批准及cutover完成证据仍待恢复。长期经验维护于本文，Plan执行步骤和批准保持原位。

## AuthServer前置缺失与旧进程：同一500背后的两项检查

[03/07 strict E2E恢复记录](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/abp-studio-authserver-strict-e2e-recovery.md)描述health-status返回500并提示The Libs Folder is Missing，以及ABP Studio显示Stopped/Starting而旧AuthServer进程仍监听的组合。原诊断分别检查初始化所需前端库、开发证书与实际进程归属；控制面状态不能证明旧实例已退出，缺库报错也不能单独证明证书同样缺失。

原恢复通过init-solution统一准备libs和开发证书，再检查AuthServer及Gateway健康，确认陈旧AuthServer身份后才定向替换，并复验strict gate。关闭CheckLibs会隐藏前置缺口，按端口批量杀进程会越过工作树隔离。当前恢复应使用上述dev-cli权威入口确认实例及授权，初始化可能涉及下载和证书写入，须按现行安全规则处理，证书禁止提交。

原文状态标“已验证”，正文主要给预期健康响应、验证命令和产物清单，没有具体runId、实际退出码或测试结果。因此保留为历史恢复路径，最终通过证据待核。文中的50005/50010、WT_ID=3、.sisyphus runtime、test:backend:minimal-stack及prepare:*均属当时入口，不能直接用来操作当前环境。

恢复按原症状复验：缺库提示消失、正确实例健康、网关可达，再检查原gate阶段和最终结果。没有stale进程证据时无需终止任何进程；已确认初始化前提却仍失败时继续沿日志定位，不机械要求先执行全部历史步骤。此例补充启动身份与前置条件经验，操作维护源仍为当前runtime及测试标准。

## 恢复步骤与预防

1. 保留失败 run 的状态与启动日志，确认观察身份和目标实例一致。
2. 身份不一致时沿控制面的重建机制恢复派生观测；禁止把历史 registry 手工改“绿”作为修复。历史手工注入旧 run/端口仅是受控回归实验。
3. 身份一致后检查当前失败 step。若两个阶段启动同一实例，收敛唯一启动 owner并显式透传模式；清理只针对已确认归属的本任务进程。
4. 重复同一观察/启动场景：缓存修复证明新 run 和端口被采用；编排修复证明单路径启动及所选 gate 的各 step。页面测试通过不能覆盖启动编排的失败。

预防重点是缓存复用键及启动职责，避免增加另一套自动重启。验证范围按当前任务选择；旧文“任何收口先跑最高权威入口”的泛化建议已由现行测试选择标准限定。

## 原版本与证据

- [双启动事件（2026-04-12）](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-04-12-dev-cli-gate-orchestration-legacy-double-start-race.md)：Windows `codex-e2e-batch7-20260412` 工作树，`run-2026-04-12T04-28-13-261Z` 的 gate 记载 passed、flakeSuspect=false，七个step通过；全仓单测另有 category 超时。原文 Windows artifact 位置是历史定位符，本机未恢复原 gate JSON。
- [旧registry事件（2026-04-13）](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-04-13-dev-cli-service-status-stale-registry-run-context-mismatch.md)：registry测试18、stack测试9通过；CLI注入实验恢复 `run-wt2-2026-04-13T01-37-50-923Z` 和7710；单测fixture端口9310。这些数值分别属于原实测和fixture，不是当前端口合同。

原文 `stack up --exclude-backend-services settings`、旧 `service status` 及直接启动脚本均保留作历史复现；当前可用命令回读 dev-cli 手册。上述启动与registry两文未提供独立 commit，版本精度限于日期、工作树和run。本次未启动服务或重跑产品测试。
## 构建元数据成本：去重收益与冷竞态分别验收
[10月19日联合复盘](codex://threads/01a153b1-c4b0-7b70-bde2-7d22659968b6)回读[#327](https://github.com/66cafe/66cafe_development/issues/327)：TargetPath求值108→54、配对节省24.590秒，证据仅属于独立helper；默认runner的冷角色缺DLL竞态有不同触发顺序。去重后仍须保留完整图准备及缺元数据失败关闭，不能以局部测量宣布默认runner已修或整场达到120秒。
消费修复前核对调用链与实际集成提交；修复所在分支、当前checkout和运行实例分别留证。去重复用原调用次数/同输入冷暖测量，冷竞态用原缺DLL顺序反例及准备后的同场景验证。未变的有效证据继续复用；删除声明数量不直接证明提速，准备、执行、审批及人工交接耗时分别记录。
