---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/810
---

# 完全访问下的命令审批契约

接续 [#781](delegation-permission-policy.md)，本次改变命令语义，不重做委派。基线 770481e14。原例：Codex 完全访问委派 Gemini Helium，成员执行下方目录查询时出现审批。即使档位正确，原适配器也对命令一律返回 ask；截图不能证明该轮实际档位。

## 方案

主会话或成员 → Host 核对有效档位和上限 → 驱动映射原生参数或 ACP 决定 → 读回输出和审批事件。保留 RuntimeMode、原生 default、已有拒绝与恢复路径。Host 不解析 Shell，不按驱动名分支。不新增运行时认证服务。

完全访问承诺普通命令不因其是命令而暂停。若驱动不能兑现，不公布该档位，显式选择或继承完全访问须在派发前失败，用户可改选逐次审批或换驱动。禁止静默降档。原生告警、未知请求及独立提问不属于免审承诺。

关键选择：ACP execute 描述执行方式，不证明命令无害。放行结构化命令可能执行原生未告警的删除或外部写入。不能靠命令前缀推断只读，也不能用全局跳过审批参数吞掉告警。已确认 A：仅完全访问、无告警、execute 且恰有一个非空字符串命令字段的工具调用可单次批准。缺失、冲突或类型不匹配不放行。

## 验收标准

对每个声明支持的驱动，从 Desktop 主线程和同档位委派成员各执行一次。使用隔离检出，先记录目录真实内容。核对同一轮有效权限、工具调用、退出码、结果及审批事件，不用模型复述或无弹窗代替。

```sh
ls apps/desktop/src/features/thread/ | sort && echo "===" && ls packages/contracts/src/ | sort
```

- [ ] 完全访问：两个目录列表和分隔符正确，退出 0，无命令审批。未支持时核对目标能力和派发前拒绝，不得以拒绝冒充执行成功。
- [ ] 逐次审批：同一授权请求出现待办，拒绝后命令未执行。恢复或追问切换权限后重新核对，不能沿用旧批准。
- [ ] 父级上限、只读及计划限制保持；告警、非工具主体、伪装成读取的命令和未知操作不得自动批准。原生单选仍按提问处理。

## 执行步骤（Tasks）

- [x] 对照 #781 和原 ACP 回调定位反例，定义各驱动共用的行为验收。
- [x] 完成驱动适配并运行存量检查。
- [ ] 独立验收者在获准使用真实驱动后核对上述旅程；未通过的能力不得据此发布。

## 验收证据

770481e14 基线：[能力声明](../../apps/server/src/providers/antigravity/driver.ts)使用 executionModes；[权限裁决](../../apps/server/src/providers/antigravity/permission.ts)在判断完全访问前对命令返回 ask；[ACP 回合](../../apps/server/src/providers/acp/turn.ts)将其转换成 approval。真实驱动对照待验。

A 已实现。直接调用裁决函数，截图命令的 CommandLine、command、command_line、commandLine 各自返回 allow；逐次审批、告警、空缺或冲突、伪装读取及非工具主体返回 ask；只读、计划、越父级上限返回 deny。普通读取仍 allow。未接真实 ACP。

首次 check 的文档相对链接已修正，复跑 6/6。pnpm test 首轮 433/434，orchestration-facade.test.ts:931 只读父级请求 auto 未读到预期错误，单文件复跑 18/18。未确定首败原因，不能认定越权执行或全量通过。

2026-12-30 独立验收：BLOCKED，保持 verifying。驱动及文档差量与受验候选一致。check:fast 通过，pnpm test --maxWorkers=2 为 43 文件、434/434，前述首败未复现，原因未定。受控 ACP 确认完全访问返回 allow_once、逐次审批拒绝返回 reject_once、旧答复不可复用、单选走 user_input。隔离 Host 健康检查 200，未连接 Desktop，无就绪实例。获真实账号和可能计费调用授权后，由独立验收者补主线程、委派、拒绝及恢复旅程。本地报告：`.artifacts/verify-provider-command-20261230/answer.html`。

### 2026-12-30 真实 Desktop 补验：原例通过，整体验收仍在验证

用户授权 Codex 与 Antigravity 后，以 770481e14 加上述两文件差量隔离复验。watch 重启导致首次实例不一致；非 watch 重试确认 Host 与 Desktop 同实例 4c2ea274-aef6-4edd-8190-ba4133df6ff0，28 项迁移与隔离候选一致。Codex 主线程、同档 Codex 成员、Codex → Gemini Helium 成员均执行指定命令，输出匹配、退出 0、无审批事件。Helium 原生输出匹配 176 行目录基线。Antigravity 单独首发未收到响应，未重发；其主线程完全访问证据来自拒绝后的同会话追问。

两驱动逐次审批均出现待办，页面拒绝后及改为完全访问追问后标记文件均不存在；新 Run 正确执行目录查询。只读 Codex 父级请求完全访问成员被拒，未派发。Pi 未启用且不在授权内；计划限制、原生告警、伪装读取、未知操作与单选仅有受控证据。保留 verifying。逐场证据见上方本地报告及同目录 helium-native-check.json、full-access-events.json。
