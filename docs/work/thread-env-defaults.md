---
milestone: M1.11
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/801
---

# 新对话按项目环境与基线启动

## 验收标准

- [x] 从已有工作树 A 普通新建、项目加号及空白草稿选项目均不继承 A。默认隔离时两次首发从指定里程碑分别建立 B、C；本地模式使用项目根。
- [x] 同分支新建、明确选树及已有对话保持绑定。复用空草稿不沿用过期选择，有内容的草稿和失败重试不重置。配置的基线失效保留草稿且不降级。

## 执行步骤（Tasks）

- [x] 统一普通新建入口，保留显式选择。复用现有 Host 和基线配置，不改并发策略。

## 验收证据

e657efb：独立真实 Host 与桌面端核对普通新建、同分支、本地模式、草稿保留与失效基线重试的受理及 Git 绑定；受控 Provider 不覆盖模型执行。原始基线及候选首败见 [PR 记录](https://github.com/cacayue/workloom/pull/803#issuecomment-8212464455)。委派用例曾把 natural-root 的结果唤醒当作 ro-root；显式消费并核对两个线程后，原权限断言单跑通过。

独立复验 b8fc79a：pnpm run verify 六项检查通过，43 个文件、434 个用例通过；保留拒绝可写委派、错误码及允许只读委派断言。产品代码与已验 4A 候选一致。
