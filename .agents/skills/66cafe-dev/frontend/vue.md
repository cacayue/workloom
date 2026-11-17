# Vue、Router 与 Pinia

适用：Vue 页面、组件、可复用状态与导航。目标 Backoffice 为 Vue 3.5.27 / Router 4.6.4 / Pinia 3.0.4；Antfu Pinia 参考面向4.0.3，因此这里只选已核对的3.x基础机制。

## 响应式与职责

**框架机制**：ref/reactive 保存源状态，computed 表达派生值；watch 处理请求、订阅等副作用。watch 应观察真正变化的输入，清理旧副作用以避免失效结果覆盖；Vue 3.5 的 onWatcherCleanup 必须在同步执行段注册。组件同步创建的 watcher 与组件生命周期关联，异步创建的监听需明确停止责任。

**项目写法**：沿 Vue Composition API/TypeScript；props 传输入、emit 表达动作，真正双向契约才用 v-model。只把具有明确责任和生命周期的逻辑抽到 composable；简单纯计算保持函数。参考 [vue-best-practices](../../vuejs-ai/vue-best-practices/SKILL.md) 的核心 reactivity/SFC/data-flow/composables 资料，继续保留其必要读取链。

**实例**：[TenantTable](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue) 持有搜索输入与查询动作；[useTenantTable](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantTable.ts) 持有加载/错误/分页结果。实际分工先读调用方，不能仅按行数拆文件。

## 状态归属与导航

组件状态留组件；跨消费者共享身份/偏好复用现有 store；服务端查询缓存沿项目 Query 工厂。Pinia 的 state/getter 解构用 storeToRefs 保持响应式，action 可直接取；不要为单个弹窗另建全局 store。

同一路由不同 params 可能复用组件，不能只依赖 mounted 重新取数；监听实际参数或使用合适的更新守卫。异步守卫等待所需结果，回跳目标检查允许范围并防重定向环。路由守卫提供导航体验，服务端继续持有权限。必要时读取 [Router 参考](../../vuejs-ai/vue-router-best-practices/SKILL.md)。

已有 VueUse 能力可以减少监听与清理代码，但先核对目标包安装版本和具体函数文档；源清单的 AUTO/EXTERNAL 不是新增依赖授权。不复制整份函数目录、不默认引入 SSR/Nuxt 或新的状态容器。

## Testing

复用 [Vue 测试方法](../../vuejs-ai/vue-testing-best-practices/SKILL.md) 的用户可观察行为、异步更新和生命周期 wrapper。让测试观察输入→界面/请求合同→结果，避免只断言内部函数调用或 snapshot。DOM 更新和 Promise 完成分别等待；替身提供依赖响应，不能提供被断言的目标行为。

应用标记采用真实 role/label/可访问名称，必要 data-testid 使用稳定业务键，保持原消费者；方法来自 [playwright-frontend](../../playwright-skill/frontend/SKILL.md)，不因此调用浏览器执行器。

### Vitest 4.1.0 项目适配

来源 [antfu::vitest](../../antfu-ecosystem/vitest/SKILL.md) 面向5.1.0-beta.1；这里只提炼 core-config / features-mocking 已在4.1.0官方资料、安装类型及现有用例核对的部分。项目 [vitest.config.ts](../../../../src/web/vitest.config.ts) 使用 defineConfig、Vue/VueJsx 插件、明确 alias、happy-dom、30秒测试超时，并排除E2E/Node原生测试；新测试复用对应工程配置。

- 从 vitest 显式导入 describe/it/expect/vi/beforeEach。vi.mock 会提升；factory依赖的共享变量通过 vi.hoisted 定义，不能依赖尚未初始化的普通顶层变量。
- vi.fn / mockResolvedValue / mockRejectedValue 提供依赖结果；vi.mocked只提供类型辅助，不会把真实函数变成mock。
- clearAllMocks清调用历史且保留实现；resetAllMocks还重置mock实现；restoreAllMocks恢复spyOn的原对象方法，不能替代前两者清理模块mock。按测试拥有的资源选择清理，并显式恢复可变fixture。

实际例：[useTenantTable.test.ts](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/__tests__/useTenantTable.test.ts) 用vi.hoisted持有store替身，beforeEach清调用记录并重设身份/请求结果。例中的console spy与具体业务fixture不整段复制。异步界面仍按Vue更新/Promise完成边界等待。

[4.1.0官方Vi文档](https://github.com/vitest-dev/vitest/blob/v4.1.0/docs/api/vi.md)是本次API核对依据；Context7的4.1.6结果仅作定位，未冒充目标版本。当前安装4.1.0，来源中的v5 vi.when、toHaveBeenExhausted及未核验的beta配置继续暂缓：测试维护者遇到具体消费者后，须取得目标版本API/类型证据并以对应小用例复验；若须升级，另走依赖升级任务。沿 [测试标准](../../../../docs2/handbook/standards/testing-standards.md) 与 [场景命令](../shared/scenarios.md) 选最低有效验证层。

官方依据：[Vue watchers](https://vuejs.org/guide/essentials/watchers.html)、[Pinia 3.x stores](https://pinia.vuejs.org/core-concepts/)、[Router 动态参数](https://router.vuejs.org/guide/essentials/dynamic-matching.html)。来源选段与未迁入部分见 [清单](../references/knowledge-sources.csv)。
