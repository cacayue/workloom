---
name: code-smell-detector
description: Assess structural code smells for refactoring, maintainability investigations, or a concrete structural concern. Use evidence and existing task records; ordinary bug fixes do not require a smell scan.
---

# Code Smell Detector

识别代码坏味道，给出证据、风险排序和重构建议映射。该 skill 面向“结构质量 / 可维护性”问题，不替代调试、QA、安全审计或性能分析。

## 何时使用

优先用于以下请求：

- “这段代码是不是有坏味道？”
- “这个函数太长/这个类太大/代码很乱，怎么重构？”
- “帮我扫一下这个文件/目录的设计问题”
- “给我一份 Fowler 风格的坏味道报告”
- “把结构分析结果留档”

以下情况不要主导：

- 根因排障、500 错误、异常栈 → 走 debugging / investigate
- 安全漏洞审计 → 走 security / review
- 性能瓶颈 → 走 benchmark / profiling
- 纯 lint / formatter / typecheck / test 问题 → 优先现有工具

## 分析流程

1. 判断输入模式：`snippet` / `file` / `directory`。
2. 若为文件或目录，先读取相关源码和调用方；目标属于下述脚本支持范围时，可用 `scripts/smell_scanner.py` 收集轻量统计。
3. 需要 Fowler 风格知识映射时，读取 `references/smells.md`。
4. 先收集证据，再命名坏味道；不要先贴标签。
5. 输出对话摘要。
6. 默认将结论和证据引用写入原 Issue、Plan 或交接。用户要求专项报告时，沿 [产物卫生规范](../../../../docs2/handbook/standards/repository-artifact-hygiene.md) 使用 `test-reports/code-quality/<run-id>/`，并由原任务引用；不为一次扫描另建 latest 副本或索引。纯只读分析输出对话即可，仓库写入继续遵守 Issue-first。

## 目录扫描规则

- 仅扫描任务相关目录。脚本递归枚举，默认最多收集 30 个候选文件；实际范围以输出文件清单为准。
- 目录模式仅纳入 `.js .ts .tsx .jsx .py .java .kt .go .rs .json .yml .yaml`；`.cs`、`.vue` 未纳入。ABP/Vue 目标直接核查源码、调用方和已有测试，报告脚本未覆盖的范围；无此证据时保持 `Not inspected`。
- 脚本只统计行数和正则匹配形状，不提供语言语义或跨文件分析。显式传入 `.cs`、`.vue` 文件得到的统计也不能证明语义覆盖。
- 脚本跳过 `node_modules/`、`.git/`、`dist/`、`build/`、`coverage/`。选择输入时另行排除锁文件、二进制和生成产物，不能假定脚本已完成这些过滤。
- `coverage_mode: full` 仅表示脚本候选扩展名在数量限制内的枚举结果；不包含被排除的文件，也不证明目录完整审查。达到限制时保留 `sampled`，另列人工核查和未检查范围。
- 目录级跨文件结论若缺少明确调用链，只能用“迹象 / suspected / possible”表述。

## 误判控制

- 不要把框架约定、生成代码、适配层直接判成坏味道。
- 不要用产品代码标准苛责一次性脚本。
- 函数长、类大不等于一定有问题；要看职责、分支、耦合和修改成本。
- 读不到的内容写 `Unknown / Not inspected`，不要脑补。

## 输出要求

### 对话摘要

至少包含：

1. 扫描对象与范围
2. Top smells（最多 3-5 项）
3. 优先整改顺序
4. 限制说明
5. `refs`

### 报告模板

```markdown
# Code Smell Scan - <target>

## Scan Metadata
- Scan date:
- Target:
- Input type:
- Coverage mode:
- Language assumptions:

## Executive Summary
- Overall risk:
- Top 3 smells:
- Recommended first remediation theme:

## Findings Overview
| ID | Smell | Confidence | Severity | Scope | Primary target |
|----|-------|------------|----------|-------|----------------|

## Detailed Findings
### CS-001 - <Smell>
- Target:
- Evidence:
- Why it matters:
- Confidence:
- Severity:
- Recommended refactorings:
- Suggested first step:
- Notes / uncertainty:

## Cross-file / Cross-module Patterns

## Suggested Remediation Order

## Limitations

## Refs
```

## 发现字段

每个发现尽量包含：

- `id`: `CS-001` 这类稳定编号
- `smell_name`
- `confidence`: `high / medium / low`
- `severity`: `high / medium / low`
- `scope`: `snippet / file / cross-file / module`
- `target`
- `evidence`
- `recommended_refactorings`
- `suggested_first_step`

## 治理边界

扫描报告是 **analysis artifact（分析工件）**，不是 source of truth（真相源）。

- 不要用扫描报告覆盖 handbook / blueprint / story / task 文档
- 不要把采样分析结论说成项目冻结事实
- 所有摘要都带 `refs`

## 工具说明

- 轻量统计脚本：`scripts/smell_scanner.py`；能力及覆盖限制见上文“目录扫描规则”。
- 知识骨架：`references/smells.md`
- 初始 eval：`evals/evals.json`

若用户明确要“继续实现重构”，应把本报告当输入，再切换到合适的实现流程。
