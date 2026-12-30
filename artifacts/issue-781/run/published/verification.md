# #781 隔离真实账号独立验收

2026-12-30 · 候选 `4a238459bccc81e1a512f5b1af7fecde55fa4e0a` 加当前未提交的 ACP、Antigravity、Provider 文档及工作项差量。

**结论：原前端预设等配置的真实账号隔离复验通过。** Codex 完全访问委派 Gemini Helium，成员完成看板读取、预览发布和看板写回，主线审批数为 0。普通命令的无害产物可读回；逐次审批拒绝无文件副作用，重启后旧请求不可复用。历史三次审批的具体原因仍未知。

## 原前端预设补验

- 原预设 `20343c55-5f3e-4bef-985e-c15d260fee20`「Workloom 前端开发专家」由有权限的线程通过 `agent_presets` 正式读回。经本机委派记录核对，其来源 ID 与更新时间 `2026-12-29T02:59:38.571Z` 同事故委派一致。事故快照正文未提供，不能据此比较其每个字段或技能文件内容。
- 在隔离项目通过正式预设接口重建并再次 GET 读回：名称、描述、`antigravity/gemini-helium`、选项（原预设未指定）、提示词、三个技能及其 scope/path、引用均逐项一致。隔离预设 ID、项目 ID 和创建/更新时间不同。三个项目技能及发现清单从受验候选复制到隔离项目，文件对照一致，Antigravity 均已发现。
- 同一候选非 watch Host 与 Desktop 代理均返回 200，实例 `11f1f213-4717-4590-ba07-8f7d6c5a87fd`；仓库 Chromium 预检 `DISTINCT_CONTEXTS`。主线程 `27cb63a3` 经 Desktop 发送一次，成员线程 `443fc6df`、运行 `ac54ff1b`；实际目标为 `antigravity/gemini-helium`，实际权限 `full-access`，交互模式 `default`。三个技能均作为预设选择进入回执，原生采用状态为 `unknown`。
- 成员读取空看板，发布预览 `f1a5ac54`，写回 `f5df03e8`、revision 1 并读回；父线程看板也读到该条目。Desktop 代理提供的预览地址在隔离 Chromium 打开为 200，已目视核对，见[预览截图](original-preset-preview.png)。
- 主线程和成员线程无请求/审批事件，成员 `request_answers` 为 0。Host 日志有 6 次 `allow / mounted_mcp / matched`、1 次 `allow / checkout_edit`、1 次 `allow / explicit_command`，无 `ask`。未复现额外审批。
- 命令输出文件发送前不存在。19:34:08 的 `explicit_command` 放行后，隔离项目生成 `native-command-output.txt`；独立读回内容为 `isolated-a.txt`、`===`、`isolated-b.txt`、`COMMAND_EXIT=0`，与预记录的隔离目录基线一致。成员报告原样执行一次并退出 0。日志不保存命令正文；本证据是同次裁决、文件产物及成员回报的组合，不是原生 stdout 原文。
- 逐次审批拒绝和恢复负例复用下文同候选真实驱动结果；未重复执行或重跑套件。

## 首轮简化预设：条件与身份

- 独立非 watch Host、Desktop 代理及独立状态库；Codex CLI 0.180.0，Antigravity 1.6.5，两个 Provider 均通过正常认证检测。
- 主线 Host 与 Desktop 代理 `/healthz` 均为 200，实例 `8f3d66cd-03dc-49f6-8758-b42c69c6a37b`，源码构建标识 `dev-8f3d66cd-03dc-49f6-8758-b42c69c6a37b`；隔离库迁移 30/30。
- 计算机使用浏览器宿主不可用；按验收手册用仓库 Chromium 执行 `journey-preflight`，结果为 `DISTINCT_CONTEXTS`，两个非持久上下文均读到上述实例。再用仓库 Playwright 操作 Desktop 页面并检查预览。
- 预设通过隔离 Host 正式预设接口新建，项目可见，目标 `antigravity/gemini-helium`；从 Desktop 向 Codex 发送委派请求。该预设未复制日常配置，不能证明原预设的其他字段或技能相同。

## 首轮简化预设：真实委派、看板和预览

- 主线程 `f7d6f6ca`，成员线程 `696f04f6`，成员运行 `e04c9cb9`。委派回执读回预设来源，实际目标 `antigravity/gemini-helium`，实际权限 `full-access`；首轮策略 `interactionMode: default`，上限 `full-access`。
- 成员读到空看板，`cursor: 0`；调用 `preview_publish` 发布静态页面；看板写回 `512b2fca`，`revision: 1`、`cursor: 1`。成员读回后，父线程看板接口亦读到同一条目。
- Desktop 代理的成员预览记录提供访问地址；隔离 Chromium 实际打开该地址，HTTP 200，页面标题及正文可见并已目视检查。`preview_publish` / `preview_list` 返回元数据而非 URL；未将含令牌的预览地址写入报告。
- 两线程运行期间无待决审批；隔离库主线程和成员线程均无请求/审批事件，成员尝试的 `request_answers` 为 0。主线未复现多余审批。
- Host 裁决日志有 6 次 `allow / mounted_mcp / matched`，另有 `allow / checkout_edit` 和 `allow / explicit_command`；无 `ask`。日志仅含裁决原因和匹配状态，不含参数正文。

## 首轮简化预设：#810 命令

成员在同一完全访问回合报告执行指定目录命令，退出码 0，输出与隔离目录基线一致：`isolated-a.txt`、分隔符 `===`、`isolated-b.txt`。日志同回合出现 `allow / explicit_command`，无审批。

**输出与退出码仍为成员回报，未取得可独立核对的原生命令输出详情。** 因此可确认普通命令裁决放行和零审批，不能把该回报作为 #810 对原生命令输出及退出码的完整验收。隔离项目使用合成目录，不是 #810 原仓库的 176 行基线。

## 逐次审批与恢复

- Antigravity 逐次审批线程 `1e26bb6c`，首次请求 `ce60e5e5` 针对隔离文件写入；页面显示待审批，选择 Deny 后原生回合结束，目标文件不存在。日志为 `ask / runtime_requires_approval`。
- 重启隔离 Host 后，Host 和 Desktop 代理再次同实例 `f9539c04-cc90-4421-9ffa-60a4455e3425`。向旧请求提交允许决定返回 HTTP 409 `Runtime:RequestExpired`，原目标仍不存在。
- 同线程新回合保持 `approval-required`，产生不同请求 `0f6bbb80`。新请求待决时再次提交旧请求的允许决定仍返回 409；新请求保持待决，第二个目标文件不存在。页面拒绝新请求后，两个原生回合均结束，两个目标文件均不存在。

## 未覆盖与交接

- 原生工具未提供可独立读回的命令正文和 stdout；本次以无害产物、裁决日志和成员回报复验普通命令。事故原预设的历史字段正文和技能文件版本未提供，历史三次审批的具体原因仍未知。
- 本次未重跑既有套件；未覆盖原生告警、未知身份、父级上限及未送达/送达未知等其他验收条款。既有受控样本不替代这些真实路径。

## 首次配置读取障碍与恢复

- 原委派使用 `20343c55-5f3e-4bef-985e-c15d260fee20`「Workloom 前端开发专家」。当前成员作用域未提供 `agent_presets`；日常安装版 Host 的直接请求返回 HTTP 401，未取得授权配置。
- 共享看板记录事故的预设来源 ID 与当前目录 ID、更新时间 `2026-12-29T02:59:38.571Z` 一致；该记录不包含配置正文，不能证明模型、选项、提示词和技能逐项一致，也不能排除事故快照内容差异。
- 随后由有正常权限的线程通过 `agent_presets` 提供非敏感配置，已按上文完成重建和复验。
