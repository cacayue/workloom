# ADR 0016：桌面工作台静态双语 i18n 架构与构建期词典校验

日期：2026-12-01。所属任务：[Issue #149](https://github.com/cacayue/workloom/issues/149)（[PR #158](https://github.com/cacayue/workloom/pull/158)）· [Issue #156](https://github.com/cacayue/workloom/issues/156)（[PR #162](https://github.com/cacayue/workloom/pull/162)）。
状态：已接受并已合入（已完成工作台全量简中与英语双语迁移并合入 `milestone/m1.3`，详见[实施计划](../plans/archive/2026-11-30-issue-149-workbench-i18n/PLAN.md)）。

本决定确立 `apps/desktop` 界面多语言（`zh-Hans` / `en`）的状态归属、语言协商、错误码呈现与构建期词典校验边界，不改变 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) 的跨进程 `ErrorEnvelope` 协议与服务端无状态错误分类原则。

## 现行修订：语言偏好的持久化与启动顺序

2026-12-09 · [Issue #265](https://github.com/cacayue/workloom/issues/265) · amends 本记录第 1 条的持久化归属。以下为现行实现，原决定保留在下节。

1. **启动时**，[桌面初始化](../../apps/desktop/src/i18n/start.ts)从 `localStorage` 的 `workloom:locale-preference` 读取有效偏好，供首屏使用；缺失、无效或不可读时用 `system`。
2. **收到 Host 设置后**，以 [Host 设置服务](../../apps/server/src/settings/settings-service.ts)持久化的 `workbench.localePreference` 为准。[工作台](../../apps/desktop/src/components/workbench/workbench-shell.tsx)将快照写入 `useUiStore`，覆盖启动偏好；偏好变化时桌面更新本地缓存。
3. **渲染时**，i18next 持有生效语言。显式偏好直接生效；只有 `system` 才按 [语言协商规则](../../apps/desktop/src/i18n/locale.ts)从 `navigator.languages` 解析。生效值不反写为 Host 偏好。

## 决定与范围

1. **偏好与生效语言分离、单实例无刷新热切**
   - 定义 `UiLocale = "zh-Hans" | "en"` 与 `LocalePreference = UiLocale | "system"`，持久化于单一 `localStorage` 键 `workloom:locale-preference`（默认 `system`）。
   - `useUiStore` 唯一持有并发布用户偏好；`apps/desktop/src/i18n/` 中经 `createInstance()` 创建的独立 `i18next` 实例唯一持有生效语言；二者不互相复制。
   - 在首次 React 挂载前完成双词典初始化并同步 `document.documentElement.lang`；运行期切换语言复用同一个 React 树、Router 与 QueryClient，**禁止**以语言作为根组件 `key` 重载，确保活跃会话、草稿、焦点与缓存不丢失。

2. **精确语言协商与包内静态词典**
   - `resolveUiLocale` 仅依据 `navigator.languages` 经 `Intl.getCanonicalLocales` 与 `Intl.Locale` 读取显式脚本和地区，**不调用 `maximize()` 补猜脚本**：`en` 匹配英语，`zh-Hans` / `zh-CN` / `zh-SG` 匹配简中，其余标签（含 `zh-Hant` / `zh-TW` / `zh-HK` 或未标脚本/地区的 `zh`）不误判并兜底简中。
   - 词典以 TypeScript `as const` 静态内嵌包内（无远程语言包请求、无运行时语言探测插件），按命名空间划分唯一所有者；缺失键仅回退同命名空间简中，不做跨命名空间回退。
   - Host 继续只返回稳定错误码与原始消息（`ErrorEnvelope`），桌面端在**渲染层**按稳定错误码映射面向用户的双语动作提示，不通过解析英文/中文错误文案推断错误含义；用户正文、历史标题与 Provider 原文不参与 UI 翻译。

3. **构建期静态词典校验门禁**
   - 纯校验模块 [validate.ts](../../apps/desktop/src/i18n/validate.ts)（无 Node/DOM 依赖）直接由 `apps/desktop/vite.config.ts` 在 `buildStart` 阶段调用，校验两套词典的语义键对齐、非空值、插值占位符一致性，以及基于 `Intl.PluralRules` 的显式复数变体（含 `{{count}}` 时中文须有 `_other`，英文须有 `_one` 与 `_other`，禁止同名无后缀键并存）。

## 真实备选对比

| 维度 | 备选 A：按语言重载页面或从远端/public 懒加载 JSON 语言包 | 备选 B：服务端按 `Accept-Language` 直接返回翻译后错误文案 | 选定方案（ADR 0016） |
| --- | --- | --- | --- |
| 切换体验与状态保活 | 重载会打断活跃 SSE 流与未保存焦点；懒加载存在首屏闪烁或离线失败 | 切换语言后已拉取的错误提示无法即时重译 | 包内静态词典 + 渲染层映射，离线可用、热切零丢失 |
| 协议与前后端耦合 | 前端需管理网络失败回退 | 服务端被迫承载多语言词典并破坏 `ErrorEnvelope` 稳定契约 | 服务端只做错误分类与稳定码，展示文案归桌面端 |
| 漏翻与占位符回归 | 依赖人工巡检 | 同样缺少编译期校验 | `vite buildStart` 强校验键集合、占位符与复数变体 |

## 原因、代价与重议条件

- **原因**：Workloom 桌面端面向本地优先与离线评审（Storybook / `ui:inspect`）场景，静态包内词典与渲染层错误码映射既保证了零网络依赖和热切无闪烁，又将词典完整性前置到构建期拦截。
- **代价**：
  - 所有支持语种的词典打入前端主包（目前仅 2 语种，体积极小）；
  - 新增页面文案须同步维护两套词典并通过复数/占位符构建校验。
- **重议条件**：
  - 当支持语种扩展至 5 种以上或词典体积显著影响首屏加载时，可重议按语种异步分块加载（仍须保留构建期全语种校验与切语不重置 React 树不变量）；
  - 当未来接入 Electron 原生菜单或系统通知时，须补充主进程与渲染进程共享偏好/词典的桥接契约。
