# 录屏可审查性与当前证据：业务通过之后仍要检查什么

本文承接Route B录屏质量与证据回写经验，当前验收要求由[测试标准](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md)和具体功能卡维护。原始run、视频和执行结果保留原位置；本文维护误判原因、有效处理与适用范围。

## 800×450视频生成成功，人工审查仍看不完整

[2026-05-29价格链录屏复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-29-route-b-priced-order-recording-viewport-and-evidence-quality.md)记录Journey 1 API run-wt1-2026-05-28T06-57-59-834Z及Route B run-wt1-2026-05-28T07-02-17-335Z均通过，价格快照与PaymentAmount(28)=Sum(LineAmount)(28)有记录。但原视频800×450，人工只看到左上区域；业务字段与文件存在不能证明画面完整。

原scenario局部viewport为800×450，同类Goods、Org、Tenant、SKU场景使用1280×720。修复对齐1280×720并重录，run-wt1-2026-05-28T08-11-27-841Z gate passed，视频9048768字节、1280×720、16:9，留首帧及30秒帧。原调查将窄屏布局与裁切关联，未独立区分布局响应和录制尺寸的贡献；有效经验是同时核对viewport、视频编码尺寸及实际可见区域。

修复后summary记录skuId=3a217fd3-7667-6085-05b3-3ee2d2ce6928、priceFactId=3a217fd3-774f-2734-9907-b67d5c62b37b、priceSnapshotVersion=1，unitAmount/lineAmount/paymentAmount均28、currency=CNY，tenantOrderFlow和sellabilityAudit passed、timelineVisible=true。这些字段说明该run价格链，不能替代抽帧或其他订单金额场景。

原方案选择后台桌面尺寸，窄屏/mobile lane仍按其明确验收目标录制；1280×720不扩为全部产品通用尺寸。首帧确认加载可读，中段帧检查业务画面，关键步骤仍需对应帧或连续观看。新分辨率与文件大小单独不足以证明所有步骤可见；本轮未取得原图像，视觉判断沿原人工记录引用。

## Plan要求新增文件时，先检查它是否已经存在

[2026-05-14 Plan 05复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-14-route-b-plan05-evidence-governance.md)的计划写“补齐recipe-management.real.spec.ts”，执行时workspace已有该spec。原处理改为核对真实API覆盖、复跑当前版本、回写卡片，避免重复创建或重写已有成果。计划的目标继续保持，实际动作由当前实现和证据缺口决定。

Recipe run-wt2-2026-05-13T05-15-04-335Z通过，03卡记录真实API、09卡记录delete cleanup/exit、06卡关联当前状态。Route B run-wt2-2026-05-13T05-26-50-014Z记录gate passed、两报告missingServices=[]、summary schemaVersion=2及视频/帧目录。原check、unit、build、doc-map、diff退出均0；这些原结果不成为当前工作树已验证声明。

## 当前结论、历史事件与依赖风险各有位置

两篇共同暴露任务卡顶部passed与附近旧blocked/pending混读。原修复把当前状态、当前run/产物置前，历史表留后；只追加最新passed不足以解决阅读歧义。录屏重录后同步实际使用它的Story、功能卡和Plan execution result，避免可变demo.webm配旧run metadata。

Plan 05将NuGet漏洞/依赖warning写入17卡，以package、severity、project、owner、status、action跟进，Route B gate与build退出独立记录。0 error不消除依赖风险；有warning也不自动推翻已覆盖业务断言。原治理项的升级完成状态仍由原owner维护，本文不将登记风险计为风险解决。

## 直接关联Plan中的取舍：先隔离价格链，再保持录屏连续性

[5月28日价格录屏Plan](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/refs/2026-05-28-route-b-priced-order-recording/plan.md)选择先跑Journey 1 API，再录Route B，理由是把D3→D4价格链失败与浏览器/画面失败分开。它保留既有lane结构，将价格证据放进Journey helper和summary；只有产品明确要求可见SKU价格页时才增加顶层lane，避免为取证重构整个录屏框架。

该Plan将三条独立读回作为价格证明：current-price返回200且skuId/priceFactId/amount/currency对应发布值；OrderCreatedFact.ItemsJson存在、可解析、非空且保存SKU/价格事实/币种及lineAmount=unitAmount×quantity；PaymentAmount>0且等于订单行金额总和。发布成功、订单成功、付款金额非零各自不足以证明完整快照来源。这里保留的是该任务断言设计理由，现行价格规则仍由正式订单/Product契约维护。

Plan还记录早期run-wt1-2026-05-28T05-54-12-067Z的订单500：Order缺ProductHttpApiClientModule、项目引用和RemoteServices__Product__BaseUrl，导致动态HTTP价格查询不可用；原修复补模块及服务地址配置。文末仍标Current Run Status failed，顶部及完成清单则指向06:57 API和08:11录屏成功，这是同文历史标题残留，不能把两者合成一个run结论。原步骤和状态原样保留，通过本文提示按run时间读取。

[Plan 05完整记录](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/archive/2026-05-11-route-b-full-chain-demo-console/05-final-completion-and-recording-plan.md)进一步显示多轮演变：早期03:52、05:26；06:23使用注入式Host/Tenant上下文；顶部最终指07:40并保留Goods availability仅列表态证据的concern。5月14日真实UI登录属于[后续登录证据修订](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/lessons/testing-evidence/2026-10-18-login-recording-and-anonymous-contract.md)。复盘引用05:26有其事件范围，无法覆盖Plan后续版本。

Plan 05另保留Goods delete/archive/retire专用契约增强缺口，当前记录仅稳定Goods退出边界与Recipe删除清理；依赖升级须独立明确授权。其长期取舍是Unknown有证据才升级、按对象保留退出路径范围、将依赖风险登记与升级执行分开。状态表、负责人、批准、命令与key IDs继续留原Plan，本文只维护这些理由和阅读边界。

## 门店首跳空白：reload恢复仍保留失败结论

[05/25门店SPA首跳复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-25-organization-store-recording-spa-first-navigation-blank-page.md)记录从组织节点进入/organization/store并携带storeCode/nodeId/tenantId/storeName后，URL、菜单、面包屑和tab均更新，StoreWorkspace、表格与记录仍不可见。早期helper自动reload后显示正常，将首跳缺陷掩盖成通过；因此录屏必须区分用户首次路径与诊断恢复路径。

四轮原证据依次为05/21 16:06:58.293三个可见性false；17:03:58.859 recoveredByReload=true且reload后API 200；05/23 01:28:44.922首跳false、reload后true但status=failed；01:43:22.408首跳直接成功、recoveredByReload=false、afterReloadSnapshot=null并gate passed。完整runId均以run-wt2-2026-开头并见原文；不能把中间reload成功轮当作最终修复轮。

资源200、reload后同URL数据成功、首跳业务testid计数0而reload后为1，将排查收敛至router-view/layout Transition/KeepAlive及wrapper组合。原修复在共享layout支持route.meta.keepAlive/transition关闭，非KeepAlive仍用transformComponent保持命名；OrganizationStore直接加载store/index.vue，fullPathKey、keepAlive、transition均false，并补路由契约测试。这是组合路径修复，原文未分别隔离各开关贡献，经验不推广为所有页面禁用缓存或动画。

helper新增console/pageerror/requestfailed/关键response与before/after/final快照；recoveredByReload=true时missing包含firstNavigationRendered并判失败。reload作为诊断对照保留，验收仍检查首次进入的workspace、table和record。预防共享导航测试同时核对shell更新与业务挂载；恢复时保留首次失败快照，修改已定位层后沿原点击路径复验，避免以直接URL加载替代首跳。

最终原报告run-wt2-2026-05-23T01-43-22-408Z的视频为VP8、1280×720、25fps、约41.56秒、2687705字节，failedRequests/pageErrors均空，并记录定向测试、typecheck、check/unit/build及strict gate通过。该证据范围为原门店路径，视频参数无法单独证明内容。当前未查看原截图/视频或执行浏览器复验，保留历史报告身份与缺失的视觉复核。

## 付款详情长页面：全页截图不能证明视频阅读路径

[06/04 Touch联动录屏复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-06-04-touch-order-backoffice-linkage-recording-scroll-evidence-quality.md)记录真实API创建source order/payment attempt，后台按orderId/paymentAttemptId/correlationId查回同笔订单，gate已通过；人工仍发现30秒附近付款详情停留及滚动过短。原helper仅waitForURL、固定dwell和fullPage截图，完整PNG与正常视口视频承担不同证据责任。

前轮manual-context已解决两个hash视频与随机命名，仍未解决内容可读性。原修复增加wheelForOrderOpsRecording、keepSectionInRecordingViewport、scrollPaymentLifecycleDetailForRecording，按顶部摘要→支付时间线→字段流转分段滚动停留。该改动针对长页面的阅读路径，不能将延长视频本身当作验收。

原run-wt1-2026-06-03T09-29-29-162Z视频1440×900、37.4秒、25fps，付款步骤10409ms；重录run-wt1-2026-06-03T11-25-30-707Z保持分辨率和帧率，视频49.4秒、步骤20983ms，gate passed。原文把debug-new-24s.png标为top frame，但观察段说明24秒仍在订单详情准备跳转，28秒才是付款页顶部，32秒为支付时间线。应按实际帧内容确定覆盖，不能沿文件标签声称24秒已验证付款摘要。

原记录报告check通过、testid 772且0重复、doc-map147路径；GitNexus low risk同时说明新untracked helper未被索引，另以文本引用核对Task Card 21调用面。索引遗漏限定该风险结论范围，不能推广为完整影响分析。Task Card顶部回写新run、metadata与step timing，旧视频路径继续固定，因此新旧版本以关联工件区分。

恢复此类质量缺口时保留原业务证据，按人工发现的具体缺段修改录制动作，再取得新run、正常视口画面与关键帧。元数据、全页PNG和可读操作过程分别报告；全局reporter视频是否关闭按该manual-context目标决定，不能扩为所有测试禁录规则。本轮未收到原帧或视频，以上画面观察均引用原文，当前视觉验收待恢复原件。

## 组织录屏超时：可选读数耗尽预算，拆段仍需修根因

[05/20组织录屏超时复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-20-organization-org-management-recording-timeout-and-split-video.md)记录单测试覆盖租户准备、session restore、Tenant CRUD、Store Entry、Host Viewer及cleanup。run-wt2-2026-05-20T07-19-12-864Z在1500000ms超时，栈落showOrgRecordingStep；拆段后09:18:24.968仍约20分钟超时，09:43:28.488仍约25分钟。拆分视频改善定位，未独自消除等待。

已完成City/Area/Store创建编辑及截图后，helper读取可选org-node-write-guard-reason。权限seed修复后guard自然缺席，innerText().catch(...)仍先耗尽等待预算；catch只处理等待后的失败。原修复给可选读取显式1000ms并缺席返回空串。该处理仅适用于真正可选的诊断字段，核心业务节点和权限断言不得照搬为空即继续。

原方案用两个serial tests：Part 1 Tenant Org Operations写recording-state.json，Part 2复用租户/门店/节点执行Store Entry与Host Viewer；各自产出summary及命名视频，并调整publishVideoEvidence及runner测试。原最终run-wt2-2026-05-20T10-39-48-114Z约6分钟gate passed，两段产物生成，check、runner定向和unit报告通过。后续[门店首跳案例](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-25-organization-store-recording-spa-first-navigation-blank-page.md)又揭露reload掩盖缺陷，因此本轮passed不证明后续加强的首跳条件已满足。

排障将gate编排耗时、动态租户四段readiness（Identity登录、application configuration、Organization权限、Organization租户）和录制步骤分别计时。先查最后成功业务动作、lane summary、state和等待locator，再定位超时；避免只提高测试上限或反复修栈顶显示步骤。长链路按可理解用户阶段拆段，仍保留跨段输入与失败状态，不能跳过准备或丢失cleanup责任。

原文P0/P1/P2清单中的统一optional helper、全步骤telemetry、类型化artifact配置、状态schema version及兼容校验属于后续建议；修复动作仅证明原案例的短等待与拆段实现，未提供所有建议落地证据。预防检查真实可选性和预算、每段产物及跨段状态完整性；状态损坏时由原录屏任务恢复，不能以旧state接续另一个run。本轮未执行录屏或重新计时。

## 录屏模块化：结构检查、lifecycle测试与新录屏分别验收

[05/25模块化验证复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-25-recording-spec-modularization-test-verification-boundary.md)将thin spec、scenario runner、domain lanes与summary拆分后的结论分层：check/unit、runner定向及doc-map通过，支持结构和已测lifecycle；Goods有run-wt2-2026-05-17T04-28-02-562Z通过记录，Route B fresh recording当时仍待生成。Goods成功不能代替Route B链路，也不能用文件行数下降声明视频已正常。

原runner测试覆盖lane顺序、summary callback、failure cleanup、manual-context、playwright-report及video publish。恢复失败需先读gate阶段：dependency/bootstrap阻塞指向运行前提；进入critical-e2e后需区分业务、数据及helper；执行成功但video/metadata缺失再查发布。每层保留原错误及run绑定，避免用旧demo.webm补新运行缺件。原复盘的运行命令属于历史版本，凭据示例未复制到本文。

直接关联[第二轮重构Plan](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/refs/2026-05-16-recording-spec-modularization/2026-05-17-complete-refactor-plan.md)仍标proposed execution plan，末尾ENG REVIEW CLEARED表示评审结论；未据此声明实现批准或全部执行完成。长期取舍为plain TypeScript组合：runner集中生命周期、证据路径、发布和cleanup，scenario持有业务顺序，domain持有动作及失败语义，spec只注册测试。理由是减少调用方知识和证据策略分散，并防止大spec仅换名成为大helper。

Plan排除DSL、class hierarchy、plugin registry和吞错兼容；journey-1-flow保留稳定Adapter，Route B保持schemaVersion=2。Goods先迁移以验证发布风险，拆domain前检查独立失败模式/变化频率/复用，DTO合并前要求至少两个模块实际共享。45/220/300等行数为分类soft cap，单一内聚职责允许例外，不能脱离证据机械切文件。

边界仍有待核差异：Phase 2模板授权要求非200失败，§7.1写非2xx失败；§4.5模式表称scenario拥有context，runner职责又要求创建和关闭owned context。本文保留这些差异，当前接口实现和业务owner应决定精确状态码与资源所有权。错误路径的共同要求是保留最初step失败，另记录cleanup失败，禁止发布旧视频或吞summary错误。临时barrel在迁移结束清理；步骤、执行批准、测试和handoff继续留Plan，父Plan的选择与后续演变见下段。


[05/16父Plan](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/refs/2026-05-16-recording-spec-modularization/plan.md)全文标active execution plan，选择SELECTIVE EXPANSION：架构范围覆盖backoffice-admin录屏子系统，第一批只迁Goods与Route B。原基线Route B 2116行、Goods1180行，journey helper2803行；先集中context/evidence/video/summary再抽auth、lane、domain，理由是优先控制视频路径与身份语义风险。它明确保持Task Card、dev-cli入口和历史证据，第一轮不拆journey helper；通用验收helper合并需至少两个非录屏消费者，避免将录制专用动作提前扩成通用框架。

父Plan已提出可执行runRecordingScenario目标，第二轮却记录第一轮仅完成基础抽取、scenario仍为shape，两个spec仍约337/459行、goods-actions约748行。这解释第二轮继续深化的原因：文件缩短尚未完成生命周期责任收敛，原目标并未因第一轮抽取而自动达成。父Plan示例先archive Host再进行Tenant lane，而后续Goods模板复盘要求Tenant派生完成后archive；示例只用于恢复设计过程，当前模板顺序采用真实任务契约与后续证据。本文保留演变，不按旧示例重排业务。

## 固定基线证据包：latest改变不改写原验收对象

[05/25证据固化复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-25-route-b-evidence-freeze-artifact-consistency.md)及[Plan 03](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/plans/archive/2026-05-11-route-b-full-chain-demo-console/03-route-b-evidence-freeze-plan.md)固定Route B run-wt2-2026-05-13T00-34-29-393Z；dev-cli latest已转向Plan 02 targeted run-wt2-2026-05-13T01-49-16-979Z。原处理用debug发现artifact set，继续检查指定baseline，避免将最新时间误当作本次证据身份。这里的freeze指该证据包整理，未赋予本文或派生manifest治理冻结效力。

原选择复用已有通过run进行一致性审计，无需为整理重跑业务或改spec。检查gate verdict、dependency和minimal-stack各自missingServices、summary schemaVersion=2及五组业务字段，再核对Task Card当前段落的run与correlationId。旧schema1、历史blocked和当前schema2同时存在时，关键词命中只作定位，必须读其版本和适用段落。

Plan执行结果记录commit 36c57dab00539fef515891dad525bed517abb437、结论DONE；视频2069877字节、85.440000秒、VP8、800×450、25fps，10张PNG均非零。该结果支持当时路径/字段/元数据一致性，不能单凭文件大小证明画面可读；后续800×450录屏质量案例也不应反向改写本次基线的历史检查结果。原Recipe Unknown/TODO、Host baseline深度、CRUD退出和依赖warning仍保留后续范围。

manifest仅保存路径、断言及key IDs，原运行JSON、视频和批准留原位。缺失时恢复指定run原件并标记具体缺口，不能用旧schema或后续视频拼齐；确需新跑则建立新证据版本。Plan执行步骤及状态继续原处维护，本轮未读取原二进制产物或运行其命令，历史DONE保持原证据包范围。

## Organization权限录屏：API fallback保留能力证据，也保留UI缺口

[05/25组织录屏闭环复盘](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-25-organization-org-management-recording-auth-tenant-permission-closure.md)记录05/18四轮推进：16:19:09.908 Host Viewer 401；16:43:47.622修复JWT后推进到保存按钮缺失；17:14:33.868 gate passed但cleanup partial；最终run-wt2-2026-05-18T17-22-14-249Z报告Tenant Ops、Store Entry、cleanup均passed。日期为发文与执行两层，不能按文件日期重新排列run。

Host请求携带Authorization且tenant header为空，符合Host模式；原token audience/scope包含OrganizationService，服务仍拒绝。原修复将Organization metadata/valid issuers解析对齐runtime，并重建镜像后消除401。Auth Server按名称找到新租户时，Organization仍报Tenant not found；原通过SaasTenantStore、SaasService连接及service defaults接线恢复业务服务解析。登录服务ready只能证明本层，动态租户在每个实际消费者中的可解析性需分别观察。

后续Tenant API已创建并读回City/Area/Store，UI却缺Organization.OrgNode.Update而隐藏保存按钮。原脚本硬等org-node-save-btn，将权限结果判成product-defect；修订为可见则UI更新，隐藏则记录updatePath=api-permission-fallback，再真实PUT与GET readback。该路径支持API更新能力及页面读取，UI更新操作仍未在隐藏按钮分支发生。复盘最终knownGaps=[]属于原summary的结论；若功能卡要求真实UI CRUD，应由验收owner确认fallback适用范围，不能用它消去UI操作证据缺口，也不能绕过服务端权限。

原修复另补Organization.OrgNode权限定义，并保证lane失败后仍执行cleanup、summary与video发布。父节点先删导致City→Area→Store清理受引用约束阻挡；改Store→Area→City后cleaned 3、failed 0。逆序成立于该创建列表依赖顺序，复杂图应按实际依赖处理，并限定本run拥有的数据；失败视频用于定位，保持失败状态和原始错误。

最终原报告列build、check、unit与strict gate通过，视频2910322字节，metadata及各lane JSON均绑定最终run。GitNexus旧记录同时给局部permission符号LOW和整个工作区high，说明风险范围不同；现行影响分析使用仓库CLI入口。本文未观看原视频，文件大小和passed标签仍不足以独立确认Host Viewer、Tenant UI及Store Entry画面完整。

恢复时分开读取JWT配置、业务服务tenant readiness、UI获权、真实API readback及cleanup结果，再对照功能卡要求的实际操作路径。原统一probe、共享fallback helper、schema version及独立权限seed契约均为后续建议，不能当作已交付能力。后续[超时与拆段案例](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/postmortems/2026-05-20-organization-org-management-recording-timeout-and-split-video.md)还记录权限seed改变可选guard状态；各阶段证据按各自run解释，避免沿用过时权限分支。

## 恢复与预防

发现视频不可审查时，先保留旧run和画面问题，定位场景配置，再重录并绑定新gate、summary、metadata、视频和帧；不能仅改卡片状态或复用旧视频。已有业务证据可继续按原版本引用，新的画面验收使用新产物。

交付分别回答gate执行结果、业务字段及行为、录屏可读性；未知项给具体缺证范围。回写当前消费者同时保留历史状态，长期经验只在本文更新。原Plan/Story/功能卡的执行步骤、批准和证据不搬入notes；两份直接关联Plan的长期理由已在上节承接，后续执行状态仍回原记录核对。原复盘中的凭据示例未复制，本轮没有重录或改动运行环境。
