---
milestone: M1.5
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/305
---

# 4A 用户旅程验收指引与计划

交付 [Agent 指引](../../.agents/skills/verify/USER-JOURNEYS.md)和[计划包](../plans/2026-12-12-4a-journey-guidance/PLAN.md)。范围包括 Phase 2 的本地 ui:inspect 宿主能力和 Phase 3 的日常交付试点，以及本轮反例涉及的根规则与五个技能交接。独立于 [#294](m1.5-guardrails-and-test-reshape.md)，不追加里程碑验收条件。

## 验收标准

- [x] 从 verify 运行手册可找到行为分层、界面执行和独立核验方法，人工签字与机器结果分列。
- [x] 计划说明四阶段依赖和退出条件。五个功能域共 23 条候选，三张主卡下四个场景分别有触发条件、反例及证据。
- [x] 相对链接可达，工作项可被本地 PM 识别。
- [x] 在同一工作台来源与实例下，记录两次独立浏览器配置的创建、销毁和重开读回；不预写偏好。
- [x] 区分原页面连接接收与客户端处理；没有逐帧处理证据时阻止迟到验收，记录原因。
- [x] 用 #255 历史变更核对 Feature 条款、旅程、主验证位置和原候选证据，明确未覆盖范围和人工状态。
- [x] 下一项适用的新变更从开发前选卡到同候选交付复核都有记录。历史追溯不计入这项验收。

## 执行步骤（Tasks）

- [x] 核对 M1.5、ADR 0012、行为索引和实际运行入口。
- [x] 编写指引与计划，并链接运行手册及计划索引。
- [x] 根据补跑分开记录副本恢复、独立盲测与迟到预检，补充 [Phase 2 技术方案](../plans/2026-12-12-4a-journey-guidance/design.md)。
- [x] 检查文档链接、编号及工作项，记录结果。
- [x] 扩展 scripts/ui-inspect 入口并在隔离 Host 上实查，保留 4A，按方案评审。
- [x] 对照当前 Host、Desktop 与原页采集器，完成 [Phase 2 B 专项设计](../plans/2026-12-12-4a-journey-guidance/phase2-b.md)和 B0–B3 验收计划。
- [x] 冻结 B，接入五个动词的旅程交接，用 #255 的偏好重启条款复核追溯链。
- [x] 用原轮遮挡、续发和设置追溯复核证据边界，同步根规则、五个动词与阶段状态。

## 验收证据

基线：milestone/m1.5 @ 3dfa28e6。文档核验与产品旅程实测分开记录。

- 2026-12-12：`pnpm run check:fast` 通过（conventions、skills:check、storyboards）。`pnpm pm:scan | pnpm pm:check` 通过，另有四条既有架构漂移警告，不涉及本工作项。
- 用仓库 linkProblems 检查七份变更文档，未发现失效链接。核对四个阶段、23 个唯一主编号。运行手册与计划索引均可进入对应正文。
- 已按评审拆分线程切换与停止场景，修订重启身份、缓存排除和工作目录读回要求。
- 第二轮修订：区分即时保存和无缓存恢复，核对只读权限。02A 在切入 B 时记录基线，02B 在确认取消时记录基线，另查输入是否误发。两场独立取证。
- 2026-12-12：[阶段一试跑及第三轮复核](../plans/2026-12-12-4a-journey-guidance/PLAN.md#阶段一试跑记录)。J-SET-01 两轮 PASS；J-WS-01、J-CONV-02B 各一次 PASS。J-CONV-02A 原 PASS 更正为 UNVERIFIED：后台新增、返回可见、草稿独立、无误发均已核实，悬浮卡遮挡使全程无串屏待补证。该轮结论保留。均为 HUMAN_PENDING。
- 本机证据：`.local/verification/3dfa28e6/` 下各目录的 `summary.md`。设置 `J-SET-01-U8BUEt`，工作树 `J-WS-01-NyASM8`，多线程录屏受阻 `J-CONV-02-CHnU4C`，恢复后 `J-CONV-02-0KkilD`（分别查看 `02A.mp4`、`02B.mp4` 和同轮时间线）。旧摘要首屏已更正，遮挡轮与补跑分列。
- 2026-12-12：首次多线程预检 BLOCKED，未发送；遮挡轮 02A 仍为 UNVERIFIED。新线程对补跑见 `.local/verification/3dfa28e6/J-CONV-02-yJO2Yx/summary.md`、`02A.mp4`、A 时间线与两线程快照。B 前台时 A 从 01 推进到 03，无遮挡、未见串屏，返回可见，草稿独立且未误发。该轮 PASS，四场均有 PASS，人工 HUMAN_PENDING。顶部导航绕开侧栏，未验证遮挡修复；切回短暂显示旧进度见[体验观察](../plans/2026-12-12-4a-journey-guidance/PLAN.md#体验观察待复核)。
- 2026-12-12：[第二批候选卡](../plans/2026-12-12-4a-journey-guidance/candidates.md)三卡已跑。[实测与追溯](../plans/2026-12-12-4a-journey-guidance/review.md)：续发、自动恢复、窄屏 PASS；手选画面遮挡且缺干净配置证明，J-CONV-01 整卡 UNVERIFIED；旧终态迟到缺原页接收顺序，UNVERIFIED。盲测首轮 BLOCKED，次轮找回乙但未停下甲。本轮 Provider 3+2=5 次，HUMAN_PENDING。#286 仅回顾映射，当时建议先补同页观测，后续顺序见 Phase 2 方案。
- 2026-12-12：终审后从当次活动补存 WS 重开、第二批实例与迁移、03 停止前状态、01 上下文、04 视口与三次设置读回。索引见 `.local/verification/3dfa28e6/INDEX.md`。两轮原始运行数据和六处渲染缓存移至 `.local/private-runtime/4a-journey-guidance/3dfa28e6/`，映射见 moves.json。
- 含复盘附录的文档复核：九份文档经 linkProblems 检查无失效链接或锚点，清单 23 行、23 个唯一主编号。check:fast（conventions、skills:check、storyboards）及本地 PM 检查通过，仍有上述四条既有警告。
- 2026-12-12：[后续补跑](../plans/2026-12-12-4a-journey-guidance/review.md)独立授权 5 次，实际发送 2 次。01 副本手选 PASS，整卡 UNVERIFIED；Maple 仅甲取消、乙成功并找回；03 迟到预检 BLOCKED，未发送。证据见本机 INDEX.md 的 D 节。人工 HUMAN_PENDING。阶段二为设计提案。

### Phase 2 本地实施

- 基线 3dfa28e6 加本地脚本差量。运行入口与边界见[运行手册](../../.agents/skills/verify/RUNBOOK.md)。证据根为 .local/verification/3dfa28e6/。
- Gemini High 初审要求修订。修订后以本节三份新记录为准，先前版本的输出不用于当前验收。
- journey-preflight-sTBGnB/summary.json：同一隔离实例 bc7414c7，两份独立空配置均正常关闭。均收到 sync.ready（throughSeq 13）及 live.snapshot，原问题和回答锚点可见，自动读回一致。该预检不含手选，正式验收另列。
- journey-preflight-Lu9cQy：错误实例在导航前拒绝，重开 NOT_RUN。journey-reopen-6DjzTa：已有线程不作为空白对话，拒绝时无截图。两轮均非零退出，transport 为 INCOMPLETE。空白实例参数与旅程不兼容的视口参数也在启动前拒绝。
- 原页 CDP 传输可用。B 缺应用回调处理记录和录像同钟依据，仍 BLOCKED。需客户端与浏览器宿主提供获准的分支诊断；不把网络帧计为应用证据。本轮新增 Provider 发送 0 次，人工 HUMAN_PENDING。

- [A 整卡验收](../plans/2026-12-12-4a-journey-guidance/review.md#首次对话整卡验收)：独立授权 1/1 次，J-CONV-01-6HbrmtGE 下 journey-preflight-D84taX 预检通过，journey-reopen-gxHQ8i 在发送前中止，journey-reopen-T9t7ET 五个检查点和同轮读回复核 PASS。人工 HUMAN_PENDING，B 仍 BLOCKED。

### Gemini High 复审后整改

- 显示检查只要求原问与最终回答进入会话滚动区，完整历史仍逐段比较。两次自动恢复中 B 缺失已有基线时拒绝通过；首答、手选缺少线程时禁止保存截图。
- 本机 journey-preflight-CpnWcz：Aster 隔离副本两次 visible 与 automaticMatch 均为 true。journey-reopen-iQpL3t：切空后 failed.canceled 为 true，lastOrdinal 为 2，误确认首答被拒绝，只有 initial.png。停服后对同一路径读取得到 stream-request-failed，见同目录 connection-refused.json。
- 本次不追加真实任务。未重现多段折叠和仅 B 缺历史两种现场。原轮整卡结论仅对应原候选，B 仍 BLOCKED。

### Phase 2 B 设计评审准备

本次交付限于[方案与实施顺序](../plans/2026-12-12-4a-journey-guidance/PLAN.md#阶段二先证明隔离再核对原页事件)。已识别同源终态与旧源回调的差异；尚需 Host 与 Desktop 负责人确认原场景可达性。应用回调与录像对时仍 BLOCKED，原轮迟到 UNVERIFIED。B1–B3 不计入已交付能力。

### 阶段三：设置重启追溯

- **变更与选卡**：[设置工作项 #255](m1.5-settings-page-refactor.md) 的 `d40c0cc2` 接入[设置容器](../../apps/desktop/src/components/workbench/workbench-settings.tsx)，已包含在实测候选 `3dfa28e6`。取 [F3](../milestones/M1.5.md#f3-settings-page-refactor--设置页面重构与工作台偏好管理)「重启后仍生效」中的主题与语言，选 [J-SET-01](../plans/2026-12-12-4a-journey-guidance/pilots.md#j-set-01--重启后继续使用我的偏好)。
- **主验证位置**：[设置索引](../../.agents/skills/verify/features/settings.md#偏好重启) → BD-ST-01（服务重建）、BD-UI-01（实页）。前者不证明语言已显式保存，也不能排除浏览器沿用旧状态。
- **复核**：本机 `.local/verification/3dfa28e6/J-SET-01-U8BUEt/summary.md`，分别查 run1、run2 的 T0、T1、T2-before、T2 JSON 及对应设置画面。构建 2595e875，实例分别由 4ba11399 换为 36ae8748、94b03b41 换为 4f6c5aad。初始 dark/system；保存后、新页面打开前和打开后，接口与磁盘均为 light/zh-Hans，新页面显示浅色和简体中文。
- **判定**：原候选两轮 PASS，HUMAN_PENDING。本次复核已有证据，无新增发送。未覆盖项目覆写、配置损坏、窄屏或启动闪烁，不据此完成 #255 或 F3。按[收口决定](../plans/2026-12-12-4a-journey-guidance/PLAN.md#阶段二先证明隔离再核对原页事件)冻结 B，迟到结论不变。
- **本次检查**：17 份文档链接与锚点有效，本地 PM 通过（四条既有架构漂移警告）。pnpm run check:fast 通过，含脚本 114/114；独立运行 bdd-settings.test.ts 通过 2/2。

### 反例复盘与纠正

更正此前“最小闭环已完成”的表述：五个入口已接入，#255 仅为历史追溯。按[原反例](../plans/2026-12-12-4a-journey-guidance/review.md#用原反例复核交付判断)复核，分别保留原路径遮挡、旧终态观测缺口及采集器边界。采用[根规则](../../AGENTS.md#目标与停止条件)和技能交接，由验收人复核。下一项适用变更按[阶段三退出条件](../plans/2026-12-12-4a-journey-guidance/PLAN.md#阶段三将旅程接入日常交付)记录实际使用情况。

### 阶段三：线程引用交付复核

2026-12-12，**本次交接已执行 / HUMAN_PENDING**。[#242 工作项](m1.5-thread-reference-chips.md)在 `99048d93` 先按 M1.5 F1 选 [J-CONV-07](../plans/2026-12-12-4a-journey-guidance/catalog.md)，早于 S1 `c101faec`。BD-TW-04 只覆盖分叉，因此由 Contracts 验协议，Server 验授权和只读投影，Desktop 实页核验侧栏复制、粘贴、刷新、发送、回源和拒绝恢复。

- 首轮 `e87657f1` 的 clipboard.read 有双格式，原生粘贴却只有文本。记录在 `.local/verification/e87657f1/J-CONV-07-171933/first-formats.json`，不能据芯片外观判定 MIME 通过。改用复制事件后，在 `e40c39f2` 重走原路径。
- 同候选交付与复核：`.local/verification/e40c39f2/J-CONV-07-172547/`。page.jsonl 的双格式粘贴、命令 2e80332b 与 06、07 画面对照 active.json 中的输入 566ace00、Run d0f65806 和来源 17c596dd。另核对归档前后、两次拒收及移除后重发，见 [S3 实页复核](m1.5-thread-reference-chips.md#s3-实页复核)。受控场景 PASS。
- 投入：最终隔离实例 17:24–17:28（北京时间），8 次受控执行含 2 条前置数据、2 次拒收未派发，真实模型调用 0。共享剪贴板受干扰后换独立 Chromium，首次启动路径过长，缩短临时路径后预检通过。本次只证明一条交付流程已执行，阶段二 B 仍冻结。
- **人工签字收口（2026-12-12）**：用户明确签字确认放行，状态转为 `done`（Phase 2 B 维持冻结结论）。
