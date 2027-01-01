# C2 桌面清理执行记录与 C3 复核证据

**C3 通过（2027-01-01）。** [桌面 54 个入口](desktop-inventory.md)与 [Host 十领域](host-inventory.md)均已归类，十项返修全部通过独立复核，未判定和已识别违规残留均为 0。证据来自当前源码、隔离 Host 与受控运行；跨端保护限带版本的桌面请求。暂缺反馈按清单进入 B 阶段。以下按时间倒序保留原反例与复验记录。

## 全量逐项复核

[52 个桌面入口及 Host 复核快照](c3-review.md)另列 T24、T28 以外的 8 个问题。T03 已删除依据当前实例认证状态抹去原拒绝码的分支；D09 分支错误及重试仅关联 branches，工作区和槽位读取仍各自保留。两文件 oxlint 通过。独立复验通过 T03、T04、T13、T15、T21、T24、T28、D09。

**首次独验反例：T29、T30。** 同一会话上，A 的旧请求尚未到达，B 先达到目标状态，A 仅凭状态和更新时间解除保护，反向操作后旧请求仍可覆盖新状态。源码核实 thread-index.ts 的状态核对与 workspace-store.ts 的写入之间缺少原版本校验。需暂扣原请求、另一端变更、撤销后再投递，核对四种操作的最终状态及归档副作用。下方单端防重实验不能覆盖此顺序。

**跨端返修，T29、T30 独立复验通过。** 新桌面确认 Host 支持 lifecycleFence 后附带 expectedThroughSeq；Host 在写事务内比较线程事件序号，先拒绝过期操作，再执行相关副作用。隔离 Chrome 和独立 Host 暂扣归档、还原、完成、取消完成，另一端达成目标并反向操作后，四笔迟到请求均返回 409，核对新增 0 写；暂扣删除后还原再归档，旧删除返回 409，线程保留。五笔均未推进事件序号或追加看板失效事件。正常归档取消成员、关闭空闲会话各 1 次，迟到归档各 0 次；重启仍拒绝，同版本并发一成功一冲突。明确冲突后主动重提成功，保护保存失败 0 写。旧版无版本未决记录不能凭状态解锁，旧 ID 调用仍按原合同执行。返修后 check 六项、43 文件 434 个测试通过。

十项返修整合后，默认配置 pnpm run verify 六项检查全部通过，13:44:56 启动的测试 43 个文件、434/434 通过。

## T04、T15 绑定和停止复核

隔离 Chrome 使用实际控制器、受控传输和隔离 Host。两类保存失败均 0 写。暂扣隔离请求后刷新改选累计 1 写，放行后仅建 1 棵预留编号工作树；普通绑定迟到被拒，保留新绑定。停止明确拒绝后主动重试共 2 写，未知后刷新共 1 写，迟到投递仅原运行取消。运行中拒绝及未知使用隔离尝试记录。默认并发缓存属性用例超过 5 秒（433/434），原预算降低并发通过 434/434。

## T13、T21 队列及成员取消复核

隔离 Chrome、源码 Host、模拟 Provider：主和成员各四种队列动作加成员取消，保存失败 0 POST，恢复后共 9 POST。暂扣后刷新、改稿、跨入口取消仍为 9 POST；迟到投递全部 200，排序、原稿、各一次插话及取消对象正确。明确拒绝后可再次提交。排序、插话、队列取消走 QueueTray，编辑和任务取消走桌面命令入口。

独验确认以下读取差异在基线已存在，实际授权未放宽，不阻断 T21：取消排队续问后，快照 canFollowUp=true，目录 reuse.reasonCode=cancelled，新续问返回 Thread:ReadOnly。成员面板有目录时优先使用目录权限；本项不据此放宽续问权限。

## T28 分叉双入口复核

侧栏和回合共用 fork-command.ts。隔离 Chrome、SQLite、源码 RuntimeHost 和受控 Provider 驱动：分别从两入口暂扣请求，刷新后换入口核对，每组累计 1 次写请求，Host 意图、驱动分叉、新线程均为 0；投递原请求后各为 1，目标编号不变。保护保存失败两入口均零写入；明确拒绝丢回执后核对不写，显式另建成功。驱动已分叉但 Host 后置核权失败时保留未决，刷新不重发。

## T29、T30 会话操作复核

隔离 Chrome 与隔离源码 Host：归档、还原、完成、取消完成、删除正向操作通过；异常后重复点击及刷新重试每项累计 1 次写入，保护保存失败 0 次。归档明确忙碌拒绝后可重提，成功丢回执只读核对。迟到或错对象回执未触发重复写入，其他线程仍可完成和取消完成。保护限同源浏览器存储，删除后仅凭对象不可见不解锁。非归档失败反馈留 B4。

## T24 提案回执复核

按线程、块和版本保存动作与请求号，工作板只读核对。隔离 Chrome、真实隔离 Host、模拟 Provider：确认、修改、执行在保存失败时共 0 POST；暂扣三笔后改意见、刷新、核对仍共 3 POST、0 入队。原请求迟到后三笔均匹配，分别入队 0、1、1，修改保留原意见。旧版迟到 409 不锁新版，历史核对新增 0 POST。明确拒绝保留意见，主动重提新增 1 POST、1 条输入。

## C3 独验：存储反例关闭，提案与分叉仍阻断

独立加载实际命令模块，主线程恢复、成员恢复、中断首次保存失败各 0 写。已有未决时恢复与中断保存失败均不补发，存储恢复后各按原身份和参数新增 1 写。

T24 提案响应未知可改意见换键重提；T28 侧栏与回合分叉分别持有内存目标，刷新时若 Host 尚未登记原请求可换目标。两处均为源码确认的可达风险，未据此认定已出现重复业务结果。待暂扣原请求、重挂后再投递并核对受理和副作用。

## T16、T22 存储失败返修

本次返修后默认 pnpm run verify（13:21:35 测试轮）：6 项工程检查通过，43 个测试文件、434/434 通过。

两条命令在持久化成功后才发布在途状态和派发。隔离 Chrome 正式工作台受控传输：主线程和成员各自原轮、整队恢复及成员中断共五入口，存储失败合计 0 POST，刷新无假在途；恢复存储后各主动执行 1 POST。主线程恢复、成员恢复及中断明确拒绝各 1 POST。三条链路丢回执后，存储失败时显式继续新增 0 POST；恢复后并发继续各新增 1 POST，身份及内容与原请求一致。已有未决重载后普通核对零新增。新运行保存失败未覆盖旧请求，迟到确认只归原运行。显式继续按命令入口验证。check:fast 通过。

## C3 差量复核与 B4 待补入口

独验确认 T23、T27、D16 下载和 D19 过期预览的原反例已关闭。T16/T22 正常存储下通过，但存储写入失败仍会派发，刷新后可能丢失保护，待修复。

已撤出提前接入的 useActionFeedback 及 Popover。以下失败轻提示暂缺，按 B4 补齐；此前弹出提示的测试不适用于当前候选。

- D16：文件链接、行内文件、检查器二进制、超大文件及图片下载。撤出后受控 Chrome 三类入口 403 共 0 次下载，正常附件 1 次。
- D20：外链打开及原生文件定位调用拒绝。外链和下载拒绝没有未处理异常。
- D21：正文、代码、侧栏标题、ID、分支、路径、引用、附件、引用续期、版本、设置目录、项目及 Worktree 路径、登录命令、Diff、检查器路径、诊断复制。拒绝和迟到成功未产生假成功，诊断仍可手选。

默认 pnpm run verify（13:14:28 测试轮）通过：6 项工程检查、43 个测试文件、434/434。此前 P15 超时记录保留。
## T20 后置目录失败复验

隔离 Chrome：父与 B 详情成功后目录刷新连续失败 3 次，B 显示暂无法读取权限，C 明确拒绝显示访问受限。原横幅仅一个重试按钮，核对期间禁用；重试成功只恢复 B。更换限制代次后旧成功回包不解除新限制。两组共 29 次业务读取、0 次业务写入。此前逐项按钮已撤下。

## U3 下载与预览返修复验

Chrome 下载资料.zip（41,943,040 字节），文件名保留；图片、二进制正常下载。单请求由附件响应触发原生下载，失效文件 404 不再生成 download.json。Linux Electron 取消无落盘。Chrome 与 Electron 有效快照相对脚本执行正常，过期嵌入显示中英文说明，普通接口仍返回 404 application/json NOT_FOUND，跨源子框架仍被 CSP 拦截。下载失败轻提示另按清理阶段处理。全量首跑 433/434，P15 超时，原预算单独 4/4；整体验证待最终候选。

## T27 撤销防重返修复验

写前按线程加锁，保存并读回线程、运行和 throughSeq。关闭只收起提示，不删除写保护。隔离 Chrome 受控传输：关闭后再操作、刷新后再操作、迟到后再操作各累计 1 写；保护保存失败 0 写，旧快照新增 0 写，新版本快照匹配后新增 1 写。旧 blocked 回执未清除新保护，恢复副本仅 1 份。已撤下新增预览重试控件。证据限同源浏览器存储，不代表跨设备幂等。

## T16、T22、T23 正式窗口返修复验

隔离 Chrome 受控传输：主线程与成员恢复明确拒绝只显示拒绝原因，丢回执再点零写。中断确认切回仍可见，撤权清除；旧运行迟到结果不覆盖新运行拒绝。成员续发未决时按钮改为核对原请求，改稿、清空、切模型、切成员和刷新仍查原编号；两成员 5 次核对新增发送 0 次，匹配后保留改稿，主动新发 1 次。当前候选 check:fast 通过。

## C3 八项差量复核

T06、T09 原反例关闭。T14、D19、D20、D21 仅在既有受控场景通过。T27 关闭提示清掉防重状态，刷新亦可绕过，待修复。T20 详情成功但后置目录失败仍误报受限；已改为恢复完成才清除失败标记，保留原横幅统一只读重试，撤下逐项新增按钮，待复验。下文逐项按钮为此前候选。D20/D21 新增反馈组件与生产接入不能作为清理阶段放行依据，需按 B2 边界处理。

## U3 原生下载及预览首败

Linux Xvfb、Electron 44.10.1、workloom:// 下，ZIP 和不支持预览的二进制文件下载均可 Esc 取消，目录为空，无虚假反馈。实时服务由外部浏览器打开；本地 HTML 内跨源 iframe 被 CSP 拦截，目标收到零请求。未发现任意远程 URL 直接嵌入 Inspector 的正式入口。

Chrome 与 Electron 共同反例：D16 文件删除后下载 404 响应成为 download.json；D19 保存版本过期时弹窗暴露接口 JSON。两项待修复复验。

## D21 复制入口续清

侧栏、正文与代码、设置、登录命令、Diff 路径、诊断详情已接入触发处反馈。隔离 Chrome 受控剪贴板：侧栏标题、ID、分支、工作区路径、线程引用、项目路径连续拒绝均有反馈；约 3 秒消失，Esc 可关闭。迟到成功不覆盖后续失败；引用文本降级保留，诊断仍可手选。未使用真实系统剪贴板。

## T16、T22、T23 正式窗口首败

受控 Chrome 操作 ManagedConversation。主线程及成员原轮、整队在途重复操作未增加写入；原轮保留 q1、q2。发现三处反例：主线程 409 模型不可用仍同时显示未确认；成员中断已确认写者退出，再点零写却降级为未确认，切回也可能丢失迟到的确认；成员续发切换后仍标发送，三次点击实际只查原编号。匹配回执后保留新稿，主动新发一次。三项待修复复验。按 PLAN V2.9 第 187 行，显式同键继续在 C3 验命令，正式控件待 B2 签字。

## D19 正式任务入口复验

隔离 Chrome 受控传输：停止结果未知后再点曾累计 2 次 stop，修复后重挂、重载、记录过期及核对全程 1 写 8 读；Workspace:Busy 保持未知。重启已停止但后续失败，替换编号缺失或不匹配均不补发，匹配后才解除，全程 1 写 10 读。首次交叉复核发现重启未决时仍可从活动任务列表停止。修复后列表、确认框和请求提交统一核对原操作。旧任务仍活动、先打开停止确认后产生未决重启两组，经重挂、重载和反复核对各 1 次 restart、0 次 stop、7 次读取，仅匹配替换编号后解除限制。

## T27、D20 和 D21 指定入口复验

隔离 Chrome 受控传输：撤销预览失败仅重读预览，明确阻断与提交未知分开。结果未知保留恢复副本，关闭不重复撤销。外链和文件定位调用拒绝就地提示；文件面板路径、附件、会话引用复制按实际回执短暂反馈，覆盖中英文、关闭、连续成功后失败。两处类型错误已修正，桌面类型检查通过。此轮不覆盖操作系统实际执行。侧栏路径复制仍静默吞错，D21 其余入口继续核查。

## T20 部分恢复复验

隔离 Chrome 受控传输：父线程和 A 恢复，B 读取失败、C 明确受限，各自显示原因。单独重试 B 时该场景仅读父快照和 B 详情，零写入；B 恢复后 C 仍受限。C 旧代次成功回包不能解除新限制。中英文均已核对。

## T02、T10、T11 桌面复验及 T14 入口核查

受控 Chrome 首发、续发、排队、插话明确拒绝均保留草稿。丢回执后切模型、改稿、关闭重开、刷新重连不改冻结内容及编号；核对新增发送 0 次，显式放弃后主动新发各 1 次。修复首发无记录时缺少待确认提示及当前线程缺少输入时的矛盾详情。

T14：workbench-shell 只挂载 ManagedConversation，线程存在时一律传 managesDecisions，空草稿无 threadId。删除 Threads 中不可达的独立审批卡、历史菜单、弹窗和本地决策合并；正式办理及历史仍由 MemberDecisions、DelegationWorkbench 承接。

## V2.9 · 全应用 C3 首次复核未通过

T06 失败附件曾允许漏发，现非 ready 项阻断提交。隔离 Chrome 文件选择器与受控 XHR（bad.txt 503、good.txt 201）复验：首发、续发、排队、插话均保留草稿和 good，点击及回车各新增 0 次发送。首发和排队移除失败项后仅发送 good；续发和插话只重试 bad，按原序发送 bad、good。四条恢复路径各发 1 次。T09 经 routers.ts 的命令白名单、codex-driver.ts 和 _internal/composer.ts 确认当前仅 /status 调用 account/read；已去掉笼统重试建议。T20 逐成员恢复、T27 撤销结果、D20/D21 外部操作及复制反馈返修中。

仍需核对 T16/T22 正式入口竞态、T23 完整成员窗口、D19 停止与重启、T14 非托管入口可达性及 U3 原生边界。以下局部通过不代表全应用放行。

## V2.9 · T02、T10–12 隔离 Host 与受控 Provider

插话首败：同键并发先报 accepted，原请求后报 OutcomeUnknown。现按输入共享在途投递，复验两者均返回 OutcomeUnknown，Provider 收到一次插话；队列暂停，仍待处理 2 项，未新增启动。

- SSE 重连、重复核对、首发目录不可用、续发模型不可用及跨线程重发被拒，命令、输入、待派发队列、Run、Attempt、启动数均零增量。
- 首发未送达查无记录，主动同键并发继续只新增一条命令、一条输入和一次启动。已受理丢回执可查回原输入。同键换模型或重发来源返回冲突。
- 修正后新发、队列正常派发（1→0）、合法原轮重发各新增一个 Run、一个 Attempt、一次启动。重发保留 retryOfInputId，同键回放返回原回执。
- pnpm run check 六项通过，已有测试 434/434 通过。桌面 T02、T10–11 另验。

## V2.9 · T14 多卡逐项审批桌面复验

隔离 Chrome 加载 SharedApproval。主线程允许、成员拒绝各发一次 respond（均 200），待办 3→2→1，提问保留。另一次成员返回 RequestExpired 409，仅该卡提示过期，主线程已完成状态不变。

已处理后丢回执（暂缓流与快照）和未送达两种情况下，首次写尝试各 1 次，断线再点及重连核对均新增 0 次写。前者只读一次后显示决定已提交、执行未确认，后者仅允许用户重新决定。正常流更新下已处理卡未重现。以上为夹具传输计数。

隔离 Host 返回 200 后客户端丢弃回执。SQLite 中 request_answers 有 1 条 recorded，thread_events 有 1 条 requestDecided（allowed），受控 Provider 派发 1 次。两次快照核对均读回同一决定，待办为空。重复提交、无效 attempt、运行结束后的旧 attempt 均返回 409 Runtime:RequestExpired，未新增决策或派发。未覆盖传输中断、重启读回和新 attempt 复用请求编号。

## V2.9 · T12 原轮重发桌面复验

Chrome + 临时 Vite 加载真实 Conversation、输入框和核对面板，传输层受控。A 轮明确拒绝只在 A 显示，保留草稿。B 轮丢回执与未决草稿共存，两个按钮各查自己的命令。首次错轮回执同时显示待确认和已送达，现按线程、命令、输入及 retryOfInputId 校验，证据不匹配时隐藏矛盾详情。正确回执只解除 B，保留草稿和命令编号。断网恢复、重载、反复核对均新增 0 次发送。桌面类型检查通过。Host 派发计数另验。

## V2.9 追加清理 · 项目读取、审批断线、成员切换与文件反馈

- Chrome 受控工作台：项目列表返回 500，中文 1260 和英文 420 宽度各只有一处提醒；点击重试读到 66Cafe，提醒从 1 变 0。侧栏抽屉打开时由抽屉承接。
- 审批断线不再单独打开空办理区。有待办时保留计数与重试，七个办理动作均不可操作，重连后断线提示消失。宽屏夹具另有任务列表读取失败，属于独立请求。
- 成员 A 续发后关闭并打开 B，B 返回模型不可用，再释放 A 的路径错误。B 保留模型错误和自身草稿，请求累计 1→2。受控响应只证明界面归属，不证明 Host 落库。
- Chrome 实际下载 workloom-drafts-v1.json，读回 workloom.local v1；点击下载不再宣称已导出。相同 HTML 在当前本地沙箱执行标记脚本，在成员静态预览只显示源码。隔离 Linux Electron 经真实桥接定位不存在的文件，英文提示不猜测原因，Esc 可关闭。外链和文件定位调用拒绝不再产生未处理异常，外链用户反馈仍待补齐。
- 共移除 22 个无调用的逻辑键（含复数形式）。check:fast 通过，末批删键后桌面 typecheck 通过。截图见工作树 .local/dispatch/cleanup31.html。

当时 C3 尚未放行。T12 原轮重发失败仍借用输入区 setFailure，需核对与草稿未决命令并存时的归属。T02、T10–12 的拒绝和未知结果同屏、刷新重连后的写入计数及批量部分拒绝仍待实测。以下保留历次记录。

## V2.9 追加清理 · T23 成员续发与 D19 后台重启

以下为本次候选，后文保留此前首败。两条链路均不再把普通核对当作新操作。未送达与仍在途不能靠读取区分，缺证时保留未决，不承诺此时可继续执行。

| 操作 | 可复现读回 | 证据边界 |
| --- | --- | --- |
| 成员续发丢回执 | 在隔离 Host 启动父会话和受控成员。首次 POST 已受理后截断回包，刷新浏览器并改稿，再点只发 GET；输入仍为原轮与一条排队输入，改稿保留。再主动发送才新增一条 | 浏览器加载实际 member-submission.ts 与草稿存储，Host 使用受控 Provider |
| 成员隔离 | 同编号查原成员返回确切 inputId，查父会话、兄弟成员、未知编号均无结果；不返回输入列表。第一次改动误把过滤带给写入，delegation-replay.test.ts:154 失败；改为只读调用单独传过滤条件，原用例 2/2 | 真实 HTTP 与既有用例；不按文字猜测受理 |
| 拒绝与迟到 | 明确 409 拒绝可主动重发；无有效错误结构的 403、断网及读取失败保留编号。模拟配额耗尽，零写。延迟 A 的响应，清除 A 的视图并移除其草稿后再送达，不恢复 A 内容或改动 B 草稿 | 浏览器命令模块；独验指出单个错误状态会被迟到覆盖，现按选中会话代次过滤。完整 A/B 窗口切换仍待复验 |
| 部分恢复 | 在浏览器加载 right-panel-store，父会话与 A 恢复后 B 仍受限；再次撤权 A，旧读取不能解除新限制 | 状态层，不替代完整权限旅程 |
| 后台重启 | 重启身份写入替换任务，重复或重启后重送不重复启动。停止已发生且后续复核失败返回 OutcomeUnknown；原本已停止且明确拒绝可重试 | 隔离 Host 与受控进程，未控制真实系统服务 |
| 任务核对 | 浏览器加载正式 ThreadBackgroundJobs，传输层截断首次响应，重启确认退回原任务日志，点击核对后 GET 2→3、POST 1→1。另验证重载后无记录、查到记录均零写，确认后主动新重启才换编号；保存失败零写 | 受控传输与浏览器模块。旧 BackgroundJobs 仅由设计 Story 引入，生产写入口为 ThreadBackgroundJobs |

C3 仍需实际窗口交叉复验 T18 及 U2/U3、系统下载与嵌入预览、全量删除与双语资源核销。正式托管会话由 ManagedConversation 提供 managesDecisions，非托管审批卡需 thread id 和待处理请求；无线程的新草稿不能据此认定该卡可达。正式交互和未决请求的后续操作仍受 B2 签字约束。

## V2.9 · 恢复命令已联调，全应用 C3 未通过

以下覆盖浏览器实际命令模块、隔离 Host、SQLite 和受控 Provider；不是正式按钮或真实模型验收。历史首败保留在下文。

| 验证对象 | 首败或操作 | 读回 |
| --- | --- | --- |
| 暂停队列 | 旧实现同键改 pendingInputIds 为 [other] 也返回成功。改用结构化键，向同一隔离 Host 并发提交两次 | 两个 resumed_queue；原排队输入派发一次，运行共 2 条。改参返回 commandConflict |
| 首次未到 / 已执行丢回执 | Chrome 加载 resume-command.ts，分别在转交 Host 前丢包、转交后截断响应。首次、普通再点、显式继续 | 两组累计 POST 均为 1、1、2，正文相同。前者 Host 仅收到一次，后者收到两次；均从 1 条运行变为 2 条 |
| 重启 | 同一隔离目录重新启动 Host，确认 epoch 改变 | 已结算同键读回原结果，未受理的旧键返回 replay_unavailable，运行仍为 2 条 |
| 手动恢复 | 原运行中断，无排队输入，两次并发提交 | 两次 manual_resume，只增加一条运行；同键更换来源返回 commandConflict |
| 原轮 | 受控 Provider 回报原轮已中断，再并发续跑两次 | 两次 original_run，仅增加一条运行；队列仍暂停，排队输入派发 0 次 |
| 成员中断 | 旧实现并发调用 interruptRun 两次，改原因也接受。以实际存储与受控中断执行器并发、重建服务、改参、撤权 | 两次 accepted，执行器调用 1 次；重建后同键读回，异参 request_key_conflict；撤权后 Thread:ReadOnly。受理后抛错模拟未结算，再查 unknown，未二次执行。自然结束返回 already_ended，runEnded 为真、writerExitConfirmed 为假，中断调用 0 次 |
| 桌面中断 | 拦截写请求，普通重试、显式继续、模拟 Host 换代 | 同代累计 POST 1、1、2，换代 1、1、1。独验发现读取重试误清命令，拆开读缓存与撤权清理后，读重试 1、1、2；撤权或刷新窗口后均为 1、1、1。仅防重，不承诺重载后可续传 |
| D01 | Linux Electron 44、Xvfb、隔离数据目录由另一 Host 占用。原先 Esc 后启动循环结束，窗口无法恢复 | 改为暂停等待现有重试动作。Esc 和窗口 X 分别实测：主窗保留、出现重试连接，释放占用并点击后进入新会话。macOS 未测 |

清理差量：删除委派卡嵌套原始原因与双语旧键；受限成员复用权限文案；配置来源读取失败不再显示为空。浏览器实看已脱敏的未派发卡与部分读取失败状态。

恢复与中断均用浏览器实际模块复验：读取重试保留同键继续能力，撤权或页面刷新仅保留防重标识。若本地存储不可用，跨重载保护未成立。旧版无 expectedTarget 的请求曾将 busy 固化，两条既有用例失败；现在仅释放未改变业务状态的旧版拒绝，目标绑定仍保留。bdd-thread-workbench.test.ts 复跑 11/11。

### 追加清理前的独立复核（历史首败）

- 成员续发：member-follow-up-pane.tsx 按草稿和模型重新生成编号，managed-conversation.tsx 的 false 混合拒绝和未知。缺少可跨重挂核对的未决身份，不能仅凭改稿视作新的安全提交。
- D19：floating-jobs.tsx 失败后解除 busy，thread-background-jobs.tsx 将 retry 与 restart 都提交为 restart。JobControl 只有 id、action；background-jobs.ts 的 control 每次重启都生成新 requestKey。不能仅禁用一颗按钮就宣称跨重挂防重。
- 当时 C2a 只覆盖恢复和成员中断。上两项需要单列安全依赖，不能把原命令的保护直接算作它们的证据。T18 同源提示、U2 成员切换与部分失权、草稿持久化失败、非托管审批和全量入口仍须复核。

## V2.8 C2a · 重复写入受控，未送达恢复仍阻断 C3

桌面保留原恢复请求与冻结目标，主线程和成员窗格共用同一判断。中断按子线程和原运行记录请求；调用方重读，迟到响应不得清除新请求。保护只覆盖当前渲染进程，不保证窗口重载后延续。独立静态首审未通过：仅凭 active 解除保护、拒绝与未知混用、未送达无法恢复。前两项已改，第三项仍未关闭。

### 可复现证据

1. 浏览器加载实际桌面命令模块，拦截写请求。首次探查误拦模块资源，后限定 /api/threads/。分别丢弃暂停队列和原轮请求，收起、推进序号、仅切换 active 后再调用，每种目标各 1 次 POST。两个运行各触发两次中断，各 1 次 POST；受控 rejected 后主动再试共 2 次。未验证完整按钮、窗口重启或真实成员中断。
2. 用 host-harness.testkit.ts 隔离 Host 与受控 Provider。首轮执行中排队，临时移开隔离仓使队列暂停，恢复目录。浏览器实际命令模块发出恢复，转交 Host 后截断响应。Host 返回 200/resumed_queue；关闭反馈再触发共 1 次 POST。等待第二轮启动后，原输入 dispatched，运行数 2（含首轮）。
3. 同初态先在传输层暂扣请求。Host 读取前后 throughSeq 都为 14，队列 paused、原输入 queued；随后才投递冻结的原请求，Host 仍受理并派发。若请求始终没到达，同一读取没有区分依据。因此不能用超时、查无记录或刷新后无变化证明可重发。此前 V2.7 的 busy 反例仍保留。

### 后续依赖（V2.9）

上述 V2.8 实验只证明同一渲染进程内防止换键重提，未证明 Host 并发去重。撤销旧请求的提议不再采用。按[新版 C2a 与 C3](PLAN.md#06-第一阶段全量清理)分别验证只读核对和显式同键继续，保留首败。全桌面 U2/U3 和独立复验仍未完成。

## V2.7 复核：C2a 部分完成，C3 阻断

本轮清理：移除侧栏失败原文、附件释放异常原文与预设表单的异常和校验原文；预设沿用现有错误翻译。非托管审批未确认时保留原位核对入口，不再同时向内层表单抛出同一异常。附件释放失败的用户反馈仍待 B4，上传失败与重试保留。

成员中断：成功与异常均触发成员读取刷新。提示和忙态按子线程及运行匹配，迟到回包仅能更新对应的待处理对象。组件重挂载、未知结果再点击及真实成员切换尚未验收；此改动不能替代按原请求身份核对。

**队列受控读回。** 使用 host-harness.testkit.ts 隔离 Host 和受控 Provider，首轮运行中排队一条输入，临时移开隔离仓目录直至队列暂停，再恢复目录。POST resume 返回 200 后丢弃响应体（不是模拟整个网络断开），立即 GET 快照观察到 active、原输入 queued、1 个运行。另一次等 Provider 开始后读到 active、原输入 dispatched、2 个运行；用新编号再次提交得到 blocked/busy，仍为 2 个运行。快照均未包含恢复命令编号。该反例未出现重复派发，不能证明客户端没有重复写请求。未覆盖原轮续跑和成员中断断线。

**Host 读取缺口。** thread-contract.ts 的 resumeThread 和 interruptDelegation 均为 POST。execution-store.ts 的 readResumeReceipt 只读已有回执，未命中时返回 undefined；delegation-store.ts 的 findInterruptReceipt 在无记录和解析失败时均返回 null。两者未作为按原身份授权查询的接口暴露。仅凭查询为空无法判定未执行。C3 之前需明确请求未送达、处理中、已生效、明确拒绝如何区分：正向结果复用已有记录；未确认保持可读核对，拒绝须有确定依据。不能把重复 POST、永久禁用或超时解锁当作替代。

## V2.6 集成复核：C2 未完成，C3 首轮未通过

下方首轮记录的文件数、范围与残留仅描述当时的桌面候选。后续集成已恢复引用搜索、分支列表及同一登录状态下的必要读取反馈，收紧执行详情和拒绝原因的原文展示，移除分叉结果未知时会写入的核对和另建入口。分叉还需复验，不能用入口删除代替只读恢复验证。

| 未通过路径 | 源码证据 | 解除条件 |
| --- | --- | --- |
| 恢复原轮或暂停队列 | features/thread/resume-command.ts 的 requestResume 捕获异常后只留 failure；再次调用生成新 commandId | 丢失回执时保留原线程、目标与命令身份；核对前重复点击不产生新写入，核对原轮不派发暂停队列 |
| 中断成员 | components/workbench/managed-conversation.tsx 中断时生成 requestKey；features/thread/delegation-member.tsx 等待结束释放忙态 | 按成员和原运行隔离未确认请求；断线、切换成员、迟到响应均不能重发或解除其他成员的限制 |

路径相对 apps/desktop/src。以上是静态可达风险，尚未实测重复执行。下一步先用延迟回包和断线核实 Host 读回能力；后续按 V2.7 的 C2a 单独处理这两处依赖，首轮结论仍为未通过。不得用永久锁定、关闭即清除或写入式查询替代。其余清单未判定项仍需逐项复核，C3 未放行。

## 首轮桌面候选记录（历史快照）

基线：`bed38f9e5`（共享树 `wl/20270101-37fe35`，未提交、未改测试、未委派、未启动 B1/B2）。
范围：仅写入 `apps/desktop`（34 个文件，+100 / -206 行）及本文档；未触碰 `apps/server` 或其他包。
判据：[当前计划，首轮依据 V2.6](PLAN.md) · [C1 桌面清单](desktop-inventory.md) · [工作项](../../work/unified-feedback.md)。

原则：只做减法，禁止无意义占位空壳，不提前添加新 UI、新逻辑或隐藏代删；保留安全检查、未知回执、草稿、真实读取失败与已合规恢复入口。无法在不破坏约束或引入新逻辑的前提下删除的项均标为阻碍/残留，暂缺反馈逐项登记，不视为已修复。

## 一、已执行删除与复核修复证据

| 组别 | 文件与符号 | 实际删除/修复 | 保留项与状态核验 | 验证/残留 |
| --- | --- | --- | --- | --- |
| T02 | `src/features/thread/thread-index.ts`、`src/features/thread/draft-store.ts` | 删除 `reclaimKeys`、`lastImmediateReclaim`、定时调用 `reconcilePromotedDrafts` 的 `useEffect`、未使用的 `useDraftStore` 导入；删除 `reconcilePromotedDrafts` 导出与 `promoteDraft` 的 `source: "user" \| "reconcile"` 自动分支 | 已核查不丢草稿：① `draft` 保留在 `workloom:draft-sessions:v1` 持久化存储中（`phase: "editing"` + `pending: LaunchThreadBody`）；② `draftHasUserContent` 因 `!!draft.pending` 为真，侧栏 `visibleDrafts` 仍可见并显示 `pending` 徽标；③ `reusableDraft` 要求 `!draft.pending`，不会被空草稿覆盖复用；④ `workbench-shell.tsx` `leaveConversation` 跳过含 `pending` 的 `reservedThreadId`；⑤ 打开后 `Threads.tsx` 仍走 `recoveryId` 分支，展示 `inputUnknown`、`InspectionAction`（只读 `inputCheck`）、冻结载荷、显式 `inputReplay` 及 `LeaveRecovery`；仅在 `finalizePromotion` 收到匹配回执或用户显式放弃时移除 | `rg reconcilePromotedDrafts` 0 命中；只读核对待 B1/B3 |
| T03 | `src/features/thread/use-conversation-controller.ts` | 删除仅凭当前 `provider.auth.status === "authenticated"` 就剥离原 `ModelUnavailable/unauthenticated` 拒绝详情的跨实例弱化分支（`failure = recordedFailure`） | 保留原拒绝记录、`providers.list` 只读失效刷新、参数与权限阻断 | 跨实例切换不再掩盖原拒绝；回原实例登录入口待 B1/B3 |
| T06 | `src/features/thread/use-conversation-controller.ts`（`cancelEdit`） | 删除释放附件异常时 `setNotice({ id, text: String(error) })` 裸异常直出 | 保留 `releaseAttachment` 尽力释放（`.catch(() => undefined)`）与 `setQueueEdit(id)`；不宣称附件已删除，原排队项仍在 Host | 释放失败暂缺提示（待 B4 F）；`busy` 未含失败项保护见阻碍 |
| T07 | `src/features/thread/composer.tsx` | 移除提示栏对 `\|\| visibleReadFailure` 和 `\|\| t("targetUnavailable")` 的兜底触发，改为仅在 `bannerReasons.length > 0` 时展示 | 保留 `composer-target-validation.ts` 中 `needsCheck`（文件/技能/引用）未验证时的阻断与重试按钮 | 无依赖纯文字不再误报技能/命令/引用失败；`composer-target-validation.ts` 完整拆分及 `files.error.message` 见阻碍 |
| T10 | `src/features/thread/Threads.tsx`、`thread-failure-message.tsx`、`thread-failure.ts`、`src/i18n/errors-resources.ts` | 删除首发/续发明确拒绝处的重复动作摘要、突出 `InspectionAction` 核对按钮及嵌套 `<details>`（直出 `message`）；删除 `ThreadFailureMessage` 中 `<details><pre>`；`formatApiFailure` 删除 ` (${code})`；`formatThreadFailure` 删除 `withCodeReason`/`withCode` 及无码时裸 `detail` 回落；删除 `errors-resources.ts` 中英文 `withCodeReason`/`withCode` | 保留拒绝事实、引用定位、草稿、`inspection === "unavailable"` 限制、已知错误码本地化翻译 | `rg withCodeReason\|withCode\b` 0 命中；`formatApiFailure` 未知码回落 `message` 见残留 |
| T17 | `src/features/thread/conversation-stream.tsx`、`src/i18n/workbench-resources.ts` | 删除 `entry.message === "Local history unavailable" ? t("archiveGap") : entry.message` 英文字符串推断及 `entry.message` 原文插值；`historyUnavailable` 中英文移除 `{{message}}`；删除已无引用的中英文 `archiveGap` | 保留 `entry.status === "unavailable"` 真实不可用提示（不伪装空列表）、导入、分叉来源和冲突计数 | `rg "Local history unavailable\|archiveGap"` 0 命中；空/失败/缺口/冲突四分流依赖 Host B1 |
| T21 | `src/components/workbench/managed-conversation.tsx` | 移除 `refreshDelegations`、`cancel`、`retryAccess`、`onQueueAction` 向公共顶层 `actionError` 的写入；收窄 `failure` 状态仅为 `{ childThreadId; commandId; message } \| null`（修复 `failure && failure.childThreadId === member` 收窄）。复核修复：① 将 `useEffect` 内吞错的 `void refreshDelegations(...).catch(() => undefined)` 改为复用 `stream.retryDelegations()`，使 403 撤权与读错真实进入 `stream.delegationError`/撤权分支；② 为 `cancel(id)` 补回 `catch`（防 `void onCancelMember(cancelId)` / `onCancel(task.id)` 未捕获拒绝）并在 `finally` 执行只读 `setRevision` 重读 Host 真实状态，不宣称已取消 | 核验 `onQueueAction` 失败仍 `return false`，`member-follow-up-pane.tsx` 不清 `queueEdit`；`retryAccess` 失败不清除 `restricted`、`memberDetail` 失败不误恢复成员；保留 `cancelling` 防重、`canManage`、撤权 Banner 与只读读错 Banner | 取消成员、队列操作失败暂缺局部提示（待 B4 C/G，非已修复） |
| T22 | `src/components/workbench/managed-conversation.tsx`、`src/features/thread/delegation-member.tsx` | 移除 `onInterrupt` 向公共横幅写入；`handleInterrupt` 删除 `outcome.message ??` 裸消息直出，回落 `t("delegationInterruptUnknown")` | 核验 `onInterrupt` 失败仍 `return undefined`，`delegation-member.tsx` 早退不设置 `interruptNote`，不宣称中断或写者退出；保留 `expectedRunId` 与四类 outcome 分判 | `onInterrupt` 失败暂缺提示；每次生成新 `requestKey` 见阻碍 |
| T23 | `src/components/workbench/managed-conversation.tsx` | 移除 `onFollowUp` 冲突时写入公共 `actionError` 的 `setFailure(t("sendCommandConflict"))` | 核验冲突与 `catch` 均 `return false`，`member-follow-up-pane.tsx` 保留 `attempts.current` 与草稿；`catch` 仍写按 `childThreadId + commandId` 归属的 `sendFailure` 并保留 `InspectionAction` 回查入口 | 续发冲突暂缺局部提示（待 B4 C/F/G）；`attempts` 仅内存态见阻碍 |
| T24 | `src/features/thread/proposal-card.tsx` | 删除 `describeError` 中 `error.errorInfo.message \|\|` 裸消息直出，回落 `t("proposalResponseFailed")` | 保留版本冲突/已确认/策略阻断/待确认请求分流、请求键与刷新 | 未知提交结果与常规失败区分依赖 B1/B4 |
| T25 | `src/features/thread/thread-failure.ts`、`src/features/thread/conversation-stream.tsx` | 复核修复：移除无差别的 `tErr("codeExecutionFailed")` 覆盖；在 `thread-failure.ts` 新增并复用现有 `resolveErrorCodeKey` 的 `formatKnownErrorCode({ code, params }, t)`，失败回合展示已知安全本地化原因（如 `WorktreeUnavailable` 子原因、`ModelUnavailable/unauthenticated`、`PolicyNotAllowed`、`DirtyWorkingTree` 等），仅无映射码时回落 `codeExecutionFailed`，不透传裸 `run.error.message` | 保留回合失败状态标识、尝试/工具/任务独立记录及折叠详情 | 未知/未映射错误码细因依赖 Host B1 |
| T28 | `src/components/workbench/thread-sidebar.tsx`、`src/features/thread/transcript-reader.tsx`、`src/i18n/thread-controls.ts` | 删除侧栏全局 `forkError` 状态与顶部横幅；删除转录区一次性 `forkError` 状态与独立横幅；复核删除已无引用的中英文 `forkFailed` | 核验 `thread-sidebar.tsx` 失败/未知/拒绝均不删 `forkTargets`、不打开/不种子化新线程；`transcript-reader.tsx` `catch`/`unknown` 仍置 `unconfirmed` 走 `pendingForks`（保留 `checkFork` 同目标核对与 `anotherFork`） | 侧栏分叉及转录 `unsupported`/`incomplete` 暂缺提示（待 B4 C/G） |
| T29 | `src/components/workbench/archive-failure-dialog.tsx` | 删除未知归档弹窗 `details={raw}` | 保留 #842 原目标、`WorkspaceBusy`/`ThreadBusyCannotArchive` 分流、查看任务与刷新列表 | 未知归档脱敏诊断依赖 B1/B2/B4 |
| T30 | `src/components/workbench/workbench-shell.tsx`、`src/components/workbench/thread-sidebar.tsx` | 删除主区顶栏与侧栏抽屉顶部针对非归档 `lifecycleErrors`（`settle`/`unsettle`/`restore`/`delete`）的常驻 Banner | 保留 `ArchiveFailureDialog`、`settlingIds` 防重、撤销通知与重命名弹窗校验 | 非归档生命周期写失败暂缺局部反馈（待 B4 C/F/G） |
| T32 | `src/features/thread/git-ref-verification-action.tsx`、`src/i18n/run-review-resources.ts` | 删除 `formatVerificationError` 中 `error.errorInfo.message \|\| error.errorInfo.code \|\| HTTP ...` 与 `error.message`/`String(error)` 拼接；`gitRefVerifyFailed` 中英文移除 `{{message}}` | 保留预览、409 重预览并再确认、403/404 与 `git_ref_local_target_required`/`WorktreeUnavailable` 分流 | 核实写回未知与只读预览区分依赖 B1/B4 |
| D01 | `electron/main.mts` | `askRetry` 仅在 `reason === "HOST_BUSY"` 时传入固定双语说明，不再直传裸 `reason`；`cancelId` 由 `1` 改为 `-1`，避免 Esc/关闭触发 `finish()` 退出应用 | 保留健康/身份校验、缺 Git 提示、显式「重试」「退出」按钮 | Linux/macOS 原生窗口关闭与 Esc 返回值待桌面实测（U3） |
| D03 | `src/components/workbench/workbench-settings.tsx`、`settings-focus.tsx`、`settings-system-section.tsx` | 删除 `WorkbenchSettings` 初读失败弹窗 `details={raw}` 及 `readDiagnosticError` 导入；停止向 `SettingsDiagnosticBanner` 传入 `errorDetail`；删除 `settings-system-section.tsx` 顶层裸 `diagnostic.errorDetail` 段落及损坏行 `diagnostic.errorDetail ??` | 保留 `corrupt` 判定、`filePath`、重载与覆盖默认值确认；`settings-primitives.tsx` 与 `settings-types.ts` 保留 `errorDetail` 可选字段以免破坏未改动的 Story | 诊断详情需 B2 脱敏窗接入后再补 |
| D09 | `src/features/thread/use-workspace-branches.ts` | `branchControl.error` 不再合并 `checkout.error`、`overview.error`、`slots.error`，仅反映 `branches.error`；`onRetry` 移除 `checkout.reset()`，仅执行只读 `refresh()` | 保留 `overview`/`slots` 各自返回供会话控制器判定、分支名称校验与隔离选项 | `checkout`（切换/创建分支）失败暂缺独立反馈（待 B1/B4 C/F/G） |
| D13 | `src/components/workbench/crew-modal.tsx`、`execution-preset-editor.tsx`、`src/i18n/execution-preset-resources.ts` | 删除目录/详情失败处裸 `catalogError` 与 `error.message` 插值；`crewCatalogError` 中英文移除 `{{message}}`；复核移除 `crew-modal.tsx` 两处 `void error;` 占位（改用无参 `catch` / `.catch(() => ...)`） | 保留 `catalogStatus`、错误 Banner 与重试按钮 | 目录细因待 B1 |
| D17 | `src/features/inspector/diff-review.tsx` | `useDiffPatches`、`result.isError` 提示与 `DiffTabView` `errorMessage` 均不再直出 `error.message`，统一回落 `t("diffUnavailable")` | 保留作用域匹配、刷新保旧（离线）与局部重试 | 差异读取细因待 B4 B |
| D18 | `src/features/thread/mermaid-diagram.tsx`、`rich-code-previews.tsx`、`src/i18n/thread-controls.ts` | 删除 `String(cause)` 直出，改传 `error: true`；`MermaidCodeBlock` 兼容 `error?: string \| boolean`（不改动 Story）；`streamMermaidFallback` 中英文移除 `{{reason}}` | 保留源码退回与沙箱静态预览 | 已去除异常文本泄露 |
| D21 | `src/components/workbench/thread-sidebar.tsx`、`settings-system-section.tsx`、`settings-workspace-section.tsx` | 删除侧栏顶部 `copyError` 状态与横幅、系统设置顶部 `copyFailed` 横幅、工作区项目页顶部 `copyFailed` 横幅；复核修复 `settings-system-section.tsx` 复制失败时清除陈旧 `copiedId`（防二次复制失败仍显示已复制） | 核验 `settings-workspace-section.tsx` 失败已执行 `setCopiedPath(null)`；`thread-sidebar.tsx` 无伪成功状态 | 复制失败暂缺就地 Toast 短提示（待 B4 H） |
| D22 | `src/api/error-message.ts`、`src/components/workbench/diagnostic-error.tsx` | `readDiagnosticError` 删除 `raw` 返回字段，仅保留 `{ code }`；`DiagnosticError` 删除 `<details><pre>{raw}</pre>` 及复制按钮/状态 | 保留 `code` 读取、内部错误文案映射与 `action-dialogs.tsx` 合规壳（#831） | `rg details=\{raw\}|\.raw\b` 仅剩 `send-draft.ts:64` 无关字段 `input.submitted?.raw` |

## 二、空壳占位与双语资源核销

- 占位清理：已移除 `conversation-stream.tsx` 多处 `void i18n` / `void tErr` 及 `crew-modal.tsx` 两处 `void error;`。`git diff -- apps/desktop | rg -n "^\+.*void "` 仅剩 3 处合法忽略返回 Promise 的调用（`copyThreadReference`、`releaseAttachment`、`refresh`）。
- 双语清理：已删除中英文 `withCodeReason`、`withCode`（`errors-resources.ts`）、`archiveGap`（`workbench-resources.ts`）、`forkFailed`（`thread-controls.ts`）；已移除 `historyUnavailable`、`crewCatalogError`、`gitRefVerifyFailed`、`streamMermaidFallback` 中的裸异常插值占位符。
- 保留待 C3 最终核销键：`details`/`copy`（`errors-resources.ts`）、`targetUnavailable`（仍由 `composer-target-validation.ts:113` 引用）、`commandFailed`/`attCopyFailed`/`delegationInterruptUnknown`/`archiveError`/`jobsActionError`/`saveUnknown`/`transferChanged`/`boardFailed`（均仍有生产调用方）。

## 三、未安全删除项、阻碍与明确残留（均待 B1–B4 处理，非已修复）

| 组别 | 文件与位置 | 未删原因 / 具体阻碍 | 后续阶段 |
| --- | --- | --- | --- |
| T07 | `src/features/thread/composer-target-validation.ts:110-113` | 删除 `readFailureReasons` 会使 `target.reasons` 为空，解锁未核实文件/技能/引用的提交（违反 D4 与 C2 安全停止条件） | B1/B3 |
| T07 | `src/features/thread/composer.tsx:629`、`member-follow-up-pane.tsx:307` | `fileState.message` 直传 `files.error.message`；当前无专用安全文案键 | B3/B4 F |
| T06 | `src/features/thread/use-conversation-controller.ts` / `use-attachment-input.ts` | 附件失败项留托盘时 `busy` 阻断缺失属功能缺口 | B4 F |
| T09 | `src/features/thread/composer-command-dispatch.ts` | 远端斜杠命令清稿时机与失败细因依赖命令副作用契约 | B1/B4 F/C/G |
| T10/D22 | `src/features/thread/thread-failure.ts:106` | `formatApiFailure` 在未知码下仍回落 `error.errorInfo.message`（覆盖重命名、项目弹窗、分支、成员读错等） | B1/B4 |
| T11/T12/T13/T15/T16 | `use-conversation-controller.ts`、`queue-actions.ts`、`resume-command.ts`、`use-turn-retry.ts` | 多命令分流与未知/拒绝区分依赖 B1 稳定阶段与原因；直接删除会导致恢复入口消失或误解锁重发 | B1/B4 C/D/F/G |
| T14 | `src/features/thread/runtime-request-card.tsx` | 非托管 `RuntimeRequestCard` 分支 `catch` 仍同时置 `unconfirmed` 并重抛；需核实独立可达性（U3） | B4 C/B / U3 |
| T18 | `src/features/thread/Threads.tsx`、`use-thread-stream.ts`、`conversation-read-feedback.tsx` | 同源断线/项目读错去重依赖跨区域共享故障身份（D3） | B4 B/E |
| T19 | `src/components/workbench/configuration-source.tsx`、`use-conversation-controller.ts`（`olderPrompts`） | 失败与空结果区分属事实语义修复 | B4 B |
| T20 | `src/components/workbench/managed-conversation.tsx`（`retryAccess`） | `.catch(() => null)` 跳过失败成员需逐成员失败态展示（安全上未误恢复受限成员） | B4 B / U2 |
| T22 | `src/components/workbench/managed-conversation.tsx`（`onInterrupt`） | `requestKey: crypto.randomUUID()` 为协议必填；未知回执下复用原键需新增状态机 | B1/B4 C/D/G |
| T23 | `src/components/workbench/member-follow-up-pane.tsx` | 旧版仅内存态；本次已由持久化未决编号与受理读取替代 | B1/B4 C/F/G |
| T26 | `src/features/thread/run-inspection.tsx:61` | 拒绝原因除 `Runtime:ModelUnavailable` 外仍显示 `<code>{refusal.reason}</code>` | B1/B4 B/C/D |
| T27 | `src/features/thread/thread-rewind.tsx` | 预览失败/阻断/写回异常共用 `rewindBlocked` | B1/B4 B/C/G |
| D02/D04–D08/D10–D12/D14–D16/D19/D20 | 各独立模块 | 涉及跨端契约、新 Toast/Dialog 或避免丢失唯一错误信号（含 D05 `useProviderLogin` 防孤儿取消、D10 `meta?.failure?.message` 来源 Host、D19 弹窗内 `jobsActionError`、D20 `openExternal`/`revealFile` 与 D21 其余忽略拒绝的剪贴板调用） | B1/B2/B4 |
| 暂缺反馈汇总 | T06、T21、T22、T23（冲突）、T28（侧栏及 `unsupported`/`incomplete`）、T30（非归档）、D09（`checkout`）、D21（复制失败 Toast） | 清理阶段已移除不合规顶栏/全球横幅/裸异常，保留状态不变量且未造假成功，但失败提示暂缺，不可视为已修复 | B4 |

## 四、C3 验证证据与缺口

- 类型检查：`pnpm --filter desktop run typecheck`（`tsc --build`）退出码 `0`（0 错误）。
- 残留与双语核查：`rg -n "archiveGap|forkFailed|withCodeReason|withCode\b|reconcilePromotedDrafts|Local history unavailable|cancelId: 1|details=\{raw\}" apps/desktop/src apps/desktop/electron --glob '!**/stories/**'` 输出 `CLEAN: 0 matches`。
- 空壳占位核查：`git diff -- apps/desktop | rg -n "^\+.*void "` 仅 3 处合法忽略返回 Promise 的调用，无 `void error`/`void i18n`/`void tErr`。
- 差量范围：`git diff --stat -- apps/desktop` 仅涉及 `apps/desktop` 内 34 个生产源码与 i18n 文件（+100 / -206 行），无测试文件修改、无提交、无 `apps/desktop` 外写入（共享树 `apps/server` 并行改动未触碰）。
- 未覆盖范围：未运行桌面端到端、Storybook 与原生窗口 X/Esc 实测；未完成 U1（163 条原表比对）、U2（T20–23 / T02 / T10–12 注入运行验证）、U3（非托管卡与原生行为确认）；因上述阻碍项与 Host B1 依赖未完，本文件为 C3 证据交接，不能单独宣告 C3 全应用清零。
