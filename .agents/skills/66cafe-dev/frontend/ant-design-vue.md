# Ant Design Vue / Vben：列表与表单

适用 Backoffice 桌面 Web，AntDV 4.2.6；原生小程序沿 uni-app 组件与平台合同。先读 [DESIGN](../../../../DESIGN.md) 与 [前端规范](../../../../docs2/handbook/standards/frontend-standards.md)，CRUD 实施从 [governor](../references/task-routing.md#crud) 进入。

## 常用组件怎么使用

| 组件 | 通用接口/行为 | 本项目采用方式与容易遗漏的状态 |
| --- | --- | --- |
| Form / Form.Item | model 持有数据，rules 校验，Item name 对应字段；validate/validateFields 返回 Promise | 提交前等待校验；字段标签和错误可关联；不要将校验失败当提交成功。打开新记录时明确初始化，保持取消/失败数据规则 |
| Input / Select | value 双向绑定；Select 的 options 为 label/value，search 与选择是不同事件 | 业务检索由后端执行；远程选择器按实际合同关闭本地 filterOption；静态选项若需搜索也遵循后端搜索合同；加载/空/错误与禁用分别表达 |
| Table | dataSource、columns、rowKey、pagination；change 回报分页/筛选/排序 | rowKey 采用稳定ID，total 来自后端；受控分页与请求参数一致，不对当前页本地二次筛选 |
| Modal | open 控制显示，ok/cancel 通知动作，confirmLoading 表示确认忙态 | 自定义 footer 还须绑定其按钮 loading；业务成功再关闭/刷新，失败保留可恢复输入；焦点回到触发处 |
| Drawer | open 控制显示，close 通知关闭；销毁行为由其配置决定 | 表单内容复用当前 overlay 模块；明确取消、未保存内容与回焦，不能假定关闭已自动重置所有外部状态 |

以上是原生 AntDV 4.2.6 接口；项目封装可能提供不同参数，先读组件声明。官方 [Form](https://github.com/vueComponent/ant-design-vue/blob/4.2.6/components/form/index.en-US.md)、[Table](https://github.com/vueComponent/ant-design-vue/blob/4.2.6/components/table/index.en-US.md)、[Modal](https://github.com/vueComponent/ant-design-vue/blob/4.2.6/components/modal/index.en-US.md)、[Select](https://github.com/vueComponent/ant-design-vue/blob/4.2.6/components/select/index.en-US.md)、[Drawer](https://github.com/vueComponent/ant-design-vue/blob/4.2.6/components/drawer/index.en-US.md) 与已安装类型为版本依据。

## 搜索列表

以 [TenantTable](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue) 的 ListCrudLayout/查询动作/独立分页为例：当前 handleSearch 回到第一页，翻页读取 searchFormState.filter；该实现未分离已提交快照，不能用来证明草稿隔离。新开发按规范分离输入与已提交条件，翻页沿已提交条件。`getTenantList` 返回 body 级 items/totalCount，直接消费，不能再次 `.data` 解包。

复用共享列表骨架与页面 Adapter，不复制 Tenant 的业务字段和 Host 权限到其他页。读取型请求沿规范的 Query 工厂；Tenant 的手动查询仅说明既有响应/分页映射，不作为新实现豁免。详细源码与验证见 [场景二](../shared/scenarios.md#前端搜索列表)。

## 表单弹窗提交

以 [TenantModal.handleOk](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantModal.vue) 为例：忙态拒绝重复提交，await 校验，成功后 emit 数据快照；父层 [useTenantModal.handleSubmit](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantModal.ts) 处理请求与响应，finally 恢复 submitting。页面沿实际结果关闭和刷新。不能把收到 saved 事件当作服务器持久化成功。

新增/编辑、校验失败、服务端拒绝、再次打开、取消与焦点恢复分别验收。保留并发戳、受保护字段与本地化反馈，见 [场景三](../shared/scenarios.md#表单弹窗提交)。

## 设计系统与来源取舍

共享 CSS variables 是 token 真值：[default](../../../../src/web/packages/@core/base/design/src/design-tokens/default.css)、[dark](../../../../src/web/packages/@core/base/design/src/design-tokens/dark.css)，AntDV 映射由 [useAntdDesignTokens](../../../../src/web/packages/effects/hooks/src/use-design-tokens.ts) 持有。组件状态/variant/布局责任按现有设计和 API；WG [一致性参考](../../frontend-experience/frontend-design-guidance/references/ui-consistency.md) 已提供方法，不重复复制。

### Tailwind 3.4.19：采用布局方法，按现有配置实现

来源 [tailwindcss](../../frontend-experience/tailwindcss/SKILL.md) 为v4；项目catalog为^3.4.19，锁文件与安装为3.4.19。[应用配置](../../../../src/web/apps/backoffice-admin/tailwind.config.mjs)直接导出 [共享配置](../../../../src/web/internal/tailwind-config/src/index.ts)：content枚举workspace各包的src模板，theme.extend持有颜色/圆角/字体，darkMode实际为selector。

保留flex/grid、间距、响应式和状态变体的组合方法，Vue模板使用class；具体尺寸沿当前组件/Surface约束。颜色用bg-primary、text-foreground等已登记语义类；共享配置将primary映射为hsl(var(--primary))，变量值须为HSL通道。条件样式枚举完整类名，避免动态拼接扫描不到的类。新增源码位置时先核对content覆盖，复用共享配置，避免应用另建品牌色板。

[官方v3扫描规则](https://v3.tailwindcss.com/docs/content-configuration)、[v3颜色变量](https://v3.tailwindcss.com/docs/customizing-colors#using-css-variables)与 [selector暗色策略](https://v3.tailwindcss.com/docs/dark-mode#toggling-dark-mode-manually)已核对；v3站点标示3.4.17，本地3.4.19配置与安装实现补足实际依据。v4的@theme、CSS-first入口、自动扫描及插件安装配方继续暂缓；前端工具链owner须在明确升级任务中验证构建集成、扫描范围和目标浏览器，再恢复这些部分。

### 品牌层：有限参考，保留Surface角色

来源 [vben-brand-66cafe](../../vben/vben-brand-66cafe/SKILL.md) 无软件版本声明，本次按源码hash绑定。Gold/Maroon色板与克制质感可作为设计输入；[DESIGN的Color Palette & Roles](../../../../DESIGN.md#2-color-palette--roles)及 [Backoffice当前设计](https://github.com/66cafe/66cafe_development/blob/main/design/surfaces/backoffice.md)给出中性画布、白/浅色容器、maroon主动作和Manrope/Sora/IBM Plex Mono角色。新页面先选Surface、已接受设计及语义token，不复制历史Gold主色/Maroon整页背景。

历史色板直接落地仍暂缓：缺少本任务接受的具体Surface设计与状态/对比度证据，且与当前Backoffice默认角色不同。恢复由对应设计owner确认目标Surface、色彩角色和明暗/交互状态，随后工程owner沿共享token实现并完成相应视觉与可访问性验证。该限制不阻塞使用现有组件与品牌语义。

### Token映射：采用真实传递链，保留旧预设缺口

来源 [vben-token-map-66cafe](../../vben/vben-token-map-66cafe/SKILL.md) 的单一变量来源、页面不写主色字面值、复用暗色和ConfigProvider方法可采用；按当前实现追踪：

1. [preferences.updateCSSVariables](../../../../src/web/packages/@core/preferences/src/update-css-variables.ts)设置html.dark、data-theme并将偏好颜色转为CSS通道变量；builtinType存在不表示专属选择器已实现。
2. [主题常量](../../../../src/web/packages/@core/preferences/src/constants.ts)已有66cafe选项；[Backoffice覆盖](../../../../src/web/apps/backoffice-admin/src/preferences.ts)声明colorPrimary为hsl(0 69.4% 35.88%)。共享CSS默认同值；实际颜色还可能受缓存偏好/运行时覆盖影响，源码不能替代computed style证据。
3. Tailwind读取语义变量；useAntdDesignTokens将--primary/--card/--foreground分别映射到colorPrimary/colorBgContainer/colorTextBase；[app.vue](../../../../src/web/apps/backoffice-admin/src/app.vue)把tokens和明暗算法交给ConfigProvider。映射测试入口为 [use-design-tokens.test.ts](../../../../src/web/packages/effects/hooks/src/use-design-tokens.test.ts)，替身测试不证明整页视觉。

旧html[data-theme="66cafe"]整套预设继续暂缓：当前default/dark CSS没有该专属块，旧hex/rgba值与现有hsl(var(...))消费者格式不兼容，默认圆角也为0.625rem而非旧0.75rem。恢复由主题owner取得已接受预设需求，逐项对照变量格式/角色及偏好覆盖顺序，补实现和映射测试，再验明暗切换、刷新持久化与真实页面。当前知识补充不创建选择器或修改主题。

## Verification

选择受影响表单/列表测试与类型检查；视觉范围才验证主题、状态、焦点、小屏/遮挡及原浏览器要求。Vben checklist 的跨四应用整体验收、固定尺寸与2000层级常量需当前消费者依据，不能从历史摘要变成新硬规则。来源与选段见 [31项清单](../references/knowledge-sources.csv)。
