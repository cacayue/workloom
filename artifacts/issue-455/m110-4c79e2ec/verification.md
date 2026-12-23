---
title: M1.10 集中验收｜五项安装版实测
template: doc
theme: paper
---
2026-12-23 · Linux amd64 · 4c79e2ec · 正式安装 1.10.0~a2.5。增量验收至 15fb68b2，正式安装并保留 a2.7。#472 已通过，其余四项保留 verifying。

## 一、候选与验收边界

干净切片与远端 milestone/m1.10 同提交。pnpm run build 后经 desktop package:electron --deb-candidate=1.10.0-a2.5 构建，dpkg 安装到 /opt/Workloom，启动器与 512px 图标已核。Electron 44.10.1，Desktop 与 Host 构建 c7bc51fe-480b-427a-80be-28ce0adfb922，迁移 19/19。实例依次为 6cf0c73b、干净客户端 e12cde90、多实例 15324a79、重开 088a9ff4。使用独立 WORKLOOM_HOME、amber/main、amber-review/review 和 blue/main；下列 ID 为前缀。

| 工作项 | 已有证据 A 与本次复验 B | 剩余实测 C 与真人 D |
|---|---|---|
| #472 PASS | Settings Focus v1，常驻文字 32→2、36→1；五区、启停、导入与恢复实测 | 两项缺陷已独立复验；沿用 v1 签字 |
| #478 PARTIAL | B3-r3 CkP0WciT、CmVuFmjb；a2.4 低档偏移 8、反选 8→6，重启正文；本次补附件、双线程、插话 | 换绑、预设修复；真人输入体验 |
| #479 PARTIAL | B4-r3 euh3USFv；本次补安装资源、流式阅读、引用与成员往返 | 未读、相似长路径打开及复制、折叠还焦、跨窗、真实账单；小图盲认与长期阅读 |
| #455 PARTIAL | 608b4044、B1b-r3 A；a2.2 测点只作历史证据；本次补同一 Run 三入口 | 拒绝重送、压缩、裁剪、等待并集、transport_unresolved、到期撤权及跨入口；A2 真人定位 |
| #456 PARTIAL | B2-r3 Cddtaqlm；#480 9b2769e6 合批去重，受控水位 69 的 27 键不证明顺序；本次补真实合批返修 | 提问、旧审批并发、换人迟到、单支取消、双向撤权与断网重连；A2 协作体验 |

E：#457 的责任移交、独立登记、结案和旧右栏方案不验。单窗的两个标签不等于两扇原生窗，不要求跨重启恢复选区。设计批准与人工终审分别记录。

## 二、设置与输入

#472 · 工作台设置五区、搜索快捷键与无结果、Esc 返回。英文浅色 1320×880、中文深色 400×750、重开 1440×900；沿用已有 400/1440 双主题键盘和归档记录。空配置仅 Codex 可用（9 模型），查看 Pi 不启用，手动启用 Pi 1.11.0 得 48 个。新会话选 openai/gpt-6.3-astra、Low、只读，读取 identity.txt 回答 project=amber。线程 a608b6dd、命令 f7395c0a、输入 f1fdba3a、运行 48611b30、尝试 cbde9ab3、原生 acff9228。

关闭 Pi 后目录 0、新会话仅 Codex；全部关闭可返回设置。换 Host 和空客户端保持三项关闭与中文深色，旧线程未改用 Codex。第四实例 codex-alt 保留。错误路径 error/0，清空后 ready/48，快速关开关后磁盘 false。损坏配置重读和尝试改主题后仍保留原 7 字节，恢复副本重读后四实例及深色恢复。

桌面选无效 JSON 被拒；冲突样本另存一份并保留原稿。另由隔离 Web 的 System & Storage 导出一条未发送草稿，桌面 Choose web export → Merge 显示新增 1、冲突 0，侧栏读回 Web export 23 · unsent，Run 仍为 15。

反例：英文 Pi 路径错误直接展示中文 Host 诊断，见 [安装版原图截取](pi-before.png)。rpc.ts:92 的原文由 LoginGuide 直出。修复后按未认证、空目录、目录警告、启动或其他检测错误区分，原文放在诊断详情。独立 Web 在 1440/400 复验英文提示、详情、重检与清空路径恢复 48 个模型，见 [窄窗](pi-web.png)。

修复 8dc32eaf · 正式安装 a2.6，构建 a89d87b9-cb5e-4323-bd63-46c6330a33e2，实例 aaf24ac2。400×900 原入口同一错误路径，默认[英文](installed6.png)与[中文](installed6zh.png)均正确，诊断展开见原文，重检仍报错。清空后 ready/48，关闭 disabled/0。原 15 Run 均成功，无新增。此缺陷独立复验 PASS。六项检查通过，39 文件 332 测试通过。当时回装 a2.5；后续由 a2.7 取代。

#478 · blue 首发前正选 0→1 重选 Low、反选 11→9 菜单 Esc，设置往返文本保留；amber 与 blue 双线程草稿各自恢复。自由草稿改选 amber-review，运行 3f5849bb 读到目标工作树文件。Codex 0.179.0、GPT-6.3-Astra Low 只读，线程 210d692e、输入 ce326be1、运行 c79c10ff、原生 01a2a0e3。并发选择 one.txt、mark.png，原生请求有文件引用和 input_image，模型读回 blue、winter-741 与浅色 W 绿点。独立附件目录临时只读，上传失败；恢复权限并点重试显示 30 B，移除成功。

续聊 b26c0adf 期间排队 8513992c 显示无 Run；插话 7b253e43 归原运行，读回 WAIT-DONE 与 STEER-OK，排队另起 8f05105f 返回 BLUE-QUEUE。拦截器未命中 Electron 自定义协议，35880bfe 是正常发送，未知回执记 NOT_TRIGGERED。项目级 Blue review、Blue QA 保存并插入引用后仍为 15 Run、3 委派。

### 增量复验：服务商重启与历史恢复

a2.5 实例 d71799f3，空白独立目录的 Pi Empty 为 unknown/warning/0，Codex 副实例为 unauthenticated/error/0，设置分别提示没有模型、未认证。原 Pi 在 31ae22a6 运行中关闭，尝试 545e42d8、原生 acff9228 完成读取并返回 FLIGHT:project=amber。磁盘 false，Host disabled/0，新建对话仅列可用 Codex，未改写原线程选择。

原反例：禁用时打开历史，再启用后虽已 ready/48，原回答仍缺失，刷新窗口才恢复。服务商变化不产生线程事件，缓存只接续事件而未重读原生历史。15fb68b2 按已就绪且历史不可读的绑定补取快照，不打断在途运行。

a2.7 构建 d1cf1658-6af8-47a1-b577-ccb826172fa4，Host f47451ec，X11 独立桌面 2880×1800、192 DPI、DPR 2、窗口 1440×900。设置重新启用 Pi，原线程 a608b6dd 从[历史不可读](pi7off.png)变为[两答原地恢复](pi7on.png)，无需刷新。切到父线程查看 d3 修订再返回，草稿 A、低档、只读均保留。Run / Attempt / 输入 / 回执前后 17 / 17 / 18 / 14，空目录与未授权仍分列。六项检查、39 文件 332 项已有测试通过。

### 增量复验：丢回执与工作区不可用

a2.5 同一实例，蓝色项目线程 210d692e。仅暂停独立 Host，在发送后、回执到达前重载工作台，恢复 Host 后显示送达未确认。编辑新稿后显式按原请求重试，200 回执 86bcd3e3 仍指向唯一输入 a4823be1 和运行 5e199b1f，新稿保留。此前拦截器未命中的反例不作为证据。

暂移专用 blue 目录，命令 ec687ee5 返回 409 WorktreeUnavailable，显示受阻及原稿，输入与回执均未新增。工作区缺失叠加回执中断时，仍可改稿；恢复目录后选择不再重试，二次确认保留当前草稿。重开 a2.7 仍有「退出后保留 · B」，另一线程草稿 A 未变。

## 三、阅读、查询与协作

#479 · 工作树线程 8fb08b1b 真实流式回答含代码、引用。阅读区高 576，用户从 363 上滚到 0，内容从 991 增到 1447 后仍在 0，返回底部为 871。选择正文前 24 字符引用，原稿 Review draft · retain 保留。成员 C 打开与返回、固定详情返回可用。运行记录输入 22902、缓存 22785、输出 425，费用未知，不按零元计算。

#455 · 同次命令 bcf76755、输入 2a87344b、运行 3f5849bb、尝试 b7652682。原消息 More message actions → Run details → Timeline；正式 workloom-run-details 用 command/thread/input/run 查摘要和 JSON，水位 30，线程 35 条，另外三键各 33 条。运行与桌面 Host 响应 33 条顺序及内容相同。分页 12+12+9，replace/upsert/upsert；非法 limit 退出 2，不可访问对象 3；只读核对前后 data_version 18。该次自身 MCP 水位 22，未拼入对照。

独立对照选成员 C 运行 7ac18822，尝试 6d267338。成员原消息 Timeline 取得 Host 查询响应，CLI run --json 和父线程原生 agent_query_run_details 的 structuredContent 同为水位 19、25 条，整页深比较只差 cursor，未按键重排。跨到无关验收线程 3f5849bb 返回 not_found。复查 C 无读取消费，Host 离线 CLI 退出 4、stdout 空，重启旧游标 replace 后一致。B 水位 18 的 CLI 与原生返回也有序相同（28 条），不可用模型回答的六个键代替。

#456 · 父线程 5989b9fe、运行 1054515d，逐次审批，串行委派 B/b2142ee1 和 C/dbf7e344。分别允许一次读取 identity.txt；d2 待决时 d1 仍为已提交回执。两个结果 c3bf81f6、7ac18822 共同唤醒 216da929。delegation_history 序号 1、2 为结果，3、4 为 B 两读，5 为 B 消费；C 的读取与消费仍为空。先在 Compare results 核对同一 main 基准 5735d0b5 的两份中英文正文，再将 d1 记 pending_review。同人追问 d3 沿用 B 线程，运行 0b691561；序号 6–8 依次为结果、读取、消费，原生处置 adopted。重启读回带 Release: 前缀的修订与 Blue release 底稿。采用不等于人工签字。

## 四、恢复条件

验收人补 C 列；真实提问、权限撤销、断网与未知回执分别保留，不用受控函数代替。a2.5 的测量入口仅允许专用 a2.2，时间轴实读 Not measured / Unknown；需另获测量授权或符合原合同的候选。CLI 单页本地会话上限 120 秒，正常退出、异常超时、跨入口凭据拒绝与旧 MCP 授权结束需独立实证。系统缩放已在独立 192 DPI 桌面核对，同配置重开只恢复单窗。真人事项由用户确认。

e231f98e 已撤 F5A/B，不计入剩余工作。关闭 #472 前 GitHub 开放八项，关闭后本批余四项，加上独立 Provider 专项三项，共七项。A2 真人终审另计。

构建与交付映射：在仅有文档变化的 e231f98e 上重放后，a2.6 修复 8dc32eaf 对应 8e8b8760，a2.7 修复 15fb68b2 对应 7d3e9efb。生产代码无差量。最终系统保留 a2.7，dpkg 与 Host 构建 d1cf1658 已读回。
