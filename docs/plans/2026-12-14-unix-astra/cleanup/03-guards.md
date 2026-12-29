# 03 · 先清无效配置，再决定是否撤销硬拦截

由治理脚本维护者按 G1 至 G4 核对。路径相对仓库根。每项先用当前规则对照旧错、修复和合理替代；示例是待验证输入，不是已发生的误报。采用前明确撤销哪种保护，不能把文档评审说成等效自动检查。

## G1 · 无来源的 PLAN 诊断映射

从 scripts/conventions/shared.mts 的 guides 反查所有 fail 调用、动态生成的诊断码及报告消费者。当前只发现 PLAN 映射。仍无生产者才删该映射；保留同组 C21 和显式 PM 导引。核对坏 Hook 路径与无效工作项仍报原诊断，指引可读。若有动态消费者则保留。

## G2 · 空机器策略入口

核对 .agents/policies/ 是否仍只有 README，检查隐藏文件、执行器、索引及外部约定。无消费者时，将「只接纳有执行器的策略」留在父级，撤掉空目录入口；同步 .agents/AGENTS.md、仓库布局、链接和 docs-and-plans.mts 扫描清单。若路径已被宿主使用则保留。验收：导航无断链，实际策略仍能找到负责人和执行入口。

## G3 · 旧编排措辞

检查 scripts/conventions/docs-and-plans.mts 的 DOC-STALE-ARCH 四组正则：旧串行工具、全部完成才唤醒、失败次数触发 gate、三道看门狗。比较「要求使用 submit_serial_steps」与「为何弃用 submit_serial_steps」。两者都拦时，逐条决定是否仍值得禁止字面出现。

撤销意味着旧契约文字可重新进入现行架构。由架构维护者对照 09-orchestrator.md 和实际暴露工具评审；若必须自动阻止回流而无等效证据，保留该条。获批全撤才移除对应诊断映射，不改 DOC-LINK、DOC-ADR。

## G4 · Skill 历史词表

在 scripts/sync-skills.mts 分组评估：旧主题 Orca Dark、T3 Light；技术名 openspec、rd-harness；旧项目 66cafe；旧路径 docs2/、.gos/、CONSTITUTION.md。先比较历史引用和错误操作指令，再比较失效链接与合法文字。优先取消旧主题名硬拦截，不整表删除。

链接检查只覆盖真实链接，无法阻止纯文字误导或跨项目内容污染。逐组列出放行风险、审查人和保留理由；需要强保护时不撤。核对目录、路由和链接仍能识别原错误，同步检查摘要，避免继续宣称已检查退役词。

**出口**：每项独立记录范围和审批。用隔离副本复核反例，运行 `pnpm run check:conventions`、`pnpm skills:check` 及适用门禁；误放行未批准的错误则恢复该项规则与引用。进入 [04](04-tools.md)。
