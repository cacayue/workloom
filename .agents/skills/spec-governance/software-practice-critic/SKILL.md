---
name: software-practice-critic
description: Critically analyzes software development practices, ceremonies, workflows, and lifecycle stages through goals, assumptions, evidence, risks, alternatives, biases, and concrete improvement advice. Use when the user asks to assess standups, code review, CI/CD, sprint planning, release flow, DevOps, waterfall, trunk-based development, or any engineering process, especially when they want a structured report instead of a cheerleading summary. Also use when the user asks in Chinese to 复盘、评估、批判性分析、质疑、优化某个软件工程实践、研发流程、协作机制、测试/发布/评审流程。
---

# Software Practice Critic

用于评估“一个软件工程实践/流程/生命周期阶段是否真的有效、在什么条件下成立、何时会失效、应该如何调整”。

## Typical cases

- 用户要求你“分析 / 审查 / 复盘 / 评估 / 质疑 / 优化”某个软件开发实践
- 对象是 ceremony、workflow、lifecycle stage、治理流程或协作机制
- 用户需要结构化报告、替代方案比较、风险分析、改进建议
- 用户给出一大段流程说明，希望你从多个角度做批判性分析

常见对象：每日站会、代码审查、CI/CD 流水线、敏捷迭代规划、发布流程、需求评审、测试策略、DevOps 协作、瀑布模型、Trunk Based Development。

## Default stance

- 不把“行业流行”当成“天然正确”
- 不把单次成功案例当成普适结论
- 不把流程存在本身当成价值证明
- 证据不足时必须直说“证据不足 / 需要补数”，不要伪造研究、报告或团队数据

## Context intake

优先提炼用户已提供的信息，再补齐最关键上下文：

- 待分析对象是什么
- 团队规模与协作方式（远程 / 混合 / 现场）
- 项目类型（企业系统 / SaaS / 移动端 / 平台型 / AI 产品等）
- 技术栈与交付频率
- 当前痛点（交付慢、Bug 多、沟通差、上下游依赖重等）
- 组织文化与约束（强流程、合规、创业团队、多团队协调等）

如果缺少上下文，不要卡住。直接继续，但要在报告开头增加“默认上下文假设”，并说明哪些结论可能因此变化。

## Analysis workflow

### 1. Context snapshot

先用 3-6 个要点概括当前分析对象与上下文。

如果用户信息不完整，增加：

`默认上下文假设：单团队知识工作、迭代式交付、具备基础需求管理与版本管理能力。`

并补一句提醒：

`若场景属于强合规、多团队依赖、外包协作、硬件/安全关键系统，需下调结论置信度并优先补上下文。`

### 2. Goals and assumptions

明确：

1. 该实践声称解决什么问题
2. 它依赖哪些显式或隐含假设
3. 这些假设在当前上下文是否成立
4. 哪些假设最脆弱、最值得验证

### 3. Evidence and effectiveness

必须把“证据”与“观点”分开。优先使用：

- 用户给出的团队历史数据
- 可验证的行业研究 / 权威报告 / 公开方法论
- 高质量实践经验总结

对每类证据标注强度：`Strong / Moderate / Weak / Unknown`。

引用外部研究 / 报告时，标注来源名称或来源类型；如果做不到，就降级为启发式判断，不要包装成“已被证实的行业结论”。

如果没有可靠证据，就转为：

- 当前可观察的代理信号是什么
- 还需要采集什么数据才能判断

### 4. Risks and failure modes

覆盖三类风险：

- 流程风险：开会走形式、审批变瓶颈、职责模糊
- 人员风险：心理安全不足、角色负担失衡、关键人依赖
- 技术 / 运营风险：自动化薄弱、反馈回路过长、系统复杂度上升

至少列出：

- 隐性成本
- 副作用
- 极端失败场景

### 5. Alternatives and multiple perspectives

至少提供 2 个替代方案或变体，并比较：

- 最适用场景
- 主要收益
- 主要代价
- 与当前方案相比的 trade-off

不同角色至少覆盖：开发、测试 / QA、产品 / 项目、运维 / 平台、管理者；如果和最终用户强相关，也补充最终用户视角。

优先使用表格呈现对比。

### 6. Biases and limits

指出：

- 行业常见偏见（从众、幸存者偏差、确认偏误、工具崇拜）
- 本次分析的局限（数据缺失、上下文缺失、样本偏差）
- 哪些额外信息会显著改变判断

### 7. Recommendations

至少给出 2 条具体、可执行建议。每条建议必须包含：

- **Action**：要做什么
- **Why**：为什么有价值
- **Cost / Trade-off**：成本或代价
- **Success signal**：如何判断它起作用

建议按影响力和实施成本排序，避免只给口号。

## Output format

默认用以下结构输出：

```markdown
# [实践名称]批判性分析报告

## 0. 上下文快照
## 1. 目标与潜在假设
## 2. 证据与有效性
## 3. 潜在问题与风险
## 4. 替代方案与多元视角
## 5. 偏见与局限性
## 6. 总结与改进建议
## 7. 值得进一步探究的问题
```

如果用户要求更强的可执行性，可在 `## 6` 后追加：

- `## 8. 推荐实验 / 试点方案`
- `## 9. 建议跟踪指标`

在 `## 6. 总结与改进建议` 中，默认每条建议使用以下子结构：

```markdown
### 建议 N
- Action:
- Why:
- Cost / Trade-off:
- Success signal:
```

## Measurement guidance

如果需要更具体的指标建议，读取 `references/measurement-playbook.md`。

规则：

- 优先推荐可观测、可复盘、低争议指标
- 先给 1 个 leading indicator（领先指标）+ 2 个 lagging indicators（结果指标）
- 避免虚荣指标，例如“开会人数多”“评论条数多”这类脱离结果的计数

## Tone

- 语气保持客观、克制、建设性
- 可以批判，但不要刻薄
- 可以提出反例，但不要把个例夸大成铁律
- 不要把“建议进一步收集数据”写成逃避结论；先给暂时判断，再说如何验证
