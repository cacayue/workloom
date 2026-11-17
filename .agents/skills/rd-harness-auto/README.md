# RD Harness Auto 使用指南

使用 `$rd-harness-auto` 开始研发事项。根入口先根据可验证事实选择交付模式。

验证已有业务流程时，直接使用独立的 [`$business-flow-test`](business-flow-test/SKILL.md)。它负责准备、执行与证据交接，普通单元/组件回归保持原生命令。研发变更在 Develop 交接前完成所选测试，再由 `rd-harness-accept-change` 核对验证包；触发独立审查条件时使用只读 Reviewer。

```text
使用 $rd-harness-auto。
目标：修复商品列表请求失败时没有错误提示。
依据：Issue #123 的复现步骤与已批准错误态。
允许路径：src/web/apps/backoffice-admin/src/views/product/goods/
验证：该页面相关测试与浏览器断言。
```

`LIGHT` 适用于预期明确、范围和验证可定位的局部变更；它直接进入实现、验证和 LIGHT 复核。`STANDARD` 继续使用 PM、UI、Contract、Plan、Review、Develop、Accept 与 Release 的完整阶段链。

阶段已经明确且属于 STANDARD 时，可以直接调用对应 Skill，例如 `$rd-harness-plan-change`。直接调用 Develop 或 Accept 时也必须提供 `deliveryMode`；缺省模式为 STANDARD。

完整阶段链：

```text
PM skeleton → UI → Contract → PM materialize → Plan Change
→ Review Change → Develop Change → Accept Change → Release Change
```

跨仓调用先按 [跨仓研发文档同步](references/management-documentation.md) 解析活动 Issue 选中的产品 checkout，并按 [RD Harness Command Index](references/command-index.md) 执行真实脚本与参数。缺少目标 checkout、canonical source 或 readback 时停止并记录 `BLOCKED` / `NEEDS_CONTEXT`；管理仓同名快照不参与 fallback。

LIGHT 的输入、范围、证据和升级条件见 [Light Change](references/light-change.md)。AIDLC Initiative、Delivery Gates execution package 和外部命令签名只属于 STANDARD，详细规则见 [AIDLC Stage Contract](references/aidlc-stage-contract.md)。
