---
milestone: M1.10
feature: run-details
status: done
ref: https://github.com/cacayue/workloom/issues/579
---

# 对话洞察 D：窗口、会话记录与执行用量

接续 [D 计划](../plans/2026-12-25-conversation-insights/PLAN.md#d--接入演进与组成桌面host依赖-a-和-c)、[A 的已签降级态](conversation-insights-a.md#验收证据)和 [C 读取契约](conversation-insights-c.md#d-如何取数)。基线 `50873c15`，工作树 `feat/issue-564-run-details-tab`。只处理 D；不更改采集和旧读取契约。

## 验收标准

- [x] 正式整段页读回会话最新窗口。切到历史运行、翻历史或重连，不用历史页覆盖顶部读数。缺占用不画百分比；会话采样不归入某轮。
- [x] 本次运行展开用量，以 Run 和 Attempt 双键关联。缓存含在输入或分列按来源说明；未报告、部分、丢样和无权读取不能当零。
- [x] 会话历史独立看采样和压缩事件；代次、模型、口径或缺页中断对照。时间记录不替代已签的运行入口，不添加手动压缩。
- [x] 新会话时间布局先评审同构 Story；没有可比的实际请求组成及同事件配对时，不画按轮组成、不计算压缩节省量。保留 A 的轨迹、文件差异、审批返回与焦点路径。

## 执行步骤（Tasks）

- [x] 正式接入已签窗口和用量，核对执行轨迹、窄屏返回和授权读回。
- [x] 制作 D-history-2 同构 Story，双主题、宽窄屏实检后送人签。
- [x] 签字后接正式会话历史，核对同一真实线程，并归入 D 的单次本地提交。

## 验收证据

### 已接入正式桌面入口

2026-12-25，本地 D 候选（基线 `50873c15`）。从线程顶栏打开整段，选首轮查看轨迹和用量，再回整段。Pi 1.11.0 与 Antigravity 1.6.4 / ACP v1 从 C 的真实隔离 v17 数据库副本只读；Codex 0.180.0 新建隔离项目，以真实执行器完成纯问答和只读工具轮。响应为 `private, no-store`，项目和线程与页面一致。

| 来源 | 来回切轮后的同一次窗口观测 | 工具轮实际用量 |
| --- | --- | --- |
| Pi | 2,715 / 272,000（估算） | 输入 154、输出 38、缓存读另计 5,195 Token |
| ACP | 14,237 / 1,048,576 | 输入 5,359、输出 557、缓存读另计 22,473 Token |
| Codex | 21,326 / 258,400 | 输入 42,569（其中缓存读 41,677）、输出 41 Token；首轮缺基线，无可报告数值 |

- 宽暗、窄暗、窄浅正式路径读回见本机 `~/.local/share/agent/artifacts/Workloom/run-details/d/` 内的 `live-readback.json` 和截图。三路均保留执行轨迹；窄屏返回历史轮原消息并还焦。差异和审批仍沿用 [A 已验证的入口](conversation-insights-a.md#a--正式入口2026-12-25)，本轮未重发审批流程。
- 真实 Codex 线程断开 SSE 时保留既有窗口。重连后的新首页请求收到 Host 401 后，窗口清空，两条运行仍可读；恢复连接和请求权限后从首页读回同一窗口。见 `live-reconnect.json`。C 已覆盖 Host 404；候选 Story 复演加载旧页时撤权。
- 取证初次误选 C 的 v18 反例库，Host 拒绝启动；换回 C 已验证的 v17 副本，无需改库版本。Story 初次少传必需的 `history` 字段，契约拒绝；修正后重跑双主题宽窄屏。

### D-history-2 已签：会话占用趋势

**D-history-2** · [Story：History（浅色）](http://127.0.0.1:6564/?path=/story/design-only-sessioninsighthistory--history&globals=theme:light) · [候选组件](../../apps/desktop/src/features/thread/session-insight-history.tsx) · [Story 源码](../../apps/desktop/src/features/thread/session-insight-history.stories.tsx)。离线包为 `apps/desktop/storybook-static/`。

D-history-1 未签字。此版把趋势放在最新窗口下方，横轴按实际采样时刻定位，纵轴显示占用 Token。菱形标出压缩、方形标出首次观测到换模。选点详情在图下展开，记录列表默认收起。归档目录为 `~/.local/share/agent/artifacts/Workloom/run-details/d/history-2/`，其中 `review.html` 内嵌真实 Story 截图，离线可看。

1. 在 History 看顶部 **46,820 / 258,400 Token**。点方形读回 **10:11、27,110 / 258,400 Token、换模**；点菱形读回 **09:41、压缩完成**。也可 Tab 到图，按方向键、Home、End 选点，Esc 收起详情。顶部仍为 46,820 / 258,400 Token。
2. 展开「上下文记录」，加载较早的观测，再打开旧运行并返回。翻页响应故意带不同的最新窗口；顶部应保持首页读数，分页后还焦至「上下文记录」。
3. [Boundaries](http://127.0.0.1:6564/?path=/story/design-only-sessioninsighthistory--boundaries) 保留口径、模型、会话、占用未知和压缩断点；[MissingSamples](http://127.0.0.1:6564/?path=/story/design-only-sessioninsighthistory--missing-samples) 的 Host 缺样未定位，全部只画点不连线，翻页仍如此。另有 UnknownOccupancy、Empty、Loading、ReadFailed、PageFailed、Revoked。压缩起止按来源、代次及事件键合并；会话样本不归入轮次。

检查材料：`history-light-400.png`、`history-selected-light-400.png`、`final-scenes/` 和 `readback.json`。九个场景在双主题、1440 × 900 与 400 × 900 实渲染，未见横向溢出、页面错误或 axe 已判违规。分页失败保留记录并可重试；撤权后窗口、图和旧记录一并清空。补查 320 × 640 键盘操作；自动未判的对比度逐项读回，最低 7.56:1（`contrast-readback.json`）。`tokens:check`、`check:fast`、`pm:check --scan` 和 Storybook 构建通过。

2026-12-25，产品负责人查看 D-history-2 的默认态和换模选中态，回复「可以，继续，按照计划依次完成，每完成一个提交一次」，批准该版进入正式工作台。

### D-history-2 正式入口

候选为 `50873c15` 加 D 差量。[正式工作台](../../apps/desktop/src/features/thread/thread-run-review.tsx)和 Story 复用同一个会话历史组件。沿用 [J-CONV-06 的历史定位原则](../../.agents/skills/verify/features/thread-workbench.md#对话与恢复)核对原消息与焦点，主证为正式桌面路由中的操作和同次 Host 读回。证据在 `~/.local/share/agent/artifacts/Workloom/run-details/d/history-2/formal/`。

- **窗口与分页**：Pi 1.11.0 的同一真实线程，宽暗、窄浅均显示 **3,304 / 272,000 Token（估算）**。正式首页默认请求未限制页长；窄屏实操把首页缩为 6 条以触发分页，旧页仍由 Host 按游标返回原始响应。`cursor-readback.json` 的两页 20 条样本不重复，其中 11 条窗口或压缩记录进入图与记录列表。翻页还焦至「上下文记录」，选历史点和来回切旧轮均不改变顶部。
- **压缩与分界**：仅在隔离项目调低 Pi 自动压缩门槛。同一线程确有原生压缩条目，Host seq 24 的已完成事件与其键一致，无运行或尝试归属。紧接着占用未知，后续观测为 3,172 和 3,304 Token。真实换模和会话换代并存时保留方形标记，不跨代连线；未知占用也不连线。图上点选菱形读回压缩完成，不计算节省量。
- **缺样与撤权**：隔离采集写入故障不阻断真实回复。Host 返回 `collector_loss` 和 `attempt_unobserved`；历史补页后仍只显示观测点。旧页请求撤权返回 404，窗口、图和旧记录清空，9 条原运行仍在，焦点回到历史区域。此前正式入口的重连 401 / 恢复首页另见 `live-reconnect.json`。
- **相邻路径**：旧工具轮从图所在的整段进入，用量为输入 151、输出 36、另计缓存读 5,192 Token，与 Host 匹配；返回窄屏原消息并还焦。A 的真实隔离线程副本可切换各自的对话洞察和 Diff 标签，并读回原文件补丁；待审批回原入口沿用 A 的实测，未重新发起审批。
- **首次失败与复验**：窄屏第一次 Esc 被检查器提前截获，选点详情与检查器一起关闭。改为先由内层消费 Esc 后，第一次只收详情，普通 Esc 仍可退出。初始隔离 Host 未启用 Pi，Launch 被拒；补隔离 Provider 配置后真实运行成功。保留 `formal-escape-first-failure.json`、`native-host-first-failure.json`；正式结果见 `formal-readback.json`、`native-compaction-match.json`、`adjacent-readback.json` 和截图。
- **检查**：最终 `check:fast`、`tokens:check`、`pm:check --scan` 和正式桌面构建通过。里程碑独立验真仍为 verifying。

### 原目标的恢复条件

- 按轮组成、点击演进点回本轮及相邻组成差量：Provider 必须有终态实际发送边界、稳定请求键、可验证输入分类和同口径快照。缺末次快照时保留断点。
- 压缩节省量：必须得到同一压缩事件、同一会话代次与口径下的前后样本。Pi 当前只证实事件完成和占用未知；Codex 的压缩重算不与普通窗口相减。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

D-history-2 已于 12 月 25 日签字。十轮历史按运行和尝试定位第九条，输入 151、另计缓存 5,192、输出 36，返回顶部仍为 3,304 / 272,000。压缩完成但占用未知；沿用原 11 点及断线重连对照，不跨代插值。
