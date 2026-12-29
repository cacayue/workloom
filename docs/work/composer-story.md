---
milestone: A2
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/731
---
# 输入器内联引用同构评审 · 本地编号 2026122903

## 验收标准
新对话混排团队、技能与文件，切换目录时只修正目标引用，取消不丢稿。旧请求迟到不覆盖新选择。窄窗可核对投递对象，历史名称保留。

## 执行步骤（Tasks）
从 219ad837 分布局、编辑、异常恢复与回看四批评审。2026-12-29 用户明确签字通过 R1，授权按四批接入正式页面并独立验收。四批开发由 Antigravity Gemini Helium Extra 执行，第一批起的独立验收及复验由 codex/gpt-6.1-terra 执行。

1. 布局：空稿与单行 88px，长稿正文滚动，保留附件、运行及环境操作。
2. 编辑：句内引用、同名与重复引用、键盘选择和撤销，保留原有触发及输入语义。
3. 恢复：真实校验与重选、取消、重试、切换后迟到响应，保留发送限制。
4. 回看：按已记录片段展示，缺少依据保留原文；草稿标题保留句中语义，不覆盖手动标题。

正式入口用隔离数据和真实 Host 分批核对，Story 不替代运行证据。目录沿用现有对象能力，不新增执行协议。

## 验收证据

### 正式接入 · 第一批

UnifiedComposer 开启紧凑布局，保留直接使用 TiptapComposer 的其他入口。开发自验首次发现已有对话高度上限仍为 208px，修正矮窗样式后编辑区为 200px，外框 256px；空稿与单行 88px。见本树 .local/batch1-measure-v3.json、batch1-measure-v4.json 与 .local/batch1-ui-inspect-v2/run-HuQ6FA。窄窗长稿截图底部有细白边，正式入口独验已确认存在裁字。

**第一批独验首败**：400×900 新对话长稿按 Ctrl+Home 后底部残字，滚至下方顶部也有残字（clientHeight 200、lineHeight 24、scrollTop 6）。1280×800 空稿和单行 88px；附件选入可见。保留首次报告 composer-batch1-verify/report.md。待修复后复核原条件，并补已有对话、附件移除、各菜单、运行控件和其余视口。

复验环境：从 apps/server 使用 src/runtime/__tests__/host-harness.testkit.ts 的 withHost、projectThread 和 finishTurn，真实隔离 Host 配受控驱动。负责人预检会话 t 从 running 到 succeeded；仅证明夹具可用，不代替正式页面验收。

**第一批修复候选**：滚动区移除上下内边距和纵向负外边距，以 8lh（192px）容纳八行，光标滚动留距 4px。文件和技能节点收紧纵向间距。开发自验 400×900、1280×800 纯文字和文件混排首尾未再出现残字，外框仍为 256px。Terra 独立复验中。

**第一批复验**：400×900 和 1280×800 首尾未见残字，空稿和单行 88px，长稿 256px。附件选入移除、文件混排和窄窗菜单打开已实操。停止停在 Interrupting，约四分钟后数据库仍为 running；原因未定，不判成功。报告 composer-batch1-reverify/report.md。

**定向补验**：应用差量和未跟踪文件已固定在 .local/b1-r2-snapshot。参照 bdd-thread-workbench.test.ts 的 cancel 场景，受控驱动释放 gate 并产生 live.message 后，负责人从 API 请求停止，读回 cancelled。该预检不代替 Terra 从新浏览器上下文点击停止、核对草稿和派发记录及已结束会话。

**第一批通过 · Terra R2**：候选 219ad837 加 .local/b1-r2-snapshot，开始、结束与采用时应用差量均一致。新浏览器上下文、隔离 Host 及正式 Desktop（实例 28477d46-4ca0-4fdd-8889-b771523a687f），400×900 和 1280×800 新对话及已结束会话长稿首尾完整，空稿和单行 88px。停止后 cancelled，输入、运行、尝试标识未增加，草稿保留。附件选入移除和窄窗菜单可达，快检通过。证据：composer-batch1-reverify-r2/report.md、run5.log。

### 正式接入 · 第二批

从第一批已验候选继续。编辑器保留引用的原位与身份；重复引用仅操作当前一处，选中、删除和撤销不误伤相邻文字。异常恢复与历史回看另验。

开发首轮：五类内联引用接入，快速删除后撤销曾连带撤销前文，已分开历史组。400×900 超长文件引用后句号孤行，外部 HTML 不能仅凭编辑器标记恢复结构，均退回修正。首次 launch 返回 409 Runtime:TargetBlocked，抓到有序请求不代表 Host 已受理；须补有效隔离资料并核对受理结果。待修正后独验。

第二批修正自验：400×900 文件名与句号同行；补齐隔离项目的 Skill 文件后，首发 200 accepted，Host 首条输入 dispatched，五类片段保留顺序，输入和运行的模型均为工具栏 test-model。原 409 留档。剪贴板改用编辑器自身序列化与短期同窗引用，避免为粘贴重复维护散列及 HTML 解析；待最终候选独验。

第二批送验候选：219ad837 加 .local/b2-r1-snapshot。系统剪贴板只写可读文本与临时标记，编辑器在同一窗口内最多保留最近一次结构化复制 5 分钟；过期、跨窗或来源不匹配时不从 HTML 重建执行引用。剪切时若无法写入自定义格式，保留选区，避免丢失引用。开发自验跨编辑器粘贴、范围删除与撤销通过，Terra 独验中。

**第二批独验首败**：400×900 正式新对话输入「请参考 @」，选择长文件后直接输入「。后文」，DOM 在引用与句号之间多出一个正文空格。原证 composer-batch2-verify/report.md、file-narrow.png、run4.log，候选 .local/b2-r1-snapshot。Gemini 修复菜单和工具栏插入路径，保留手输空白与旧稿。Terra 复验须核对原场景和 Host 片段，补齐五类混排、重复与范围编辑、多行与跨编辑器剪贴板、IME 组合、首发执行模型及双主题宽窄窗。

**第二批复验候选**：219ad837 加 .local/b2-r2-snapshot。菜单和工具栏插入五类引用时不再自动补空格，引用节点本身可作为下一次触发的边界。开发自验 400×900 原例已派发，Host 片段为「请参考 」、文件、「。后文」。五类紧邻混排已入队，实际运行模型待 Terra 独立复验。

**第二批复验进展**：composer-batch2-reverify-r2/report.md 记录原场景 DOM、单文件退格与撤销、详情及单行粘贴通过。旧脚本多按一次退格导致等待超时，修正后已取证。候选未变，Terra 分别补验首发与 Host 读回、混排编辑与双主题，整体待判。

首发补验 A：单文件已派发，Host 片段与受控驱动 Run 可关联；五类未触发。见 composer-batch2-r2-launch/report.md。负责人在源码快照前后比对一致的条件下单独构建 .local/b2-r2-snapshot/desktop，与 apps/desktop/dist 逐文件一致。已提供独立隔离项目和受控驱动，Terra 继续实发。

编辑补验 B：同一候选已验证手输空格、重复引用删除撤销、同名异目录区分、同编辑器多行剪切粘贴、外部富文本降级及新对话团队插入。见 composer-batch2-r2-edit/report.md。跨标签页仅保留文本，不能代替同页换编辑器；普通键事件未证明合成状态。继续用固定产物补验上述两项、相邻触发、已有对话角色及多类型混排。

固定产物实发：400×900 长文件原例 PASS。五类混排的 11 个片段顺序正确，受控驱动收到同一 Run，执行模型保持 test-model；首场只记录了迁移数量，未逐项核对，见 composer-batch2-r2-launch-confirm/answer.md。已将迁移名称逐项比对前置到隔离夹具，单独复验五类首发。

相邻触发与中文输入保护 PASS：引用后 @ 打开引用菜单，$ 与 / 打开技能，文首 / 同时显示命令。隔离 IBus 拼音退格、空格选词与回车提交拼音均保留引用、无误发。脚本合成 Enter 产生空段落，系统输入法未复现。见 composer-batch2-r2-ime/answer.md、system-ime-retry.log。负责人按快照原范围 apps/ 比对，补丁、未跟踪清单及五个副本均一致；全仓清单额外的 docs/work/composer-story.md 为工作项。

已有对话工具栏插入角色、五类引用混排双主题宽窄窗首尾 PASS，见 composer-batch2-r2-mixed/report.html。草稿首发沿用预留会话 ID，未更换编辑器；改由侧栏切换不同会话，确认新节点后补验粘贴与撤销。

五类混排首发独验 PASS：同一实例 27 条迁移名称逐项一致，正式页面发送一次，Host 受理并派发，读回的 11 个片段与请求完全相同。受控驱动收到同一线程和 Run；正文提及 gpt-5.4，实际运行选择仍为工具栏 test-model。见 composer-batch2-launch-final/answer.html 和 evidence.json。

**第二批独验 PASS**：同页从已有会话 A 进入新对话 B，旧编辑器卸载。粘贴保留两个不同路径的 refund.md、前后正文和换行，单次撤销清空本次粘贴，无额外派发。见 composer-batch2-r2-cross/report.html。结合以上分项，固定候选 .local/b2-r2-snapshot 通过第二批独验。

### 正式接入 · 第三批

从第二批已验候选接入 R1 的检查中、不可用、重试及切换场景。单处引用原位修复，多处按顺序定位，只替换本次选中的引用。工作区与投递错误分别保留，按原有规则决定能否发送。

第三批开发自验：已修复切回窗口不复核、窄窗英文断词、Esc 后立即输入丢字。首败与修正记录见 .local/b3-host-verify/run4、run6、run13、run19。固定候选 .local/b3-r1-snapshot/desktop 与开发自验产物逐文件一致。Terra 分组独验原位编辑及发送、错误分离及跨工作区时序。

第三批 A 首轮未触发：Playwright 默认焦点模拟令后台页仍为 visible，见 composer-b3-repair/answer.html。独立临时 Chrome 配置通过 noDefaults 连接，切页实测 hidden → visible 均为浏览器可信事件。已交 Terra 按原条件续验正式入口。

第三批 B：代理注入校验 503 后，界面重试经真实 Host 恢复；注入首发 409 后保留草稿和有效文件引用。见 composer-b3-scope/answer.html。模拟 focus 未触发重新校验，改用真实切页补验工作区切换、隔离首发、多种错误共存及团队成员调整。

**第三批 A 独验首败：取消详情后输入覆盖引用。** 真实切页复核失效的 gh-cli.md，点击详情，缩至 400×900，Cancel 后立即输入「取消后」，正文从「前文 [gh-cli.md] 后文」变为「前文 取消后 后文」。见 composer-b3-repair-r2/cancel-evidence.json。修复需区分详情与重选、点击与键盘打开，核对关闭前后编辑器选区及 DOM 光标，保留引用与原输入位置。另场失效阻断及文件恢复后发送已有局部证据。

第三批 A 复验清单（composer-b3-repair-r2/answer.html）：详情及重选分别用 Cancel、Esc 关闭后立即输入；核对打开前与关闭后选区、光标和滚动位置，覆盖固定窗口和弹层打开期间缩窗。验证重复引用只替换目标一处、移除与单步撤销、同名异目录与离屏逐项定位、宽窄窗双主题，以及模型与权限保持不变。另场已证失效时 Enter 未发请求，恢复原文件后一次发送 accepted、输入 dispatched、片段与驱动关联一致；这不能代替重选后的恢复验证。

第三批 B1：首次校验中性态、注入工作区不可用后恢复、真实隔离首发预检阻断并保稿通过。切至 Notes 时 Demo 请求被取消，新项目未受影响；另验旧响应已读取、延迟归还给应用的时序。见 composer-b3-workspace/answer.html。

第三批 B2：移走文件与注入技能缺失时，两处警告同时可见。团队失效成员未被同名预设替换，Enter 无派发；仅调整本次成员后显示 1/2，原团队成员列表不变。见 composer-b3-coexist/answer.html。取消详情后覆盖引用已交 Gemini 修复，旧结果延迟补验使用固定产物。

第三批 B 组独验通过。补验中，浏览器已读完 Demo 的有效结果，在 Notes 判定同路径不可读后才将旧正文交给应用。放行前后编辑器与按钮一致，发送仍被阻断，驱动调用为零。此项注入的是正文交付延迟，网络请求取消另有 B1 记录。见 composer-b3-late/answer.html、evidence.json。第三批整体仍待 A 组取消丢稿修复及复验。

第三批 A 修复候选 .local/b3-r2-snapshot：点击引用内部文字或图标曾误选整个节点，关闭弹层时浏览器选区未同步，立即输入会替换引用。已隔离按钮子元素事件并同步恢复编辑器选区。开发自验通过，Terra 分别复验取消续写、重复与离屏定位和重选后派发。

第三批 A1 原例复验 PASS：详情由 1440px 缩到 400px，Cancel 后立即续写，引用保留且文字落在后文末尾；键盘打开详情后 Esc 续写也保留正文。见 composer-b3-cancel-final/answer.html。重选列表加载时的 Esc 不代替加载完成后的操作，继续补验就绪后取消、句中光标、范围选区、外部点击和双主题。

第三批 A2 指定操作 PASS：两处失效引用按顺序定位、单处替换、移除撤销、离屏定位通过。两处改为 summary.md 后发送一次，Host 读回 7 个片段完全一致，运行 firstContext 保持 test-model 和 full-access。见 composer-b3-replace-final/send-evidence.json。另发现 send 步骤编辑器已空，读屏区仍有“Focused issue 1 of 2: rules/refund.md”；需让播报内容随当前阻断项失效，避免旧位置残留，未实测读屏软件发声。

第三批 A1 剩余焦点场景 PASS：重选列表就绪后，Cancel 续写落在句中原光标，Esc 续写只替换原选区，外部点击后采用新光标；宽窄双主题弹层完整。见 composer-b3-focus-rest/report.html。第三批剩余问题为修复或发送后旧定位播报与序号残留，已交 Gemini 修正。

定位提示修复候选 .local/b3-r3-snapshot：根据当前稿件和引用位置派生序号与播报，发送重置编辑器时一并清除旧状态。开发自验中，修复后和发送后均未保留旧提示，同一位置再次失效可重新定位。Terra 正在正式页面复核 DOM 和无障碍树。

第三批定位独验记录：原播报在重选后已从 live 区和 AX 树清除，发送后新稿无残留。两处修好第一处后等待定位入口超时，原判 FAIL；同轮直接点击剩余引用可修复。见 composer-b3-aria-final/third-attempt.json 与 aria-evidence.json。按签字方案第 05 节复核单处可见时原位操作、离屏时定位，以及撤销后旧播报不复活。

**第三批独验 PASS**：固定候选 .local/b3-r3-snapshot。复核确认单处可见时原位可操作且发送阻断，离屏后入口出现并能定位。删除和撤销均不恢复旧播报，重新定位后 live 区与无障碍树正确更新。原超时是等待了此时不应常驻的按钮。见 composer-b3-locate-check/answer.html、aria-evidence.json；无障碍树证据不代表读屏软件实听。

### 正式接入 · 第四批

按 Bound、History、Title 接入历史与标题。只使用该次输入有依据的引用及发送时名称；缺少记录保留原文。核对正文摘要、句中对象、纯引用与手动标题，以及再次编辑、搜索和纯文本复制导出。

第四批首轮开发自验：已按输入身份与原始片段关联历史，混排回看、改名后原名称、跨节点搜索、队列重编和 14 个 Story 挂载已有证据。审阅发现冷启动侧栏标题随首轮加载跳变，字符串相等不能证明未手动改名；History 夹具追问排列在首条之前。已要求修正标题生成来源、夹具顺序，核查大纲及队列显示和实际剪贴板输出后再送独验。

第四批修正候选 .local/b4-r1-snapshot 同时固定 apps 与 packages。自动摘要在创建会话时生成，显示已保存标题，不再按首轮文本猜测手动改名；纯引用草稿按语言显示其余数量，持久化标题用「首名 +N」。历史 Story 已恢复轮次顺序。开发自验全仓检查与 436 项测试通过，Terra 分别核对冷启动标题、历史和搜索复制、大纲与队列重编。

**第四批 C 独验通过**：仅分页读取第 3 轮时，大纲仍含全部 3 轮，三处悬浮摘要与记录对应。第 3 轮显示 refund.md；同文无结构的第 2 轮保留原文。队列拉回后文件和会话引用顺序、身份保持；移走文件后按 Enter，编辑仍在，两项仍排队。见 composer-b4-queue/answer.html、composer-b4-outline/answer.html。

**第四批 A 标题独验通过**：纯引用草稿中英切换、刷新恢复及首发受理后，冷启动未打开与打开后均显示「发布检查 +2」。混排标题、手动改为原始线文本或自定义标题后刷新保持。混排运行当时仍排队，本项验收标题持久化。见 composer-b4-title-r2/session.log。

第四批 B：首轮脚本在搜索弹窗打开后仍定位背景搜索框，补验已在弹窗读回一条可读结果。Ctrl+F 跨节点命中，实际复制粘贴区分结构化 refund.md 与无片段原文 @rules/refund.md，专用线程复制保留可移植链接。见 composer-b4-history-r2/observations.txt。

**第四批 B 独验通过**：点击、双击并选中已发送的文件、技能和会话引用，键入及退格未改写历史，未出现编辑操作或发送请求。Host 历史读回仅 capturedAt 改变。见 composer-b4-readonly/observations.json、history-before.json 与 host-after.json。

四批正式接入及指定场景独验已完成，待用户对正式页面人工签字。证据汇总：composer-refs/acceptance.html。

### R1 设计基线
R1 · Design-Only/Composer Review，入口 [同构 Story](../../apps/desktop/src/features/thread/composer-review.stories.tsx)。候选由 Story 提供展示上下文，正式入口无候选提供者。保留正文内联，单行实测 88px；标题只略去前置引用，避免句中对象丢失。

- Before、Empty、LongDraft、Busy；Mixed、Repeated、Narrow；Checking、Unavailable、Retry、Switch；Bound、History、Title。双主题 1440×900 与 400×900 共 56 份截图和树，未报告横向溢出或页面、控制台错误。标题变更后定向复查 Switch、Title。证据索引为本树 .local/*-final.log，操作见 .local/cancel5.log。
- 首轮空附件留白使高度为 98px，修正后 88px。首次重选后焦点停在按钮，调整后回到编辑器。旧历史模型不可用及比较标题丢对象均已修正。首次操作脚本匹配两个按钮，限定弹层后四种组合均完成取消。
- 退格选中再删除，撤销恢复重复引用。400px 重选第二处为 summary.md 保留第一处；重试后可继续输入。66Cafe 校验中切到 Notes，旧请求延迟结束后未覆盖当前稿。追加文字后标题同步变化。
- tokens:check、check:fast、Storybook 构建通过；6007 已占用，静态预览使用 16293。目录仅作文件节点展示，历史引用采用受控片段；非真实 Host、输入法实机或读屏软件验收。R1 设计已签字；正式接入结果见上方四批记录。

## RC.16 复核 · 转入 A2

PR #732 和 composer-refs/acceptance.md 记录四批正式独验：混排 11 个片段顺序一致，取消后覆盖引用及旧播报残留均已修复。

下一步：用户在正式页混排团队、技能和文件，切目录后单处重选、取消续写，核对窄窗投递对象与历史名称并签认。
