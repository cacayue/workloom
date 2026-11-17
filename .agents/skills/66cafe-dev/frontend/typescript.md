# TypeScript：类型边界与查询模型

适用：请求 DTO、页面状态、表单输入与错误处理。目标 Backoffice 安装 TypeScript 5.9.3；版本以 [项目映射](../shared/project-map.md) 为证据。

## 输入边界

**语言机制**：类型断言只改变编译器理解，无法校验 JSON。外部数据先按 `unknown` 理解，再用 typeof、null 检查、属性检查或既有 schema 收窄；`any` 会传播不受检查的值，不能用它证明数据合法。

用可辨识联合表达相斥状态，读取字段前先判断 discriminant。可选字段、`null`、空字符串应与 API 更新语义一致；表单的“未修改”和“清空”不能都用 truthy fallback 表示。泛型用于保留输入/输出关联，运行时仍需要边界校验。

**真实例子**：[useTenantModal](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantModal.ts) 的 `readActivationState(value: unknown)` 显式接受既有数字/枚举名并拒绝未知值；`resolveManagedField` 通过 own-property 区分缺字段与显式输入。只参考这些符号，文件内其他历史写法不自动成为规范。

## 查询与异步

输入草稿、已提交查询、分页和请求结果分别拥有状态。API DTO 复用生成类型，页面适配类型只表达页面需要的差异。`Promise<T>` 说明异步结果，不说明是否会拒绝；失败路径要恢复 loading，保留错误语义。取消和晚返回覆盖由现有请求/Query 层与真实调用方协作，见 [请求专题](../shared/requests.md)。

**项目约束**：[前端规范](../../../../docs2/handbook/standards/frontend-standards.md) 持有后端搜索和请求职责；[Antfu 规范](../../../../docs2/handbook/standards/antfu-coding-standards.md) 持有本地编码约定。已有 `#/` 与 workspace 导入保持，不根据上游偏好更换 aliases、lint、包管理或目录布局。

**团队偏好来源**：Antfu Coding Practices 与 ECC Readability/KISS/YAGNI 只提炼清晰类型、命名和可读性；复杂类型可具名，简单类型保持就近。固定行数、强制新文件、React Hooks、强制 snapshot 和发布/提交规则不迁入。

## 局部代码检查

WG frontend-code-doctor 仅贡献题纲：追踪外部类型收窄、监听/计时器清理、用户文案 i18n、表单标签、键盘与焦点。关键词命中建立待查候选，结合可达调用链与实际影响定级；单个 any/console/中文字符串不直接判为 P0。跨端 API 可达性只在 [uni-app](uniapp.md) 的矩阵检查一次。

验证：选受影响类型检查与行为测试；边界测试让未知枚举、缺字段、显式清空等真实错误能独立失败。已有例见 [useTenantModal.test](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/__tests__/useTenantModal.test.ts)。

来源：[TS Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)、[31项来源](../references/knowledge-sources.csv)、[WG 许可与选段](../references/wg-skills-adoption.md)。本卡为本地适配，未复制上游扫描脚本。
