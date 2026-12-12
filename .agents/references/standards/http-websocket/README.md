# HTTP 与 WebSocket：原始标准节选

Workloom 的应用规则仍以[技术栈](../../../../docs/architecture/01-technology-stack.md)和[首跑范例](../../../skills/workloom/workloom-host/references/host-first-run.md)为准。以下正文来自 IETF RFC Editor，保留原文、编号及版权声明；只选取与 Workloom 现有方向有关的段落。

| 任务 | 离线阅读 |
| --- | --- |
| 判定方法语义、重试条件和文件条件请求 | [RFC 9110 原文节选](rfc9110-selected.txt)：§8.8 验证器、§9.2.2 幂等方法、§13.1.1–2 条件请求、§14.2 Range、§15 所列响应码。 |
| 判定升级、分片、心跳和关闭 | [RFC 6455 原文节选](rfc6455-selected.txt)：§4.2 服务端握手、§5.2/4/5 帧与控制帧、§7.1/2/4 关闭流程与状态码、§10.1–2 安全边界。 |

HTTP 方法的幂等语义与应用命令去重分开检查。WebSocket 握手、传输存活和关闭码不替代逐动作授权、快照游标或回合取消确认。协议层不定义 Workloom 的重连时机和数据恢复策略。

节选遵循 [IETF Trust Legal Provisions](https://trustee.ietf.org/documents/trust-legal-provisions/tlp-5/)；逐组来源见[来源清单](../SOURCE.json)。
