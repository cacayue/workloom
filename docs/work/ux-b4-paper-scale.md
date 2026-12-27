---
milestone: A2
feature: foundation
status: verifying
arch:
  - ui-design/DESIGN.md#1-设计原则
ref: https://github.com/cacayue/workloom/issues/479
---

# B4 纸面与刻度同构评审

## 验收标准

- [ ] [A2 真人体验](../milestones/A2.md#后续构建期的人工验收)：小图盲认、持续阅读与动效。按 [M1.10 复盘](../plans/2026-12-17-conversation-observability/09-closeout.md)移交，待用户记录体验版本与结论。

- [x] 真实工作台同数据对照，检查侧栏、正文、品牌、双主题和恢复；人工签字后才接线。

## 执行步骤（Tasks）

- [x] 同构 Story、原入口复放、门禁与离线签字稿。

## 验收证据

### B4 · 纸面与刻度 · verifying
#289 视觉延续，未接默认。待签纸面与交织 W 分开决定。版本 paper-scale.stories-BRNhzzr2.js，design-only-paperscale--delivery、before、discussion、discussion-before、recovery、recovery-before、flat、marks。源码 apps/desktop/src/components/workbench/paper-scale.tsx、paper-scale.css、同目录 Story；原工作台同数据，PaperContext 仅评审注入。用量 workbench-usage--unpriced，35 次执行有 token 无费用，按模型/天均未知；非单笔账单证据。
.local/b4/answer.html 离线对照。首轮 fast/fast2/fast3 翻译类型和上下文写入错误、first/ 页面 409、400 收起按钮越界 44px、esc.log/esc5 焦点 BODY；修复后 fast6/build6、tokens4、ui（16 组）、final、click6、esc6、extra.log、ratio、day.log、zoom.log。400/840 收起与 Esc 还焦，1440 停留原版 1 卡、候选 0，Tab 详情 Esc 归位。const 3.87→6.29 浅、6.64 深。Uzi0_BsN 与最终版差异为候选检查器初始焦点；已更新窄窗实拍。默认交互不变。
除合同演练外仍缺系统缩放和跨窗归属、真人小图盲认、持续阅读与动效计时、安装资源及真实账单；axefinal 共享草稿行标签、跳转链接地标留验。未签字，不撤旧，不接 Host。

### B4 首版复核 · 退回修订

同版 delivery 在 1440 浅色中文、840 浅色英文、400 深色中文实操，Tab 打开详情、Esc 还焦均成立，400 保留底层侧栏。悬停时选中标题宽度从 134 缩至 62 px。两行 const 的源色相同，首个被覆盖成蓝色，第二个变成正文色；上述比值仅适用于首个词，不能证明整块代码高亮达标。浅色弹窗将亮色边线用作阴影，遮罩上出现光晕。阅读交互与小尺寸标志分别修订后再送签。原版及操作现场：.local/ux-serial/b4-r1/ 下的 original.html、result 和同名画面。

### B4-r2 · verifying
签字候选 paper-scale.stories-D2M-6Axg.js。阅读与品牌分别决定。原件 .local/b4/r1.html，现版 .local/b4/answer.html，取证 .local/b4/r2/。design-only-paperscale--commits / commits-before 使用同一合同样例（3 次本地提交涉及 73、本轮 2、未推送），delivery / flat 同窗比较，marks 保留旧标、r1 与 r2。仅候选启用高对比 Shiki、操作位和投影。阅读首选 15/24 与双层薄影；标志去掉悬空三角，建议另做盲认。
colors、min.py：工业样例每主题 20 个非空 token，最低浅 4.868、深 8.522；两处 const 同色，timing 记录复制与缩进。标题 104→104、分支 119→119，较原静止标题少 30 px，完整名可在详情读。keys：400/840/1440 还焦，400 侧栏保留。浮层 150 ms、行 80 ms，减少动态均 0；首帧单次非分位数。access 三组 axe 空，ui:inspect 见 run-Rlqonq。首次角色类型失败 fast、过早截图 initial/early.png；修正后 fast2、build2、tokens 通过。系统跨窗、安装资源、真人辨认与全语法覆盖仍未验。未接默认。

### B4-r3 · verifying
原件 .local/b4/r2.html，反例 .local/ux-serial/b4-r2/result（20×20、console.log 遮挡、634→256 路径右端丢失）。候选 paper-scale.stories-euh3USFv.js，design-only-paperscale--commits / paths / delivery / marks，.local/b4/answer.html。仅候选，品牌沿用 r2 单独签字。
.local/b4/r3/：hit.log 400/1440 三键各 24×24，左右内侧及相邻点击目标正确，标题固定 94（少 10）、分支 119，运行标记不被操作代替。阅读区固定预留 36px，首次 result 范围探针仍命中裁切区外文本，窄窗右对齐后原路 result2 两宽 covered []。short.log 400×560 选区出现/消失锚点 534，返回底部距离 0，续写成功。paths2 两长一短两宽复制、打开路径 200、还焦。未单独触发实时未读。access 两组 axe 无命中。tokens2、build2、fast2 通过；预览命令首次端口冲突，复用已有 6007 同目录静态服务。报告热区图及 13 张图片宽窄读回正常。待复核及签字。

### B4-r3 复核 · 两项设计已获批准

同版 euh3USFv，复核页 .local/ux-serial/b4-r3/answer.html。400×560 中文深色、英文浅色中，鼠标滚动并选取 console.log(changed);，执行引用后保留“核对：”草稿，焦点回到输入框，返回后距底部 0。现场见 result、selected 和 quoted 截图。ui:inspect 记录 workbench/run-QOCS42 与 marks/run-ddhB4q。三项 r2 反例在样板上已解决。

用户明确“批准 B4-r3 以上两项，授权接入原工作台”，对应 paper-scale.stories-euh3USFv.js：① design-only-paperscale--commits、paths、delivery 的阅读、排版、阴影、侧栏和文件交互（固定 36 px 操作区），② design-only-paperscale--marks 中的新版交织 W 及应用内字标。实页接入后对照批准稿，记录 UI 偏离。实时未读、系统缩放与跨窗、真实用量、真人盲认及安装资源按原计划另验。

### B4-live · verifying
签字 euh3USFv 的阅读和品牌接入 Web/Electron 共用 WorkbenchShell，移除候选上下文、原悬浮卡和旧样式分支。原版对照保存在 .local/b4/r3/answer.html 与 .local/ux-serial/b4-r3/answer.html。UI 偏离：布局与交互沿用签字稿，跳转地标改原生 nav，复制反馈不竖排；系统安装资源另验。Story 构建 paper-scale.stories-pdUAc7dA.js，历史 Before/Flat 对照以归档为准。
.local/b4-live/answer.html：独立 HOME、实验库及项目副本，开发 Host 50be7d4a-642a-4c7e-9054-29a9568cc96e。real2.log 双主题 400/1440 详情与文件还焦，short.log 400×560 引用前后 1597、返回距底 0 及续写；journey.log 三页标签 205、成员返回及设置保稿，probe2 四次计量未知，two2.log 两页不同线程草稿与 CSS 200%。未读为受控 design-only-paperscale--incoming，unread.log 60→60→488；非真实模型。首次 lint 地标、首屏过早读数、浏览器上下文失败见 fast/probe.log/two.log，修正后 fast3、tokens3、build3 通过，ui3 12 组无横溢或脚本错误。独立验证、真实模型/账单、系统缩放与原生多窗、真人盲认及安装资源留待验收。

### B4 接入复核 → B5 独立验真

已核对 WorkbenchShell、侧栏详情与阅读操作区的默认调用和上述实页证据。保留 .local/b4-live/400quote.png 与 1440home.png 中 Runtime:ThreadBindingChanged 队列暂停现场，B5 需区分样本换绑和新安装正常路径。以本树 6d76e677 加本地累计差量构建独立候选，记录实际构建标识与隔离实例；开发页及模拟未读不替代安装版验证。人工项保持 verifying。

### B5-r1 · 队列预检错误显示返修（verifying）

独立验真 FAIL：旧包 1.6.2「发布记录 → 核对两份交付」队首为只读结果通知，code 与 message 同为 Runtime:ThreadBindingChanged，原托盘直出技术码。原件 .local/b5/{answer.html,queue,history.png}、.local/b4-live/400quote.png 留存。queue-store 在预期绑定与当前不符时拦截，execution-store 手动继续会重核责任并按当前绑定处理队首，之后可能执行；查看不应替用户恢复。

QueueTray 对显式错误和队首回退共用 thread-failure 的 ErrorInfo 映射，保留插话未知专门提示和未映射的可读说明。UI 偏离：无新结构或行为，仅原位中英文原因与核对提示；绑定变化不指示编辑通知。未改 Host 或派发。

6d76e677 + 当前树差量，独立历史库副本、开发 Host 与原工作台 P/Q，400 和 1440 中英文实页，深色聚焦继续 → Tab 查看发送详情 → 回原稿。正常 Q 无误报；P 队首相同且仍 queued，运行/输入/命令回执/事件 4/5/0/11 不变。仅副本分支同步及切主题设置，未点继续、发送或审批。显式优先、两种 OutcomeUnknown、其他预检及缺明细另以原组件演练。tokens:check、check:fast、Storybook 构建及两 Story 双主题双宽 ui:inspect 通过。证据 .local/b5-fix/answer.html、before/end、log、dark.log、variants.log、inspect/run-kC0SvE。

### B5-r1 独立复验 · 原队列提示缺陷通过

Linux x64 1.6.2 新 deb 解包运行 Electron，构建 f70a18bd-0441-4a53-b460-b3d281e2c273，代理与 Host 身份一致，18 项迁移匹配。400/1440 px 中英文可见项目或工作树变更、核对事项及继续执行后果。P 的原通知 13f69992-b34a-4bb9-be9e-66d65ec6e320 仍 queued，前后运行/输入/回执/事件均为 4/5/0/11。查看详情后焦点返回、草稿保留，Q 无误报。证据 .local/b5-r1/answer.html、identity、before、end、focus、zh-read.png、en-read.png。

仅关闭原提示缺陷；未触发继续派发或非队列绑定错误。解包运行不替代系统安装。B5 仍需同包附件、草稿与底稿证据；真实模型及审批、账单、长期体验和 A2 人工终审另验。

### 2026-12-23 · 集中实机验收 · PARTIAL

[安装版证据与恢复条件](../../artifacts/issue-455/m110-4c79e2ec/verification.md) · 4c79e2ec，Linux a2.5，Host c7bc51fe。流式上滚、回底、引用保稿、成员往返、用量缺测与系统安装图标已核。待补相似长路径复制打开和还焦、真实未读、系统缩放、跨窗及账单；小图盲认和长期阅读留真人。

### 2026-12-23 · [安装版增量复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

正式 a2.7 的 192 DPI 独立 X11 桌面实测 DPR 2，同一 1440×900 视口核对成员与两线程返回、历史恢复、草稿及侧栏。系统缩放已验，不代替多窗口和真人判断。

### 2026-12-23 · [正式 a2.7 增量复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

PARTIAL · 已补独立双窗、真实未读、同名长路径打开复制、Markdown 粘贴和 05431239 文件树折叠、差异返回还焦。缺实价账单；小图盲认及持续阅读待真人。

### 2026-12-23 · [安装版会话与协作复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

HUMAN · Pi 两次真实执行上报合计 US$0.0367416，模型与按天均 US$0.04，Codex 未知未补零。用户确认小图盲认、持续阅读与动效尚未完成。
