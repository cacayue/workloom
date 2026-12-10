# Workloom 工程工具链

从实际导入文件开始，找到所属包、直接依赖及执行这段代码的目标。共享包约定见[工程规范](../../../../../docs/handbook/standards/engineering-and-writing.md#工程变更)。

## 找到检查入口

从当前 checkout 的 workspace、包清单、锁文件、脚本和 CI 确认工具版本与命令。递归脚本只覆盖有对应脚本的工作区包。日常内环与里程碑直修运行 `pnpm run check:fast`；跨包入口变更、PR 合入与里程碑收口运行 `pnpm run check && pnpm test`。定位失败时从消费包运行已有脚本，例如 `pnpm --filter <消费包名> run typecheck`，确认输出确实包含目标包。缺少入口时记录缺项。测试用例与证据选择见[测试技能](../../workloom-test/SKILL.md)，产物启动见[构建技能](../../workloom-build/SKILL.md)。

`check:conventions` 报错时按编号定位：

- C22：跨包导入走包入口，不用相对路径穿包；C25：Provider 不反向导入 runtime。
- C23：禁用 `@ts-ignore`，使用 `@ts-expect-error` 须写理由；C24：禁用 oxlint 规则须点名规则并在 `--` 后写理由。
- DOC-LINK：核对文档相对链接的目标文件；归档计划引用的是当时的源码，不在此检查范围。

## 资料维护

更新工具版本时，从本地上游资料核对对应章节，再修订本目录的项目指引。pnpm 参考[工作区](../../../architecture-and-engineering/pnpm/references/core-workspaces.md)和[版本目录](../../../architecture-and-engineering/pnpm/references/features-catalogs.md)，Vite 参考[构建](../../../architecture-and-engineering/vite/references/build-and-ssr.md)，Vitest 参考[用例过滤](../../../architecture-and-engineering/vitest/references/features-filtering.md)。编译器语义以[TypeScript 官方专题](../../../../references/standards/typescript/README.md)为据。T3 Code 和 Orca 的采纳依据见[工程工具链资料](../../resources/sources.md#工程工具链)。
