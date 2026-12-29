---
title: "#455 · 安装版 2017f59e"
cols: 2
---
2026-12-22 15:24–15:26 上海。Workloom 1.10.0~a2.2，构建 0ae4b733。真实桌面可运行，发送链路待验。

## 桌面与重启 · PASS
空环境、私有 HOME 和 XDG、独立 Xvfb，WORKLOOM_HOME=$HOME/.workloom-a2-455。两次运行 /opt/Workloom/workloom --a2-measurements，保留沙箱。1320×880 窗口由深切浅，重启保留浅色，点回草稿恢复文字，再切深色。

两次 Ctrl+Q 均退出 0，授权目录消失，两端口均已释放。[浅色发送尝试](probefull.png) · [重启](restartfull.png) · [恢复草稿](draftfull.png) · [深色](dark.png)

## Host 与 CLI · 部分验证
Host 日志与发现文件一致，实例 a8cdda6c → e2d93c55，构建不变。18 条迁移。首轮 42 点，两轮累计 84 点：Host 52、持久化 24、运行时 8。

包内 workloom-run-details command 随机 UUID --json 退出 3，符合不存在时的返回；重启实例 IPC 在监听。未认证 /healthz 返回 401。认证健康 200 和 CLI 正向详情仍 UNVERIFIED。

## 发送 · NOT_TRIGGERED {span=2}
输入隔离文本并点击发送，界面显示 No model ready，文本仍为草稿。未产生原消息、首发拒绝或 click 测点。需验收负责人提供有可用模型的隔离环境，以真实命令核对原消息、拒绝即时读回、CLI 详情与点击事件。运行详情双主题及人工终审仍待验。
