# 假完成的四种来源：文件存在、测试通过、只做后端、页面存在

2026-03-09 的根因综合审计（[原文](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/verification/audits/ai/06-root-cause-summary.md)）汇总了 5 份审计报告，把「看起来完成了、实际不可用」的模式归并成 6 类根因，其中 4 类直接制造假完成。同年 3 月 9 日同时落地的 [DoD 三类分类](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/decisions/adr/2026-03-09-dod-v1-task-classification.md) 是针对同一问题的对策。

## 假完成的四种形态

| 形态 | 判据失效点 | 原文证据 |
| --- | --- | --- |
| 文件创建即完成 | 只检查文件存在，不看内容 | story-1-001 要求「空类占位」，全部任务标记完成 |
| 测试通过即完成 | 单测 mock 掉 API 调用，未验证真实 HTTP | 前端单测 mock 全部 API；后端 `TenantFactAppServiceTests.cs` 与 E2E spec 均未找到 |
| 只做后端仍推进 | 纵向切片只交付一半 | story-1-001 仅含后端任务（251 行），无对应前端页面 |
| 页面存在即交付 | 无质量基线，堆叠也算通过 | goods/category 页面质量评分 D（2/10） |

原文给出的复现概率分别是 90%、80%、70%、60%，且都标注「效率伤害：高」。这不是偶发，是流程缺口。

## 为什么这类判断会反复出错

判据选在了最容易满足的位置。文件系统、测试运行器、任务勾选都能给出二元信号，但这些信号与「用户能走通这条路径」之间没有必然关系。mock 掉 API 的单测尤其危险：它同时证明了两件互不相关的事——代码结构可加载，以及作者的假设自洽。

选择三类分类的代价是取证更贵：纵向切片必须给出从界面到持久化的完整用户路径，比「后端实现完成」贵得多。原文承认这一点，也承认原审计报告里的「覆盖 95%」「预期降至 20% 以下」等数字缺少统计来源，不能当作已实现收益。

## 现行落点

判据与检查清单由 [DoD v1](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/dod-v1.md#%E9%80%82%E7%94%A8%E8%8C%83%E5%9B%B4) 和 [Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md) 维护，本笔记只记录成因。三处仍然有效的约束：

- 纵向切片必须有前后端实际实现与浏览器证据，空占位不算完成
- 测试选择以原场景验证为核心，不使用实现耦合的断言充当证明
- 缺证据时标记 `Unknown/TODO` 并给出查证方法，不用推测补写

## 重议条件

当某类任务的取证成本高于返工成本，或该形态已不再出现在实际交付中，可只针对该类调整判据，不改「按实际影响分三类」这一轴。
