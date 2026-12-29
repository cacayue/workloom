---
milestone: A2
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/564
---
# 运行详情右侧标签与差异旁摘要
## 验收标准
- 文件差异为主，右侧摘要显示状态、耗时和模型，点击打开右侧详情。无文件时保留入口，窄屏可返回原消息。
- 普通对话不显示空指标、空成员或裸 ID。等待和失败突出原因及下一步，技术信息按需展开。
- B1：摘要是差异树旁的独立信息卡。运行标签默认展开执行轨迹，单独查看阶段时间；文件差异只从原差异框进入。
- C1：线程顶部打开整段对话，运行卡定位本次运行。按轮查看用量和上下文事件，切回保留高亮并可返回原消息。
- D1：整段先看最新占用和演进，本轮先看执行轨迹和上下文差量，按需展开用量，技术标识移入更多操作。
## 执行步骤（Tasks）
- [x] 制作同构 Story，双主题、宽窄屏评审；D1 和 D-history-2 签字后接正式入口。
- [x] 正式工作台统一运行详情入口和返回路径，本地实操并提交。
- [ ] 合并后安装最新版本，交产品负责人实机签字。
## 验收证据
A2 已退回：入口缺少信息卡，详情以文件差异为主，未能直接阅读 Trace。Story：design-only-runreviewtab--summary，点击摘要，切换文件差异，再返回原消息。组件与 Story 位于 apps/desktop/src/features/thread/run-review-tab{,.stories}.tsx。

tokens:check、check:fast、Storybook 构建通过。11 场景 × 双主题 × 1440、400 宽，axe 自动扫描未报违规。ui:inspect 回放打开与返回，另核对读取失败重试及差异切换。候选仅演示单轮详情和差异切换，正式检查器多轮并行、成员跳转与真实审批未接线。

B1（93a61fb7 上的设计候选）待签字。design-only-runreviewtab--summary → 运行卡 → 默认展开执行轨迹 → 点击阶段查时间 → 返回还焦；从差异树打开补丁。design-only-runreviewtab--files 直接审阅 Trace，--discussion 核对未启用测量的情况。11 场景、两主题、1440×900 与 400×900 共 44 组，axe 自动检查未报违规，未见横向溢出。tokens:check、check:fast、Storybook 构建通过。仅演示单轮，长记录仅展示已加载页。

C1（基线 93a61fb7）取代 B1，待用户签字。design-only-runreviewtab--insights 与 design-only-runreviewtab--conversation-entry 使用同一五轮对话。选第三轮查看阶段、切回整段保留选中、查看第五轮两项成员任务、返回消息卡。用量是输入和输出，不等同于上下文快照；上下文只标示压缩、复用和补入记录。Story 数据不代表正式 Host 已开启测量。

tokens:check、check:fast、Storybook 构建通过。6007 已占用，同包在 6564 预览。13 个场景双主题 1440×900、400×900，趋势柱读屏名称修复后对应四组 axe 复查无违规；ui:inspect 四组连续回放无横向溢出和页面错误。离线包 apps/desktop/storybook-static/，候选 TSX 同上。签字与正式接线分开。

C2 取代 C1，待签字。C1 第四轮只显示起止记录，计费用量无法解释上下文。design-only-runreviewtab--insights 展示五轮各自末次请求的组成样例，点击第四轮进入 design-only-runreviewtab--fourth-run 对应状态。3,980 是上下文样例估算，5,880 是本轮用量；六段示例 Trace 共 6.2 秒。上下文组成尚无正式采集契约，不能按计费值反推。组件新增 run-context-composition.tsx。无测量场景单列 discussion。
双主题、两宽度、14 个场景自动检查无 axe 违规或横向溢出；逐轮打开、切回选中、第四轮展开与返回复查通过。tokens:check、check:fast、Storybook 构建通过，预览沿用 6564。

D1 取代 C2，用户于 2026-12-25 确认此版 Story。design-only-runreviewtab--insights 展示最新一轮与选中轮次的区别，--fourth-run 首屏看 Trace，展开上下文变化、用量明细，更多按钮查看技术标识。容量与组成是独立示例，正式采集未接线。双主题 1440/400 宽 14 个场景 axe 自动检查及溢出检查无异常，逐轮返回、读取重试、技术详情 Esc 还焦和 ui:inspect 连续回放完成。tokens:check、check:fast、Storybook 构建通过，6007 占用，复用 6564 同包预览。

[真实采集与接入计划](../plans/2026-12-25-conversation-insights/PLAN.md)单列后续开发。正式验收从普通对话卡进入本轮，再切整段、选历史轮并返回原消息；即使没有测量，也能看已有动作，不能把本轮用量当成当前占用。D1 签字不覆盖新增降级态或正式接线。

### 正式工作台：统一右侧标签

基线 `f2a86118`。独立复验反例 `e/rebase-performance/admission-yield-independent/timeline-dialog.png` 中，「更多运行操作 → 技术详情 → 执行时间轴」打开了额外弹层。现在时间轴、发送回执、恢复、队列和成员原记录都进入右侧「对话洞察」。线程顶部仍开整段趋势，消息卡仍开本轮轨迹。返回时间轴前的视图会还焦；文件差异继续从差异卡单独打开。

正式桌面构建连接隔离 Host。拆分前用隔离库核对 1440 × 900 和 400 × 900 的时间轴和「上下文 → 查看前一轮」。窄屏使用原检查器浮层，不出现额外运行详情弹层。D 的副本翻回 6 条历史样本，顶部仍是 3,304 / 272,000 Token，并还焦至「上下文记录」。

用 A 的副本区分两条同名 Finch 原结果，核对成员历史、原触发按钮和切线程草稿；差异页读回 `-A-BASELINE` 和 `+A-APPROVED-564`。受控 Host 场景读回父线程 `command` / `input`、成员运行 / 失败 / 排队和当前待审批。原回执确认后清除恢复标记；尚无 Run 的输入仍显示排队。时间轴只读预览审批，办理仍从原请求入口。

本机证据：`~/.local/share/agent/artifacts/Workloom/run-details/right-tab/`，含实操读回、截图和首次失败。验真路径沿用 [J-CONV-06](../../.agents/skills/verify/features/thread-workbench.md#对话与恢复)。首次验真发现队列回执返回的焦点异常和时间轴列宽溢出，修复后复查。E 精细耗时诊断已拆分，保留原预算另行验收。

拆出 E 后，关闭阶段测量，用隔离 Host 在 1440 和 400 宽从消息卡进入本轮轨迹，再从技术详情打开时间轴。未测时只显示一条说明，返回原轨迹和消息卡均还焦。读回归档：本机 `~/.local/share/agent/artifacts/Workloom/run-details/ad-split-564/`。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

D1 宽窄屏从整段进入 24.22 秒历史轮，返回焦点在原条目，本次运行仍为最新 21.54 秒。失败和队列有原因，未测量不造耗时。待完整样本对照阶段、上下文演进及用量，并由产品负责人签安装版。

## 2026-12-26 RC.9 独立验收（安装版 b4c3b819，Host 4a109244）

真实 Codex 顶栏进整段，回复卡进本次，无改动仍可查。420px 查看旧失败后返回原耗时按钮，草稿不变。冻结历史轮输入 151、另计缓存读 5,192、输出 36，顶部仍为 3,304 / 272,000；未知占用不报百分比，差异另开标签。普通安装时间轴明确未开启阶段测量，未做专用 A2 采样，不沿用旧值。待产品负责人签收。

## RC.16 复核 · 转入 A2

D1 设计已签。RC.9 b4c3b819 验证整段与本轮入口、420 px 返回还焦和草稿，运行用量与上下文占用分列；普通安装未开启阶段测量。

下一步：产品负责人在安装版对照有、无文件与失败样本，核对摘要、历史高亮、阶段轨迹、上下文变化及窄窗返回后签收；未测量时不得补造耗时。
