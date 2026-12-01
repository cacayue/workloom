---
type: dev-plan
issue: 149
milestone: null
track: flow
code_status: merged
verify_status: pending-e2e
prs: [158, 162]
updated_at: 2026-12-01
created_at: 2026-11-30
task_type: 工作台双语试点
status: archived
---

# #149 工作台简中与英语切换

所属 [Issue #149](https://github.com/cacayue/workloom/issues/149)。切片分支 `feat/issue-149-workbench-i18n`。试点基线 `0f7e430b`，交付已对齐 `milestone/m1.3@dbc57692`。保留 [#151 的重启恢复流程](../../archive/2026-11-30-issue-151-t3-restart-recovery/PLAN.md)，不恢复「待核对」或人工解除。Issue 尚未指定产品里程碑；这里的基线不是 M1.3 收口承诺。

**目标与授权**：用户在同一个工作台窗口切换界面语言，不重启、不下载语言包、不丢失活跃会话或草稿。计划已审查，两阶段实施与隔离 Host 故障注入已获授权；测试文件写入及 Git 交付仍分别按授权执行。人验要求沿用 Issue 的 `human-verify`。

**试点边界**：工作台壳、工作台设置、对话侧栏的时间与所属控件文案、设置内 Host 诊断。覆盖这些表面的标签、按钮、工具提示、空状态、状态提示与无障碍名称。右侧面板外框和复用的 Host 概览属于试点；内嵌 Provider 列表、详情内容不属于试点。会话正文、Composer 主体、其他页面、Provider 原文、用户保存的内容与历史标题不迁移。本地 Web 与未来 Electron 壳共用 React 词典；本轮不做安装版偏好迁移、原生菜单或通知同步，不抽共享包，不引入账户偏好、服务端词典、运行时继承或授权之外的发布承诺。

实施按两个阶段推进，均归属 #149：先完成基础设施，再迁移试点界面。对照[多语言改造清单](LOCALIZATION-CHECKLIST.md)先完成 P01–P03，再处理 P04–P15；L 项仅作后续登记，K 项是原样保留的边界。

## 1. 状态与行为合同

| 所有者 | 合同 |
| --- | --- |
| 桌面 i18n 模块 | `UiLocale = "zh-Hans" \| "en"`；`LocalePreference = UiLocale \| "system"`。现有 `useUiStore` 持有并发布偏好；i18n 实例唯一持有生效语言。设置订阅偏好，文案和格式订阅生效语言；两者不互相复制。 |
| 语言设置 | 下拉选项固定用「跟随系统 / Follow system」、语言自称「简体中文」「English」；选项已选值是偏好，系统模式另显示当前生效语言。复用现有设置弹窗与控件。 |
| 词典 | 首期静态包内资源；`workbench`、`settings`、`errors` 命名空间有唯一所有者。先查当前语言同名空间，再查简中同名空间，不做跨空间或隐式语言回退。 |
| Host 与桌面错误呈现 | `ErrorEnvelope` 不变。Host 负责分类，桌面把稳定码映射成面向用户的动作提示。详情保存/呈现已传输的错误码和消息，不用文案推断错误含义。 |

**语言协商**：默认 `system`。读取并校验单一存储键 `workloom:locale-preference`，缺失、损坏或不可读均从 `system` 开始。显式语言即时生效；系统模式按 `navigator.languages` 顺序逐个使用 `Intl.getCanonicalLocales` 规范化后读取 `Intl.Locale` 的显式脚本和地区，跳过非法标签，不调用 `maximize()` 补猜脚本。英语基础语言匹配 `en`；基础语言为 `zh` 且显式脚本为 `Hans`，或不含脚本的 `zh-CN`、`zh-SG`，匹配 `zh-Hans`。明确的其他脚本优先于地区，`zh-Hant`、`zh-TW`、`zh-HK` 与未标脚本/地区的 `zh` 不算已支持；找不到再用简中。只在系统模式处理 `languagechange`。存储写失败保留当前窗口的选择，不承诺刷新恢复。

**切换不变量**：在首次 React 挂载前初始化两套词典、应用生效语言并更新 `document.documentElement.lang`。运行中使用同一个 React 树、Router 和 QueryClient，通过语言订阅刷新展示，不重置焦点、对话、缓存、草稿或路由。Intl 格式化以生效语言为输入，不缓存跨语言实例；保留原时间戳、默认时区和工作台现有时间分档。缺键回退仅用于运行韧性，试点目录不能带未翻译项通过门禁。

## 2. 实施顺序

### 阶段一：完成 i18n 基础设施（P01–P03）

本阶段用现有设置弹窗的「工作台设置 / Workbench settings」作为第一个词条，并接上真实的语言选择控件。通过这条最短路径验证从偏好到译文的链路；设置页其余文案、工作台壳、侧栏与 Host 错误留到阶段二。

1. **装配词典和唯一实例。** 在 [桌面 manifest](../../../../apps/desktop/package.json) 声明 `i18next` 和 `react-i18next`，按[工作区依赖规则](../../../handbook/standards/engineering-and-writing.md) 选定与 React 19、TS 6、Vite 8 兼容的版本并同步锁文件。在 `apps/desktop/src/i18n/` 建立纯 locale 协商、静态词典、实例初始化和资源校验。在启动模块用 `createInstance()` 和 `initReactI18next` 装配唯一实例，显式指定支持的 `zh-Hans`、`en` 与简中回退；固定为包内资源，不加语言探测插件、远程后端或跨命名空间回退。[main.tsx](../../../../apps/desktop/src/main.tsx) 等初始化完成并设置实际 `html[lang]` 后才挂载 React；[index.html](../../../../apps/desktop/index.html) 的静态默认值设为 `zh-Hans`。
2. **接通偏好持久化与实际界面。** `resolveUiLocale(preference: LocalePreference, systemLanguages: readonly string[]): UiLocale` 只做第 1 节定义的协商。启动模块协调读写、实例语言和单一 `languagechange` 监听；[UI store](../../../../apps/desktop/src/stores/ui-store.ts) 保存偏好，[设置弹窗](../../../../apps/desktop/src/components/workbench/settings-dialog.tsx) 订阅偏好并通过 `useTranslation('settings')` 渲染标题。不要用语言变化事件代替偏好订阅，也不要给 React 根按语言换 `key`。
3. **在构建时校验两份词典。** 资源以 TypeScript `as const` 导出，基础资源声明 i18next 的类型键。普通叶子键用 camelCase；`count` 专用于复数。凡使用 `{{count}}` 的语义必须在两种词典显式写后缀，中文必须有 `_other`，英文必须有 `_one` 和 `_other`，每个变体都保留 `{{count}}`；禁止与同名无后缀键并存。校验器按 `Intl.PluralRules(locale).resolvedOptions().pluralCategories` 对照类别，先归并合法复数变体再比语义键，拒绝空值和占位符差异；文案按整句翻译。纯校验函数在 `apps/desktop/src/i18n/`，无 Node/DOM 依赖，由 [vite.config.ts](../../../../apps/desktop/vite.config.ts) 使用显式 `.ts` 导入，在构建插件 `buildStart` 中调用；不新增孤立 CLI 或 Knip 忽略项。验证：`pnpm --filter desktop run build` 必须通过；在获准的隔离校验中，用代表性输入证明缺键、占位符不一致和缺英文 `_one` 都会报出语种及键；不为演练向生产词典加占位文案。

**进入阶段二的门槛**：`pnpm run check:fast` 与桌面构建均通过，上述词典反例全部被拒绝；使用阶段一构建产物验证首屏即应用已存偏好，实际设置弹窗支持中英切换、刷新恢复、切回跟随系统和等值偏好变化；读取 `html[lang]` 并确认无语言包网络请求。记录构建和浏览器证据，无需等待 Host 故障注入。任一项失败或未验证时先停在阶段一，不批量迁移 P04–P15。阶段一产物只供内部验证；阶段二试点验收通过后再按发布授权开放语言切换。

### 阶段二：迁移试点并验收（P04–P15）

1. **迁移试点文案和时间，保留现有状态契约。**
   - 覆盖[外壳](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx)、[顶栏](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx)、[侧栏](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx)、[侧栏行](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx)，以及 [Threads 中挂到顶栏的收尾按钮](../../../../apps/desktop/src/features/thread/Threads.tsx)。收尾、取消收尾的可见名称、无障碍名称和禁用行为要一起检查。覆盖[右侧面板外框](../../../../apps/desktop/src/components/workbench/right-surface.tsx)、[调整宽度手柄](../../../../apps/desktop/src/components/workbench/resize-handle.tsx)和图标轨的 [Provider 信号](../../../../apps/desktop/src/features/providers/provider-format.ts)展示，不改变 Provider 列表与详情的业务内容。
   - 完成设置信息、主题、快捷键及对应的无障碍文案。[共享 Dialog](../../../../apps/desktop/src/components/ui/dialog.tsx) 增加可选 `closeLabel`，仅设置传入翻译，其他入口保留默认。保留 [resolveThreadContext / threadTitle](../../../../apps/desktop/src/features/thread/thread-index.ts) 与 [draftTitle](../../../../apps/desktop/src/features/thread/draft-store.ts) 的签名和返回语义。展示层根据 `projectId`、`projectsById` 区分真实项目和未绑定/失效占位，不比较中文文本；根据不存在的线程或 `draftHasUserContent` 区分展示占位与真实标题。存量 `thread.title` 和有原文的草稿标题仍按原值或现有规则生成。
   - `useThreadIndex` 的查询错误保留原因；收尾错误保留动作和原因，由已核对的工作台/侧栏消费者渲染时翻译，停用、清空和重试语义不变。相对时间和悬浮绝对时间都使用生效 locale，`<time dateTime>` 仍带原始时间戳，「刚刚」用语义键。验证：`pnpm run check:fast`，并运行既有 `pnpm exec vitest run --project desktop apps/desktop/src/features/thread/__tests__/thread-index.test.ts`，以原有断言通过为准。

2. **按现有码展示 Host 诊断，维持查询行为。** [HostOverview](../../../../apps/desktop/src/components/workbench/host-overview.tsx) 与 [HostStatus](../../../../apps/desktop/src/features/host/host-status.tsx) 的试点文案和计数走词典。对 `Server:InternalError` 使用对应的检查/查询失败提示；未知或缺码用本地通用提示。详情可展开、可复制，以文本呈现 [ApiClientError.errorInfo](../../../../apps/desktop/src/api/orpc-client.ts) 的错误码和消息，不伪造缺失字段。翻译只在渲染时发生。维持 Health 的自动轮询、Provider 的既有查询策略，本 Issue 不增加重试入口。试点外 [getApiErrorMessage](../../../../apps/desktop/src/api/error-message.ts)、[共享契约](../../../../packages/contracts/src/shared/error.ts) 和 [Host 错误映射](../../../../apps/server/src/transport/http/error-mapper.ts) 不变。验证：`pnpm run check:fast`，再按第 3 节在错误持续可见时切换语言。

3. **完整验收试点。** 复跑 `pnpm run check:fast`、桌面构建与阶段一的设置验证，再按第 3 节验收工作台、侧栏和 Host 错误。合入前按仓库要求跑 `pnpm run check && pnpm test`。若初始化破坏首屏，整片回退试点与依赖、设置入口，不改 Host 或会话数据；若单一展示路径失败，修其消费端并重验同项。

## 3. 验收与 Test Selection

**共用浏览器环境**：获得运行授权后，以非 `3775` 的空闲回环 `PORT` 运行 `pnpm --filter server exec node src/main.ts`；`WORKLOOM_HOME`、`WORKLOOM_STATE_DIR`、`WORKLOOM_SETTINGS_PATH` 均指向仓外独立临时目录下的对应位置，不读取本机默认 Workloom 状态或使用用户会话取证。用同一个 Host `PORT` 运行 `pnpm --filter desktop exec vite preview --host 127.0.0.1 --port <UI_PORT> --strictPort`，由现有 Vite 代理转发 API。

| 意图 | 最低有效边界与可观察结果 |
| --- | --- |
| 首屏、持久化、语言协商 | 真实构建的浏览器。无偏好、`["zh-TW","en-US"]`、全不支持、坏存储值分别验证；显式简中不随系统事件变；当系统已是简中，`system → zh-Hans → system` 仍刷新设置选中项和模式说明。切回系统跟当前候选。跳转、刷新、无语言资源网络请求；读取实际 `html[lang]`，不只看选项。 |
| 切换不中断使用 | 真实工作台有活跃对话、已打开的界面与未发送草稿。键盘切换后核对当前路由、草稿、焦点和状态；同时核对空草稿占位变更、同名已存标题不变、顶栏和侧栏收尾操作同语。侧栏分钟/小时/日及悬浮时间来自同一 locale，底层时间戳未改。 |
| Host 错误与安全降级 | 隔离 Host 用真实 `GET /api/providers`、HTTP 处理器及错误编码器观察 5xx 和 `Server:InternalError`，保留脱敏响应和 UI 证据。普通探测失败返回 Provider 状态，不能当作 HTTP 5xx。无现成可用的触发入口；经故障注入授权后，可用仓外临时验收入口挂载真实 [HttpTransportLive](../../../../apps/server/src/transport/http/http-server.ts)，仅将 `ProviderRegistry.listSnapshots` 设为失败，不改产品路由或伪造 HTTP 报文。未获批则真实 5xx 验收保持待验证。未知/缺码可单独在浏览器回放；切换时既有错误应重译，不得由切换触发重请求。 |
| 完整词典与可访问性 | 阶段一启用静态门禁检查语义键、插值和复数；阶段二复跑门禁并人工复核措辞。在 Orca Dark 与 T3 Light 下核对完整可见文案、折叠诊断、复制反馈、键盘操作及长文本，对照 [DESIGN.md](../../../../ui-design/DESIGN.md) 的已采用规范，不把其他页面算入双语覆盖。 |

**实施证据**：阶段一和阶段二已完成构建、词典校验与浏览器验收。对齐 M1.3 后，`pnpm run check` 与 `pnpm test` 通过（20 个文件、150 个用例）。隔离浏览器复验草稿和标题保留、侧栏时间、双主题、焦点恢复、收尾与取消收尾。真实 Host 返回 `500 Server:InternalError`，中英文错误提示即时更新且不重发查询，诊断粘贴读回与原文一致；撤除故障后恢复 200。截图与运行日志位于本地 `artifacts/issue-149/m1.3-recheck/`。`pending-e2e` 表示 Issue 的实机人工验收仍待完成。

**Storybook 合入复验**：对齐 #143 后，生产入口与 Storybook 预览共用同一套词典和初始化；预览场景启动时仍默认简中。共享 Dialog 保留 `size` 尺寸预设与可翻译关闭标签。重跑全量检查和 150 个用例，构建离线 Storybook；双主题核对设置换语、窄屏、分组侧栏和大对话框。真实 Host 页面用键盘换语，关闭设置后焦点回到入口。补充证据在本地 `artifacts/issue-149/storybook-recheck/`。
