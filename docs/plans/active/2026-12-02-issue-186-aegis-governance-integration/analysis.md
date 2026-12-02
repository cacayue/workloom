# 分析范围：Workloom 架构防腐现状、门禁 Git 演进与 Aegis 对账

## 分析范围与基线

- 源码基线：`milestone/m1.3 @ dd862048` / `cfb9b084` 合入后切出的 `milestone/m1.4 @ c77e5711`（含 PR `#180` 全部切片与 `#178` 归档）。
- 上游参考：主工作区本地只读目录 `Reference/agent-skills/Aegis/`（详见[参考项目索引](../../../../Reference/README.md)，只读分析，不整包引入）。
- 调研输入：两路独立只读核查（门禁全量盘点与 Git 历史溯源 + Workloom 现有体系与 Aegis 三类对账）并经源码逐项复核。

## 核心结论

1. **观察（已实证）**：Workloom 现已建成 24 条生效 C 门禁（`C1`–`C18`、`C20`–`C25`，`C19` 已随 RFC 退役）、`PLAN`、`DOC-LINK`、Git 三钩子、`oxlint`、`knip`、`tokens:check`、Vite `i18n` 校验、16 张可重排检索指引卡及 4 份带防过期元字段的 `DOCUMENTATION.md`。其中 `check-repo-conventions.mts` 报错自动回指 `pnpm guidance retrieve <id>` 的机制，是 Aegis 不具备的确定性基础设施。
2. **观察（已实证）**：本仓流程数量不是不足而是已有重复摩擦——现有 70 个 Skill、5 条流，同一条测试/写测红线在 6 处重复（根 `AGENTS.md`、`engineering-and-writing.md`、`workloom-guide/SKILL.md` 及 3 条 `flows/*.md`）；同时 PR `#180` 新建的 4 份 `DOCUMENTATION.md` 与 `why/SKILL.md` 尚未挂接到高频开发入口。
3. **观察（已实证）**：`#179` 体检报告实测出服务端热点函数 `handleSessionEvent`（CC 46，文件约 700 行）、`LiveStreamHub.onSessionEvent`（CC 44）、`makeProviderRegistry`（CC 42），以及 `resolveModel` 中始于 `b3de4528` 的隐式 `codex` 默认回退；但 `C18`（400 行）仅覆盖 `apps/desktop/**/*.tsx`，服务端与共享包缺少日常修改前过载拦截。
4. **判断（整合判据）**：Workloom 与 Aegis 的全部冲突集中在“谁来决定（授权与状态归属）”轴上——凡输出为“给人填或给人批的判定形状”可吸收；凡输出为“新建第二记忆目录或方法层自动升级写入/写测/切分支动作”必须拒收。

## 源码调用链与证据锚点

### 1. 本仓门禁 5 波演进史（Git 实证）
- **依赖与纯净度**（`5e76d99d` `#35`、`b7fb79e1` `#37`、`b3de4528` `#5`、`0220bcdb` `#121`）：`C1`–`C8`、`oxlint`、`knip`、`workloom-guidance.mts`（`ff33a847` `#35`），堵住包漏收假绿、`NodeJS.ProcessEnv` 污染共享包与 `contracts` 平铺 21 文件。
- **测试边界与分层锁**（`b22ac685` `#5`、`8c1b08e4` `#43`、`55515855` `#161` / ADR 0012）：`C9`–`C12` 与 [scripts/test-policy.mts](../../../../scripts/test-policy.mts)，反转禁止 desktop 断言套件并隔离夹具。
- **物理交付与资产同步**（`c7e63054` `#64`、`068eb061`/`a92f6599` `#39`、`82fc54b5` `#171`、`1c1a2bef` `#176`）：`.githooks/*` → [scripts/flow-context.mts](../../../../scripts/flow-context.mts)、`skills:check`、`metrics:*`、`C20`/`C21`。
- **UI 视觉与无障碍**（`c6b3b918` `#73`、`1e04f8b8` `#109`、`366e777a` `#144`、`4ebbfdc3` `#146`、`286ba744` `#149`）：`C13`–`C18`、`tokens:check`、Vite `i18n` 校验。
- **架构防腐与防假绿**（`8cf954ab` `#172`、`31264622`/`bc77786e`/`9b99cd94` `#179`）：退役 `C19` 改 `PLAN`，新增 `DOC-LINK`、`C22`–`C25` 与 [governance-recurrence-matrix.md](../../../../.agents/notes/governance-recurrence-matrix.md)。

### 2. 现有体系 vs Aegis 三类对账

| 类别 | 关键条目 | 本单处置 |
| --- | --- | --- |
| **A · 本仓更强** | `C1`–`C25` 自动回指 guidance；Git 三钩子物理判轨；Issue 唯一状态；ADR 0012 4A/4B；4 份 `DOCUMENTATION.md`；`metrics:*` + CLI 坏例探针 | 保留不动 |
| **B · 本仓真缺口（A 档吸收）** | 退役三元组与持久化删除确认；Pre-Edit Owner-Fit 与反计数作弊；恢复任务第 6 步工作树漂移比对；证据三级标注与净熵闭合；根因上钻与三次失败停手；Raw 证据隔离；技能软体量预算与存在必要性四问 | 全部内化为既有 owner 段落 + 1 扩 1 增指引卡 + `workloom-guidance.mts` 轻提醒 |
| **C · 冲突拒收** | Aegis TDD 自动路由；`docs/aegis/` 工作区；`current-branch-first`（与主仓常驻 milestone 冲突）；多宿主插件与 Python helper；同切片无条件强删；外部 Benchmark 数字与技能自报话术 | 全部剔除 |

## 根因与约束

- **执行层不等价约束**：Git hook 仅控提交/推送权限，不跑 lint/build/test；`check:fast` 仅跑全仓 conventions + 差量级联；`check` 不含 `test`/`metrics:*`。因此软提醒应挂在 `guidance scan`，不塞进 Git hook 拖慢提交。
- **未验证边界**：本轮分析未重跑 `pnpm router` 模型重排与全仓 `pnpm test`；`workloom-guidance.mts` 新卡中文召回与 `scan` 大文件软提醒将在 Commit 2 通过实测命令验证。
