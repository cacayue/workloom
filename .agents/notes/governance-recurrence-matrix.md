# 仓库门禁：五类错误与复跑入口

适用于 #179 的 `check:conventions`。在隔离 worktree 创建临时普通源码或 Markdown，按下表先跑坏例，再换为合法近邻。每次核对规则 ID 和退出码，最后删除临时文件并复跑。不要写入测试文件。

| 错误类别 | 强制机制 | 历史反例或可复查的源码证据 | 复跑命令 |
| --- | --- | --- | --- |
| 现行文档指向失效文件 | DOC-LINK 检查现行 docs、仓内 DOCUMENTATION.md 和治理入口的相对链接目标，以及 Markdown 跨页和页内锚点；[扫描范围](../../scripts/conventions/docs-and-plans.mts)排除归档计划与外部原文。 | `9e481e7c` 的 #171 活动计划仍指向已改名的 workloom-router.mjs；`3126462` 修正链接。临时坏链 issue-179-missing.md 退出 1，改为 ../README.md#目录 退出 0。 | `pnpm run check:conventions` |
| 以相对路径绕过包入口 | C22 解析导入目标并比较所属包；不按 ../ 个数猜测。 | 与 [provider-registry 的包名导入](../../apps/server/src/providers/provider-registry.ts#L1-L6) 对照：#179 在同目录临时导入 ../../../../packages/contracts/src/index.ts 报 C22；包名及包内 ../../src/providers/driver-registry.ts 均通过。此例是 CLI 探针，不是历史生产事故。 | `pnpm run check:conventions` |
| 隐藏 TypeScript 错误 | C23 禁 @ts-ignore；@ts-expect-error 需要非空理由。 | 锁定参考[手册:872、877](../references/standards/typescript/handbook/functions.md#return-type-void) 有裸指令；[编译示例:76–87](../references/upstream/pstack/poteto-mode/scripts/watch-pr/types.compile.ts#L76-L87) 逐条给出了理由。两者均在门禁范围外；在自维护源码临时放入无理由指令报 C23，附理由放行。 | `pnpm run check:conventions` |
| 宽泛或无解释的 oxlint 屏蔽 | C24 要求具体规则和 `-- 理由`。 | `9e481e7c` 的 [ResizeHandle:16](../../apps/desktop/src/components/workbench/resize-handle.tsx#L16) 仅列规则；`bc77786e` 补明可交互分隔条不能用普通 hr 替代。临时裸屏蔽及仅列规则均报 C24。 | `pnpm run check:conventions` |
| Provider 反向依赖 runtime | C25 独立检查 providers 的导入目标，服务端仍允许 Effect。 | `bc77786e`：provider-host.ts:8–9 与 provider-registry.ts:8–10 共 5 条；加入 C25 后五条全部报错。`9b99cd94` 将策略收回 [runtime.prepare](../../apps/server/src/runtime/runtime-host.ts#L41-L54)，临时重新导入 runtime-ports.ts 也会报 C25。 | `pnpm run check:conventions` |

## 本机能读，提交中缺失（M1.11）

#810 的报告归档后在开发机能打开，Git 更改列表却只有工作项和临时文件。原因是报告被忽略，工作项又把路径写成行内代码。仅检查文件存在或刷新界面都无法发现。aab015458 改为[随仓报告](../../artifacts/issue-810/20261230/published/verification.md)，并保留私有原件。

暂存后跑 pnpm run check:fast，观察 EVIDENCE 提示，再从目标提交读回附件。下一次独立交付若没有比原断链检查更早发现遗漏，复核是否撤下提示，不据本例升级门禁。
