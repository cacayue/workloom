# 全量 4B 变更清单

[实施单](../../work/m1.10-test-system-rebuild.md) · [逐项行为、反例与处置](baseline.tsv)

## 如何核销

用 `pnpm exec vitest run --includeTaskLocation --reporter=json` 的文件、位置和完整名称关联参数分支。静态 list 在本机漏掉两处非 Windows 条件声明。重构后行号可以改变，按输入、触发、可见结果认领原行为；不要以新旧总数相等代替核对。声明编号 242、243 分别是断管写入与忽略 SIGTERM 后的强制退出。

| 入口 | 负责发现的错误 | 核对方式 |
| --- | --- | --- |
| [快检](../../../scripts/check-fast.mts)与[选测](../../../scripts/flow-context.mts) | 增删文件、跨包依赖导致相关测试漏跑 | 核对 testTargets 的包、文件和 whole，再看 Vitest 实际命中；允许零命中的 related 命令不能单独证明行为通过 |
| [四项目入口](../../../vitest.config.mts)与[环境隔离](../../../scripts/testing/vitest-env-setup.mts) | 测试未被发现、共享目录或真实用户配置污染 | 对照文件清单、跳过项、临时根及退出清理；Host 只替换外部 Provider，Adapter 保留真实协议边界 |
| [CI](../../../.github/workflows/ci.yml) | 静态检查、打包或完整套件失败 | 根 check 与 test 分开读结果。Story 构建不签桌面行为，数据库升级按受影响迁移另验 |
| [Desktop 4A](../../../.agents/skills/verify/RUNBOOK.md) | 真实入口错误、重发、错对象、刷新丢失 | 同一候选、实例、输入与最终业务记录配对；卡片存在不等于走通 |

根套件外的 [Pi 运行器](../../../.agents/skills/delivery-operations/pi-agent-cli/) 有 shell 和 SDK 自测，[视觉工具](../../../.agents/servers/visual-answer-runtime/test/) 有四个 Node 自测文件。它们由各工具维护；参考镜像和 SourceProject 不作为 Workloom 产品检查。不能把根套件通过记为这些入口通过。

基线末列按原声明组列出本次本地候选实际执行的声明行。多行表示拆分或分散保护，同一组的参数分支共用位置；原始名称和 Git 线索留在前列。

## 按文件授权的候选变更

编号指重构前的声明，不是 Issue。每行只允许改写所列行为的既有检查，必要时在本文件内拆成正反例或补参数。合并仅限 10 → 9、17 → 25、175 → 179；必须先证实目标位置能抓同一反例。此批授权不含整文件删除、放宽门禁或改生产实现。120 的调用迁移和 223 的双入口排序修复另获授权，见实施单。若已由其他位置保护、超出 4B 范围或与现行契约冲突，记录依据，不为凑数而改。

| 文件 | 编号与验证行为 |
| --- | --- |
| [scripts/__tests__/cache-properties.test.mts](../../../scripts/__tests__/cache-properties.test.mts) | 1 改写增量诊断与全量一致；2 改写稳定文件免重读且新鲜等长覆盖可见 |
| [scripts/__tests__/flow-and-delivery.test.mts](../../../scripts/__tests__/flow-and-delivery.test.mts) | 9 改写里程碑高风险修改须PR；10 合并单应用允许直修；11 改写切片可清理旧文档；17 合并提交类型及编号必填 |
| [scripts/__tests__/flow-properties.test.mts](../../../scripts/__tests__/flow-properties.test.mts) | 21 改写失败及未解决讨论优先阻断；23 改写快检合并历史与本地差量并选测；24 改写反向依赖闭包用于选测；25 改写角色、删除保护和单号绑定 |
| [scripts/__tests__/pm-gh.test.mts](../../../scripts/__tests__/pm-gh.test.mts) | 30 改写尊重人工改动的状态标签；33 改写坏托管区和缺证据独立拒绝；35 改写补充关联PR和CI不改源 |
| [scripts/__tests__/pm-pipeline.test.mts](../../../scripts/__tests__/pm-pipeline.test.mts) | 39 改写输入缺计数或存在分支冲突须失败；42 改写视图不把工单完成当验收且幂等写入；44 改写架构时间不构成漂移，工作树优先 |
| [scripts/__tests__/policy-properties.test.mts](../../../scripts/__tests__/policy-properties.test.mts) | 45 改写测试授权不能由否定或只读请求取得；46 改写终态证据须匹配线程、运行和可见消息；49 改写禁用运行器代码但允许文字 |
| [scripts/__tests__/test-policy.test.mts](../../../scripts/__tests__/test-policy.test.mts) | 50 改写Story交互、文档和非桌面测试可用；52 改写多种模块引用触发C10；53 改写Storybook禁用成员须追溯原绑定；54 改写依赖、命令和配置逐项拦截；56 改写隔离供应商与禁止真实等待 |
| [packages/contracts/src/runtime/__tests__/delegation.test.ts](../../../packages/contracts/src/runtime/__tests__/delegation.test.ts) | 57 改写协作开关兼容；59 改写子线程查询与追问边界；60 改写线程输入与删除路由 |
| [packages/contracts/src/runtime/__tests__/protocol-contracts.test.ts](../../../packages/contracts/src/runtime/__tests__/protocol-contracts.test.ts) | 78 改写看板来源和读取 |
| [packages/contracts/src/runtime/__tests__/thread-reference.test.ts](../../../packages/contracts/src/runtime/__tests__/thread-reference.test.ts) | 84 改写线程引用防伪 |
| [packages/provider-core/src/__tests__/session-invariants.test.ts](../../../packages/provider-core/src/__tests__/session-invariants.test.ts) | 93 改写选项规范化 |
| [packages/provider-core/src/__tests__/stdio-and-env.test.ts](../../../packages/provider-core/src/__tests__/stdio-and-env.test.ts) | 102 改写JSONL 任意分块 |
| [packages/provider-core/src/skills/__tests__/scan.test.ts](../../../packages/provider-core/src/skills/__tests__/scan.test.ts) | 106 改写继承白名单隔离 |
| [apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts](../../../apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts) | 107 改写角色工具前缀；108 改写RPC身份与委派隔离 |
| [apps/server/src/persistence/__tests__/sqlite-persistence.test.ts](../../../apps/server/src/persistence/__tests__/sqlite-persistence.test.ts) | 114 改写跨连接抢占；115 改写提示片段持久化 |
| [apps/server/src/providers/__tests__/delegation-driver-mount.test.ts](../../../apps/server/src/providers/__tests__/delegation-driver-mount.test.ts) | 122 改写Codex 委派挂载 |
| [apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts](../../../apps/server/src/runtime/__tests__/bdd-thread-workbench.test.ts) | 137 改写锁等待取消 |
| [apps/server/src/runtime/__tests__/bdd-workspace-worktree.test.ts](../../../apps/server/src/runtime/__tests__/bdd-workspace-worktree.test.ts) | 144 改写工作区差异；145 改写移除槽保留历史 |
| [apps/server/src/runtime/__tests__/context-continuity.test.ts](../../../apps/server/src/runtime/__tests__/context-continuity.test.ts) | 153 改写上下文预算与恢复分类 |
| [apps/server/src/runtime/__tests__/delegation-control-plane-sse.test.ts](../../../apps/server/src/runtime/__tests__/delegation-control-plane-sse.test.ts) | 155 改写子线程只读；156 改写共享看板 |
| [apps/server/src/runtime/__tests__/delegation-lifecycle-races.test.ts](../../../apps/server/src/runtime/__tests__/delegation-lifecycle-races.test.ts) | 173 改写实际目标归属 |
| [apps/server/src/runtime/__tests__/delegation-readonly.test.ts](../../../apps/server/src/runtime/__tests__/delegation-readonly.test.ts) | 175 合并只读父拒绝auto；177 改写私有选项绕过；179 改写权限交集为空 |
| [apps/server/src/runtime/__tests__/orchestration-facade.test.ts](../../../apps/server/src/runtime/__tests__/orchestration-facade.test.ts) | 194 改写归档删除清理；197 改写追问授权边界；200 改写裸目标默认选项；202 改写异步授权与查询成本 |
| [apps/server/src/runtime/__tests__/usage.test.ts](../../../apps/server/src/runtime/__tests__/usage.test.ts) | 216 改写用量迁移与窗口 |
| [apps/server/src/persistence/runtime/__tests__/delegation-store.test.ts](../../../apps/server/src/persistence/runtime/__tests__/delegation-store.test.ts) | 220 改写委派准入和只读；223 改写结果处置 |
| [apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts](../../../apps/server/src/providers/codex/__tests__/codex-adapter-contract.test.ts) | 230 改写工具错误呈现 |
| [apps/server/src/providers/codex/__tests__/usage.test.ts](../../../apps/server/src/providers/codex/__tests__/usage.test.ts) | 241 改写账号与单轮用量分流 |
