---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/722
---

# 将 Storybook 工作台流程纳入 UI 设计技能

扩展 workloom-ui-design，统一组件查找、候选比较和 Story 留存方式。不新增技能，不改产品或签字门禁。

## 验收标准

- [x] 从技能入口可找到开发与离线查组件方法、候选比较条件和保留依据。
- [x] 交接仍要求人工签字和真实 Host 验证，技能目录与入口一致。

## 执行步骤（Tasks）

- [x] 整理工作台指引，更新技能入口、索引和目录。
- [x] 在切片核验引用、工作项和仓库检查。

## 验收证据

里程碑直提被 PR_REQUIRED 拒绝，转独立切片验证。
从技能入口核对了组件查找、候选比较、留存和签字交接。pnpm pm:check --scan、pnpm run check:fast 通过，pnpm run check 六项通过，pnpm test 通过 43 个文件、436 项测试。下一步通过 PR 合回 milestone/m1.10。

## RC.16 复核 · 已关闭

PR #723 的 b2ea8da8 已合入。复核技能索引与目录均指向 workloom-ui-design；入口可达开发和离线组件查找、可交互对照与留存规则，仍要求人工签字及正式 Host 验证。
