# 流 4：独立测试与验收流

> 本剧本供 [workloom-guide](../SKILL.md) 按需加载。遵守[测试编写边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)：运行已有测试不授予写测试权限；含糊的“继续”不构成授权。

---

## 先判授权：走 4A 还是 4B？

| 条件 | 进入子流 | 允许动作 |
| --- | --- | --- |
| **未明确授权写测试**（默认） | **4A · 只跑已有验证** | 运行现有 typecheck / lint / build / test 并如实汇报；发现缺口或失败只报告位置与原因，**禁止新增/修改/删除测试文件** |
| **任务合同或用户本轮明确授权**编写、补全或修改测试 | **4B · 完整测试与验收流** | 加载 `workloom-test` 与对应测试框架技能，按分层设计并交付测试与验收证据 |

---

## 4A · 只跑已有验证（默认）

前端新功能按 **Plan → UI → Dev** 留证：流 1 状态矩阵 → [UI 同构 Story 与人工签字](../../workloom/workloom-ui-design/SKILL.md) → [Dev 三段验证](../../workloom/workloom-frontend/SKILL.md#接线后的三段验证)。保留布局结构、交互与状态的小微调可直通 Dev。组件 Story 核验与真实 Host 读回分列。静态检查含 C17 Dialog 尺寸与 C18 文件行数。运行 `pnpm ui:inspect --story <id> --snap --tree` 观测场景，需要回放交互时加 `--script <file>`。

1. 日常内环与里程碑直修运行 `pnpm run check:fast`；跨包入口变更、PR 合入与里程碑收口运行 `pnpm run check && pnpm test`。纯 UI 微调默认走 4A；集成后在主仓核验 Orca Dark 和 T3 Light。子工作区不私启共享 `pnpm dev`。记录通过、失败和未运行项。
2. 缺覆盖时记录验证缺口；已有测试与新契约冲突时，保留测试原样，报告文件、位置和原因。若下一步确需写测试，先取得明确授权再进入 **4B**。
3. 本轮已授权诊断时，可转入[旁路 A · 复杂排障](side-flows.md#旁路-a复杂排障与防复犯)。只要求运行验证时，报告发现后停止。

---

## 4B · 完整测试与独立验收流（需明确授权）

### Step 1：测试分层与验收策略（总控）
- **主入口**：[workloom-test](../../workloom/workloom-test/SKILL.md)
- 核对授权的测试文件、操作和范围。再确定测试层级、测试目录归属、夹具与断言门禁、协议回放或浏览器验收范围。

### Step 2：按测试类型加载专项 Skill（每轮 1 主 + 0~1 辅）

| 测试场景 | 推荐 Skill | 说明 |
| --- | --- | --- |
| **红-绿-重构驱动开发 / 修复** | [mattpocock::tdd](../../architecture-and-engineering/tdd/SKILL.md) | 一个垂直行为切片一轮红-绿-重构，测试可观察行为而非内部实现 |
| **单元 / 集成测试编写与 Mock** | [antfu::vitest](../../architecture-and-engineering/vitest/SKILL.md) | Vitest 夹具、过滤、覆盖率与断言写法 |
| **浏览器 E2E / UI 自动化 / 取证** | [playwright-skill](../../quality-and-rigor/playwright-skill/SKILL.md) | 按需下钻：[core](../../quality-and-rigor/playwright-skill/core/SKILL.md)（定位器与断言）、[frontend](../../quality-and-rigor/playwright-skill/frontend/SKILL.md)（组件可定位性/`data-testid`）、[playwright-cli](../../quality-and-rigor/playwright-skill/playwright-cli/SKILL.md)（终端驱动与 trace）、[qa](../../quality-and-rigor/playwright-skill/qa/SKILL.md)（用例设计与缺陷报告） |

### Step 3：独立验收证据收口

实机验收通过并回写 Issue 证据后，将相关计划的 `verify_status` 更新为 `verified` 并归档，获关单授权时关闭对应 Issue。仅在主仓 `milestone/<id>` 集成或收口时运行 `pnpm progress:sync`。
- **进度与验收核对** → [review-goal-progress](../../quality-and-rigor/review-goal-progress/SKILL.md)
- **UI 对齐设计稿核验**：凡涉及前端交互或布局交付的里程碑与功能单，在主仓集成后，浏览器验证须在 **Orca Dark** 与 **T3 Light** 双主题下对照 [DESIGN.md](../../../../ui-design/DESIGN.md) 与该场景已签字的页面 Story 核验；从[离线评审包](../../../../ui-design/README.md)选择场景，用 `pnpm ui:inspect --story <id> --snap --tree` 留存双主题组件证据；不得以临时调试壳替代结单，也不得渲染未上线功能的假入口或假数据。
- 分别报告四类证据：**源码检查 / 运行验证 / 浏览器验证 / 人工验收**；缺失、失败与豁免保持原状，不以计划或提交代替验收。
- 涉及多轮复盘或跨会话交接，按需转 [development-handoff](../../delivery-operations/development-handoff/SKILL.md) 或按授权回写 Issue。
