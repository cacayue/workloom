---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/656
---

# 修复里程碑 Roadmap 自动回写的提交标题

## 验收标准

- [x] 里程碑提交带正确编号，保留跳过重复 CI 的标记；无差量时不提交。
- [x] 合入后核对 GitHub Actions 回写的 Issue 绑定，并逐字节比较远端 ROADMAP.md 与完整仓库重算结果。

## 执行步骤（Tasks）

- [x] 用原始快照复现提交失败，修正标题并在隔离远端验证重复运行。

## 验收证据

[首次失败](https://github.com/cacayue/workloom/actions/runs/52035419281)：镜像成功，提交标题缺失里程碑后缀。以 1db90787 的台账和仓库钩子复验，原提交被拒，新提交以 (M1.10) 结尾，正文保留 [skip ci]，隔离远端收到提交，再执行无新提交。隔离样本缺少 ui-design/DESIGN.md，产生的 3 行标题差异不代表线上快照过期。完整仓库重算与原快照一致；首次失败日志记录了 31 条待回写绑定。dev 的直推保护仍生效。

[修复 PR #657](https://github.com/cacayue/workloom/pull/657) 合入 milestone/m1.10（9b316a08）后，[自动同步任务](https://github.com/cacayue/workloom/actions/runs/52036903184) 成功。[机器人提交 04569661](https://github.com/cacayue/workloom/commit/04569661) 回写的 31 个文件及其 ref 与首次失败日志逐项匹配。完整仓库重算结果与该提交的 ROADMAP.md 逐字节一致（9,860 字节），无需改写快照。回写后 pnpm pm:check --scan 通过。
