---
milestone: A2
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/478
---

# B3 项目与输入体验同构评审

## 验收标准

- [ ] [A2 真人体验](../milestones/A2.md#后续构建期的人工验收)：输入、选区、草稿恢复与项目切换。按 [M1.10 复盘](../plans/2026-12-17-conversation-observability/09-closeout.md)移交，待用户记录体验版本与结论。

- [x] 自由草稿、绑定会话与隔离目标可辨；未就绪仍可起草，设置往返不丢内容；权限、队列、未知送达与实际记录不混淆。

## 执行步骤（Tasks）

- [x] 按 docs/architecture/01-technology-stack.md、线程 DOCUMENTATION、场景三与 S3、S4、S6，复用桌面工作台制作同构 Story，完成评审并取得 B3-r3 人工签字。
- [x] 将已签版本接入原工作台，核对真实项目目标、配置往返、发送与恢复，分开记录实际读回和受控演练。

## 验收证据

### B3-r1 · 已由 r2 替代

基线 6d76e677，Story 模块 project-input.stories-Cmv60mDW.js。入口 apps/desktop/src/features/thread/project-input.stories.tsx，design-only-projectinput--{before,write-first,missing-program,project,first-commit,approval-only,team,save-failure,bound,pending,queued,preflight,unknown}。仅 Story 打开 ProjectInputReview；复用真实工作台、编辑器、原设置、B1 详情与 B2 待办。待确认输入层级、工作目录与隔离时机、权限改选、依赖往返和未知送达核对，再接原入口。

- .local/b3/r1.html：同数据对照及操作图。ui 双主题 400/1440 共 52 画面，最终 ui2 定向 16 画面；另有 640/840/1320 操作。imeLog 编辑器偏移 3、引用与两附件顺序不变；teamLog、journeyLog、retryLog、fixLog、finalLog、enLog 记录取消、失效、预设保存 500 后重试、未知送达不重发及英文界面。
- 首轮工作项状态、角色 lint、Story 反向依赖及草稿标题作用域失败见 fast、fast2、fast4、fast7。修正后 fast8、tokens2、build4 通过。修正斜杠标题、项目读屏名、空差异摘要；axeFinal 两个浅色入口无命中，axeDetail 既有消息高亮对比度 3.87:1 仍待处理。
- UI 边界：新信息层级仅供签字，设置仅到现有服务商分区，不自动选实例或安装。传输样例与 Chrome 合成输入不替代真实目录、上传、系统输入法、读屏、实际策略、模型执行或队列回执验收。未签字，未接生产默认。

### B3-r2 · 已由 r3 替代

签字候选 project-input.stories-DWEH6Rkg.js，.local/b3/r2.html 同版 24 图；.local/b3/r1.html 保留首版，原反例见 .local/ux-serial/b3-r1/。同前缀新增 recorded、launch、rejected。仅 Story 启用新语义，继续使用原 pendingCommand、首发预约、A 详情和服务商设置。

- sendR2：640×771 原文空格再退格、Enter 未重送。unknown 无记录、recorded 命中队列、launch 首发均在明确恢复时按同一 commandId 与冻结正文重试（409 → 200）。两次续发保留「核对发票新稿」，已入队样例仍仅一项。rejected 400 显示明确拒绝。独立迟到流事件按原命令匹配并保留编辑过的新稿，未模拟跨进程乱序。
- pathR2、targetR2、addR2、modelR2、scanR2、enR2：隔离分支仅一处，空仓库不提示创建，切 Notes 和已占用目录核对，旧绑定、权限改选与长路径取消。首次误将菜单单选当按钮见 otherLog。首次重新检测缺 refresh-instance 样例 409 见 repairLog；按单实例合同补齐后 200，原按钮卸载，编辑器光标偏移 5 继续输入。/model 未就绪到设置、就绪到选择器，均返回编辑器。仅合同样例，无实际安装。
- buildR2、fastR2、r2tokens 通过；uiR2 8 场景双主题 400/1440 共 32 画面无横向溢出、控制台及页面错误。共用代码高亮低对比度留 B4。原真实验证缺口继续保留；待复核签字后再接入。

### B3-r3 · 同构复核通过，已获人工签字与接入授权

候选 project-input.stories-CkP0WciT.js，.local/b3/answer.html 同版 10 图，旧版 r2.html。原反例 .local/ux-serial/b3-r2/run-hDxiQK/。仅候选在关闭 A 详情时核对 command_id、input_id 与受权线程快照、状态和投递模式，以原草稿清理规则结束已证实的待确认，不合成回执。

- check3Log：recorded 640×771 空格删回后补写新稿，详情已排队，Esc 返回一次 send、队列 1 项、message-input 续写。unknown / launch 空记录仍可显式恢复，无自动重试。plain3Log 普通 B1 仅查询。
- attach3Log：隔离内存附件甲、乙，移除甲、加丙、/clear，仅丙 DELETE 204。恢复展开可见原实例、模型、权限及附件，显式重试完整载荷一致，新稿仍在。未验证真实文件认领。插话未知、异线程、局部事实及旧命令仅源码核对。
- r3fastFinal、r3tokens、r3build 通过；ui3 双主题 400/1440 共 16 画面无横向溢出或页面错误。共用高亮对比度留 B4，真实验证边界同 r2。

2026-12-22 复核：`project-input.stories-CkP0WciT.js`，见[同构入口](../../apps/desktop/src/features/thread/project-input.stories.tsx)和[输入组件](../../apps/desktop/src/features/thread/project-input.tsx)。用户明确「批准 B3-r3，授权接入原工作台」。签字范围：项目和隔离目录、草稿与服务商配置往返、权限改选、预设与 Crew 修复、排队和原请求恢复。真实工作台验收另记。

- 评审页 `.local/ux-serial/answer.html`；同版复放在 `.local/ux-serial/b3-r3/`。recorded（run-tQb9oT）空格删回、Enter、增写新稿后，查询同一命令显示已排队；返回后一次发送、一个队列项，无待确认提示，焦点在 message-input，续写为「核对发票新稿x」。unknown（run-aTjte8）空记录仍保留原文、原目标和恢复选项，核对没有重发。
- project（run-ivnsK0）隔离起点 review/ledger，未提前创建工作树；write-first（run-2tii3R）往返服务商设置保留草稿和编辑器焦点。真实环境和异步边界按上列缺口补验。

### B3-r3 原工作台接入 · verifying

基线 6d76e677。已移除 ProjectInputReview 与旧版 Before Story；签字 TSX 在原工作台直接生效，Story 使用同一消费者，传输样例留在预览侧。接入后模块 project-input.stories-xH9Vhgfq.js。UI 偏离：无新增布局或交互；沿用已签目录、请求权限、现有服务商设置和原请求恢复。线程 DOCUMENTATION 同步编辑新稿、冻结和核对规则。

- .local/b3-live/answer.html（1280 / 400，18 张内嵌图）与同目录日志。隔离开发 Host + 桌面 Web 真实入口：wide、narrow 双附件各两次 201，1440 浅色项目稿及 400 深色自由稿在设置往返后焦点 message-input、偏移均为 11，顺序甲、乙，续写成功。modelLog、modelDark：/model 到原分区并还焦。
- createLog 首次用 Enter 未提交；create2Log 当前工作树内 409 Runtime:WorktreeUnavailable。create3Log、gitLog 换独立临时 HOME 后分别创建普通目录与空 Git 仓库；isoLog、selected 从本地目录添加 B1c 隔离样本副本并选隔离 main。counts 读回项目 3、槽位/线程/输入/回执/运行均 0，Git 仅主树。
- 接入后 design-only-projectinput--{recorded,unknown,launch,bound,pending,team,save-failure,approval-only,write-first} 受控复放：receipts 原命令已排队返回保留新稿、一个队列项，仅一次 send；空记录首发/续发无自动重试。attachments 仅丙 DELETE，甲乙随原载荷重试，完整载荷一致。plain、pendingLog 保留 B1 与 B2。actions 预设 500 后手动重试 200，旧权限定位失败，boundLog 改用本次请求后排队；crewLog、dependencyLog 缺模型保存禁用且字段保留，未派发。
- fast 首次漏掉目录按钮 currentBranch，恢复后 fast2、tokens、build2 通过。真实模型不可用，未验证实际发送、附件认领、运行后建树、真实排队与插话、跨进程迟到、系统输入法、读屏或安装版。既有高亮低对比度交 B4。待阶段复核。

### 接入初审 · 续发目标变化（r2 已拦截）

隔离 Host 的项目、附件与焦点记录及受控队列复放与签字范围一致。源码追踪发现另一条路径：已有无项目对话续发未确认、无运行时，仍可绑定项目；失效工作树也可换绑。控制器的 bind 保留 pendingCommand，但 FollowUpCommand 不包含工作区。若原请求未抵达，Host 查不到回执，重试按当时的 readBinding 准备执行，可能落入不同目录。此为代码路径反例，不是已发生的真实错投。

接入复验须区分原目标未变、已变化与无法确认，核对同一对话的原项目和工作树，避免旧内容在新目标执行；保留核对回执、编辑与恢复新稿的能力。见[控制器](../../apps/desktop/src/features/thread/use-conversation-controller.ts)、[续发合同](../../apps/desktop/src/features/thread/api.ts)、[Host 准备执行](../../apps/server/src/runtime/runtime-host.ts)和[绑定规则](../../apps/server/src/runtime/workspace.ts)。

### B3-live-r2 · 续发目标修复，verifying

接入模块 project-input.stories-Ddyjjo-K.js；原报告 .local/b3-live/r1.html，更新报告 .local/b3-live/answer.html，首次反例保存在 r2/before.md。原恢复区补原目标与明确退出重试操作，退出前提示可能重复，不清当前草稿。未改变首发预约和 Host 合同。

- 续发本地持久化 pendingBinding。无项目显式保存两个 null，缺失不能用当前绑定代填；UI 和 bind 同时拦截待确认换绑。重放先只读获取线程快照，核对线程、项目、工作树、当前视图及仍待确认的命令。目标变化、失效或核对失败不重放。跨进程在读取后到受理前换绑仍需 Host 原子前提，另核权。
- r2/final：同构 binding-changed、worktree-changed 从无项目到 66Cafe、从 wt-1 到主目录均只有首次 send 409。unbound-recovery 840 重载后同编号 200；400 缺目标、420 仅编号均不重发，明确放弃后新稿保留、焦点 message-input。原失效工作树本端换绑保护按源码核对。r2/recorded 已入队详情一次 send、一个队列项；首发无记录未重送。r2/attached 两次载荷完全相同，无绑定字段，仅丙 DELETE。
- 首轮 fast 回调引用类型错误修正；fast2、tokens、build2 通过，ui 三场景双主题宽窄 12 画面无横溢和控制台、页面错误。以上为隔离合同演练；真实 Host 证据沿用 r1，不作实际错投或多进程验证。待阶段复核。

### r2 复核 · 拦截成立，当前目标展示仍矛盾

同构记录 r2/final：两次换绑各只有一次 send，目标未变时重载前后同一编号，旧稿退出后焦点回到新稿。保留反例 .local/b3-live/r2/binding-changed640light{after,leave}.png：从无项目换到 66Cafe 后，发送区读到 /workspace/cafe，顶栏仍显示无项目，退出重试后仍矛盾。原请求的目标「无项目」应保留在恢复详情，不应充当当前目标。

[工作台](../../apps/desktop/src/components/workbench/workbench-shell.tsx)的 bindingOf 只读索引，影响顶栏、检查器与在当前项目新建；输入区按 currentThread 选择。索引事件未到时也应一致。另按[偏离规则](../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md#接线后的验证与偏离声明)，「放弃原重试，保留当前草稿」改变编号恢复能力，超出原签字交互，须独立送审。

### B3-live-r3 · 当前绑定修复与单独送签，verifying

原入口已撤下 r2 擅自接入的放弃原编号交互。当前缺目标旧稿仍可编辑和核对，不允许重放；另发前须先查是否受理，再在新对话另写。Thread Store 统一 currentThread 解析，工作台只订阅项目、工作树；索引较新或同时间已归档仍优先，不从缺失索引项恢复访问。文件、HTML 会话和差异按绑定区分。未补发索引事件。

- .local/b3-live/r3/final：binding-changed 640 浅色、worktree-changed 640 深色恢复后顶栏与输入区均为 66Cafe，原目标独立保留，Shift 新建继承当前项目、主目录，原请求各一次 send。inspector-binding 1440 保持 refund.md 打开，换绑前后各一次 GET 200，内容从 /workspace/refund 变为 /workspace/cafe。默认三组及 unbound-recovery 旧稿均无放弃操作。索引更新较晚、HTML 会话和差异缓存按源码核对，未模拟跨进程原子保障。
- 增量待签：project-input.stories-CmVuFmjb.js，design-only-projectinput--recovery-exit-review，apps/desktop/src/features/thread/recovery-exit.tsx。仅 Story 通过 RecoveryExit 注入同一恢复区，400/640/1440 实操二次确认保留新稿，焦点回 message-input。建议批准后仅将该组件接入原恢复区；确认放弃本地重试不代表取消 Host 操作。其余入口不启用。
- 首轮 fast 逆向依赖、fast2 动态组件、fast3 绑定类型不匹配已纠正；fast5、build3、tokens 通过，ui 四场景宽窄双主题 16 画面无横溢、页面或控制台报错。均为隔离合同复放，真实 Host 证据沿用 r1。报告 .local/b3-live/answer.html（12 图），原报告 r2.html 与反例保留。

### r3 复核 · 主区已同步，侧栏同分支入口见 r4

已核对未补发索引事件时的原反例：发送区、顶栏、Shift 新建和文件内容已切换，旧请求没有重送。增量「放弃原重试，保留当前草稿」可单独送签，版本 project-input.stories-CmVuFmjb.js，Story design-only-projectinput--recovery-exit-review，离线包、同版源码和报告保存在 .local/ux-serial/b3-exit/。不取消远端执行，确认后无法再按原编号重试。

保留 .local/b3-live/r3/inspector-binding1440lightafter.png：同一张图中输入区为 main、检查器为 /workspace/cafe，左侧选中行仍显示 fix/partial-refund。[侧栏](../../apps/desktop/src/components/workbench/thread-sidebar.tsx)的 sameBranch、复制分支与路径来自[列表和上下文](../../apps/desktop/src/features/thread/thread-index.ts)，需与当前绑定一致；从侧栏本行操作复验，不用 Shift 新建替代。

### B3-live-r4 · verifying ｜阶段分界
原图仍见 .local/b3-live/r3/inspector-binding1440lightafter.png。线程索引统一 rows、byId、contexts 与工作台绑定，保留索引可见性与归档，目标变化时不沿用旧分支和路径。UI 偏离：仅数据纠错；CmVuFmjb 仍未启用。
受控 Story project-input.stories-D5N3uQau.js，1440 浅、1320 深，原响应未补索引事件。悬浮和复制读回 main /workspace/cafe，66Cafe 组内右键同分支新建，再返回原行保留新稿，每组仅初次 send。见 .local/b3-live/r4/{answer.html,log,fast,tokens,build}，三项门禁通过。未证明跨进程原子性。B3 自验至此，S 由 #473 单独接续。

复核通过：对照 r3 反例，r4 的 inspector-binding1440lighthover.png 中侧栏、悬浮详情、发送区与打开的文件均指向当前主目录，恢复详情仍指向 /workspace/refund。两组菜单操作记录中的复制结果均为 main 和 /workspace/cafe，右键新建沿用当前绑定，返回保稿。此结论限于该受控场景。

### 2026-12-22 · 放弃原重试增量签字

用户明确「批准此增量交互，授权接入原工作台」。签字版本 `project-input.stories-CmVuFmjb.js`，Story `design-only-projectinput--recovery-exit-review`，对应[恢复操作](../../apps/desktop/src/features/thread/recovery-exit.tsx)及本地评审件 `.local/ux-serial/b3-exit/`。授权范围为已有对话恢复区的二次确认：确认后放弃该请求的本地重试编号，保留当前草稿与附件，焦点返回编辑器；不取消 Host 任务，不自动发送。之后再发送将创建新请求。接入实证另记。

### B3 · 放弃原重试接入 · verifying
签字 CmVuFmjb → 接入 project-input.stories-C9Xz0vbR.js，保留 design-only-projectinput--recovery-exit-review。Threads 直接渲染同一 LeaveRecovery，移除评审专用上下文；按命令编号重建确认区，提交时再次比对当前线程草稿编号。UI 偏离：无。首发预约不提供此操作。
.local/b3-live/exit/answer.html：隔离 Host 数据副本 + 浏览器构造旧版编号，400/640/1440，未确认刷新保留编号；确认回 message-input 并续写，count.before 与 count.final 相同。Story 1440/640/400/840 演练换绑、旧稿缺目标、原目标未变及附件；折叠不清，确认前后无新增发送、取消和释放，保留新稿和甲乙顺序。见 real.log、reopen.log、log、first.log。替换编号校验为代码核对，未实测跨进程竞态或真实模型失联。tokens:check、storybook:build、check:fast 通过，定向 ui:inspect 见 inspect/run-yELm0V。

阶段复核：对照已签源码，确认按钮仍按原命令编号核对并仅更新本地草稿。隔离副本操作前后均为 4 次运行、5 条输入、3 条委派，编辑器读回「保留原稿续写」。受控演练中折叠保留编号、明确确认才移除，甲乙附件顺序不变，首发预约没有该入口。以上通过，真实模型失联与跨进程竞态仍保留为独立验证项。

### B5-r2 · 原草稿编辑现场与多附件顺序（verifying）

独立包 f70a18bd 反例 .local/b5-offline/{directLog,direct.png,trace,added.png}：发布记录/main 输入 ALPHAX-OMEGA，设置 Esc 仍在偏移 5，切另一父线程再回草稿丢焦；红蓝多选按完成顺序变蓝红。原编辑器只回填内容；上传进度先删后加，完成也直接追加。

开发修复：窗口内按 DraftSession 对象保留已访问编辑器的选区书签，内容同步后恢复，限制焦点来源并避开模态与不可编辑状态。上传入口分配顺序，进度和重试原位更新，成功按原位插入草稿，卸载时同步中止未完成传输。UI 偏离：无新布局或交互。

.local/b5-r2-fix/answer.html：隔离开发 Host dev-27ad1deb-a930-46f8-af92-c3d883cc0ce1，1440/400 实页 wide、narrow 均从 5 直接输入得到 ALPHA!X-OMEGA，1440 前进后退保留反向 6→4；member.log 返回原稿与执行时间轴。真实 FileList 红蓝，延迟红图，201 蓝红，托盘和恢复稿红蓝。初次代理重放文件 415（log2/3），改原浏览器直接上传。extra.log 受控首次失败、重试、移除、后续批次、合成拖放与粘贴、切走；clear2.log 清空无回填。freeze.log 仅 Story 传输：续发冻结红蓝，新稿清空无 DELETE。首发按草稿数组取值，真实发送未执行。tokens:check、check:fast、storybook:build 通过；ui:inspect run-Ou37xt 两 Story 八组。独立复验见下文。

### B5-r3 · 窄窗历史导航关闭抽屉还焦（verifying）

独立包 857ab842 反例 .local/b5-r2/{same,sameNav.png,sameEsc.png,navLog,escLog}：发布记录/main 历史返回原稿时正文仍 inert，书签已恢复但关闭只回开关。工作台现在记录抽屉历史目的位置，Esc、按钮、快捷键及背景共用关闭入口，解除 inert 后按实际历史位置、草稿 ID、内容、已恢复书签和编辑状态还焦。UI 偏离：无。另修前进到末端按钮禁用导致 BODY 吞 Esc（control.log → control2.log）。首轮 lint 拦截直接写 dataset，改用编辑器已有属性写法。

.local/b5-r3-fix/answer.html：开发 Host dev-40e0d0d3-54ac-428f-a98d-19b2f4b9f37c，400 宽 Esc 恢复 13→11 直接键入得到 ALPHA!X-OME!，红蓝图与绑定保留。收起按钮 12→10、Ctrl+B 和背景 6→4；普通取消、空稿、最终普通线程均回开关。两份同前缀草稿按完整名称交替，直接和历史返回分别保持 6→4、12→10。嵌套详情逐层 Esc；1440 宽历史及设置返回正常。见 result、two.log、empty.log、nested2、direct、wide。只读条件代码核对。tokens:check、check:fast、storybook:build、ui:inspect run-eQiTr8 通过。

### B5 独立复验 · 草稿与附件原反例通过

- 857ab842：侧栏直接回稿、双稿隔离和宽屏历史通过。红蓝多选、蓝先完成、重启后顺序一致；重试、移除、迟到清空通过。400 px 抽屉历史还焦失败，保留 .local/b5-r2/answer.html 和 same。
- edb13456-e0ce-4ad1-9e2b-4da7443b4d9a：Linux amd64 1.6.2 deb 隔离解包运行，桌面代理与 Host 日志同实例 7dbab09b，迁移 18/18。400 px 后退 → 前进 → 后退 → Esc 恢复 13→11，直接输入 ! 得 ALPHA!X-OME!，草稿、项目绑定和红蓝附件身份不变。收起、背景、原生 Ctrl+B、历史末端、嵌套详情、双稿与宽屏回归通过。前后均 4 次运行、0 回执，原队首保持暂停。见 .local/b5-r3/answer.html、same.log、native.log、before、after。
- 关闭上述焦点与顺序缺陷。Host 匿名直连 401，未触发只读编辑器。先前验证的暂停提示、附件逆序和重启不是本版全量复测。B5 仍为 verifying：正式安装、获授权的真实模型任务与审批、同权 MCP、长期使用及人工终审另验。汇总见 .local/ux-serial/b5-review/answer.html。

### A2.4 · 已有会话跨页选区恢复（verifying）

A2.3 安装版反例 .local/a23-real/officialCursor.png：偏移 8，切新建再回原线程，重选低档后甲追加到末尾。原书签仅绑定 DraftSession，已有线程重挂只回填正文。Threads 现为非队列编辑的原会话传入 ThreadInput，复用 Tiptap 窗口内 WeakMap 和方向书签；不接管线程导航焦点。UI 偏离：无。

.local/a24-fix/answer.html，3f9da398 加本地差量。原 Story 同档 before 偏移 9 → after 偏移 8，输入留存草稿·周三核甲对。low.final 为受控模型目录，低档已选；high.log、range.log、escEditor.log 核换档、反选和 Esc。隔离 Host two.log 与 drawer 核两线程设置返回及窄窗；domlog 中脚本直接 DOM focus 后立即输入落到开头，未当作菜单交还。check:fast、tokens:check、全量 check、344 项已有测试及八组 ui:inspect 通过。Linux deb 1.10.0~a2.4 解包 Host 379609a5-1533-4d6e-b795-a80bd90443c5。

正式安装版独立复验（.local/a24-verify/answer.html）：真实 Codex 菜单重选低档后保持偏移 8，输入得到「留存草稿·周三核甲对」。换档、反向选区、窄窗导航、设置往返和重启恢复通过。双历史会话样本含排队输入，未启动；保留 verifying，待真人体验。

### 2026-12-23 · 集中实机验收 · PARTIAL

[安装版证据与恢复条件](../../artifacts/issue-455/m110-4c79e2ec/verification.md) · 4c79e2ec，Linux a2.5，Host c7bc51fe。双线程草稿、选区、工作树目标、附件失败重试与模型读回、排队、插话、Crew 保存插入不派发通过。拦截未命中，不能证明未知回执；补发送拒绝、显式重试去重、退出恢复、换绑、未就绪和预设修复，保留真人体验。

### 2026-12-23 · [安装版增量复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

a2.5 正式安装：真实中断回执后显示未确认，显式重试回到 86bcd3e3 同一回执，无重复运行；409 工作区不可用保稿，无输入。二次确认退出后 a2.7 重开仍保留 B 稿，A 稿隔离。待换绑、预设修复及真人体验。

### 2026-12-23 · [正式 a2.7 增量复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

HUMAN · 预设失效后显式修复、未选项目起草、跨窗隔离、无项目首发与送达未确认时禁换绑通过。核对 7d614dc6 后原稿和线程保留，绑定 5e761b8f 无重发。待用户确认输入体验。

### 2026-12-23 · [安装版会话与协作复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

HUMAN · 技术条件已核销，用户明确尚未体验，输入、选区、草稿恢复及项目切换留 verifying。
