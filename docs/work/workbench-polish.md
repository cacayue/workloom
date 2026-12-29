---
milestone: M1.10
feature: foundation
status: done
arch:
  - ui-design/DESIGN.md#1-设计原则
ref: https://github.com/cacayue/workloom/issues/488
---

# 工作台视觉精修：找对会话、读清正文、完成待办

## 验收标准
- [x] 检查器在窄窗为有名对话框、宽窗为辅助区。文件选择与关闭均可用键盘；400×560 双主题复查 aria-allowed-role 和 aria-required-children。
- [x] 按[四专题计划](../plans/2026-12-23-workbench-polish/PLAN.md)同数据同窗口复放，分别交付布局、线条、排版、减法证据。
- [x] 保留原对话、草稿、审批对象及范围、模型归属、键盘往返。四专题可分别接受或退回。
- [x] 标明直接修复与待签候选；签字后另核接线权，实页和安装版另验。

## 执行步骤（Tasks）

- [x] 核对原始反例和已签 B4、设置 v1，保存改前读回。
- [x] 依次完成四专题，同构页面回放，检查相邻状态和双主题。
- [x] 回填候选版本、复验、剩余反例及下一决策。

## 验收证据

起点：36caff82，中文离屏评审。当前授权覆盖计划和四专题 build，不包含代签。

### 候选 v1 · 36caff82 上的本地差量

Storybook 工具栏「工作台」从 original 依次切换 layout、lines、type、reduction（逐项累加）。生产默认原版。每项可单独退回。

- Workspace / InspectorOpen：输入草稿，1440 → 767 → 400×680，一次 Esc 回到文件链接，草稿保留；放宽恢复侧栏。StreamingTimeline 1024×660 开工作面，段落 304 → 532px，仍可手动展开左栏。
- ProjectLifecycle / Ready：待办标题从截断改为换行，快捷操作在次行，Tab 到线程详情。选中底色扣除边框后差 4 → 0px，单行首行统一 24px。代价是长标题占用更多高度。
- RequiredInput 展开父待办：1280×720 内容 323px，容器 251 → 323px；400×560 仍需滚动。PendingDecisions 回答一项后剩原审批。
- Settings Page / ProvidersLong：400px 默认两行，Enter 展开六行；末项换行可见。Empty 区分绑定动作；ActiveMember 显示追问对象。StreamingTimeline 同一窗口 GPT-5.4 从四处减至三处，保留切换、回答和发送目标。

tokens:check、check:fast、Storybook build 通过。离屏双主题原图与读回见本次交接评审页。待人工逐项签字；真实 Host、安装版系统缩放和接线另验。

### 候选 v2 · 短窗待办返修

v1 在 400×560 展开父待办后，290px 高的待办区挤掉目录、裁切权限栏；局部滚到底仍未恢复。保留 v1 首屏与滚动反例，短窗结论以 v2 为准。

父对话与成员待办共享高度预算。浅深主题 400×560 实测：待办外高 214px，父对话首屏完整显示两个选项，局部滚动 110px 后提交位于 y=328–358，填写后可用、可聚焦；输入框完整，项目和权限 y=506–524，目录 y=532–548。成员待办滚动 94px 后审批范围与按钮完整，项目和权限 y=526–544。1280×720 两处内容分别为 323、288px，均无需滚动。

v2 check:fast、Storybook 构建通过。其余专题沿用 v1 证据，待人工签字。

### 正式接线

用户批准 v2 全部四专题并授权接入正式工作台。上述工具栏切换与生产默认原版均为签字前历史。采用共用组件，撤除候选开关；安装版和发布另验。

#### 正式组件读回 · 36caff82 + 本树接线差量

UI 偏离声明：无。Web 与 Electron 共用同一组件，未安装替换。pnpm tokens:check、pnpm run check:fast、pnpm run build、pnpm storybook:build 通过。pnpm ui:inspect --story workbench-workspace--inspector-open --snap --tree --viewport 1440x900,400x900 无页面错误；400×560 双主题 axe-core 在 InspectorOpen 报 aria-allowed-role 与 aria-required-children，修复见下文。

隔离 Host 9898f5da-0fb7-4264-8fb2-f03749438999 与正式 Web 在双主题回放项目绑定、草稿重开、工作面 1440 → 1024 → 767 → 400、一次 Esc 还焦工作面按钮并保留草稿、窄窗设置。草稿无已受理线程，不能读取工作区文件。文件链接还焦、真实会话标题与操作、父待办和成员审批、追问对象、长服务商名与多模型历史仅在正式组件 Story 复验，真实业务需隔离线程和对应请求。此阶段暂记 verifying。

### #488 · 检查器无障碍复验

原先 aside 被赋予 dialog 角色，tablist 内还混有独立关闭按钮。现按窗口宽度切换 dialog 与 complementary，用有名称的 fieldset 分组文件选择和关闭按钮，以 aria-pressed 表达当前文件。同步 InspectorOpen 的场景定位。另复现关闭最后一份文件后焦点落到页面、Esc 失效，现将焦点移到当前文件或收起按钮。

- Workbench/Workspace · InspectorOpen：400×560 中文浅深主题、减少动态，axe-core 4.14.1 全页均无违规。对话框名称为“右侧工作面”；1440×900 为非模态辅助区。直接 Esc 或关闭最后一个文件后再 Esc，均一次返回“退款规则文件”。
- Right Inspector Panel · MultiTabWithBrowserPreview：Enter 选中首项，Tab 到对应关闭按钮，Enter 后四项变三项，焦点位于新选中的文件。
- pnpm run check 六项和 pnpm test（39 个文件、333 项）通过。设置容器换行与检查器临时收起侧栏按已签 v2 更新设计和架构说明。

独立验真通过：对照签字版与正式差量、原始失败画面、隔离 Host 草稿与工作面记录、四专题组件读回和本次键盘复验，确认满足本切片验收标准。真实线程的文件、审批和多模型业务及安装版系统缩放另验。
