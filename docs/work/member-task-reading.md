---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/667
---

# 成员详情区分历史任务与追问，避免长任务覆盖相邻操作

## 验收标准

- [x] 同名同角色的两位成员、同一成员前后两条任务可分辨。切换、悬停、关闭、键盘焦点和详情标题均指向所选任务。
- [x] 长任务按钮的文字与点击区域相符，窄窗下不误触相邻操作。原始输入仍可读全。
- [x] 执行失败、成果待核对、已采用、已交接但未验收等状态与原任务一致，不改变权限、追问目标和已打开的其他标签。

## 执行步骤（Tasks）

- [x] 用有两条同名记录和同一成员追问的隔离历史复现，核对面板宽度、实际命中元素和请求归属。
- [x] 提供同数据的任务标签和切换操作 Story，等用户签字后再接入。
- [x] 按成员工作台旅程在隔离 Host 和新客户端独立复验。
- [ ] 合入后人工验收：切换同名成员的历史任务，点击长摘要末行，确认打开的是对应的追问和运行详情。

## 验收证据

第 25 批 · 2026-12-27。基线 4cdfecde，Host fa7c742a，25 项迁移；本机 typography-reading/workloom/reading-21/08-members。名单可用 d2、d4 区分同名成员；失败原因、采用决定、未验收提示与原记录相符。切换到 d4 的旧任务 d1 时，两个标签、悬停、关闭和区域名都指向 d4。360px 窗口中 160 字摘要在 30px 高按钮中排成 111px，尾行与下一操作重叠 24px，实点复制了线程引用而未打开追问。400px 栏重叠 8px，680px 栏及短任务不重叠。原始追问展开可读全 229 字。见 duplicate-title.json、collision.json、widths.json、d1-from-d4-360.png。

**签字和接入。** 用户于 2026-12-27 明确采用右侧 V1 并授权接入和独立验收。Story `design-only-member-task-reading--before-after`，原件见 08-members/story/source/。工作台复用 MemberTaskHeading、MemberTaskLink 和 memberTaskIdentity，按当前任务而非最近一次追问命名。旧客户端刷新后修正已有标签名并保留当前标签。键盘滚入由 InspectorPanel 执行，窄窗重新打开时以标题为初始焦点。原版式、点击范围和信息顺序与签字稿一致。见 upgrade/after/、upgrade/r2/story-addon.json 和 r2-inspect-keys/。

**独验首败。** independent/verdict.md 中 d2 运行失败 7 秒，点「运行详情」却打开父会话成功 47 秒；d1、d4 同样错指父会话。切换到父洞察会卸载拥有查询的成员视图。现在保留原成员标签，以子线程接收其时间轴并返回原消息。400px 的焦点列表漏掉原生 summary，Tab 在「执行记录」与首尾循环。修后正反向均可进入任务摘要，缩窄时活动标签与关闭键一起滚入。见 upgrade/first-fail/ 和 upgrade/r2/。

**独立复验通过。** 1.10.0-rc.10，Desktop index-DsKH-pon.js，独立 Host build 370aa3f3、instance 1f63245b。独立库与两份无持久化浏览器上下文，d1 到 d4 及父洞察的 Run、Input、Attempt 对应原记录，返回和 Esc 还焦。400px 单标签正反向 Tab 及 Space、Enter 打开 d4；316/400/680px 栏内末行均命中 d4，距复制 16px，原始追问 229 字完整。历史只读，主会话及成员草稿独立，刷新后保留。根检查 6 项和已有 436 项测试通过。见 independent-v2/{identity.json,readback.json,page.jsonl,gate.time}。仅覆盖隔离历史，未发送真实模型追问或审批。相邻的非成员「对话洞察」焦点在窄窗疑似裁切，转入双语布局核实。

## RC.16 复核 · 转入 A2

PR #671，Host 370aa3f3：独立复验 d1–d4 的 Run、Input、Attempt 与任务一致；316/400/680 px 末行命中 d4，原追问 229 字可读全。

下一步：用户在合入后的安装版切换同名成员前后两项任务，点击长摘要末行，确认打开对应追问及运行详情而非父会话或复制操作，返回不丢稿。
