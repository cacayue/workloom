---
title: "#455 · 2017f59e 首发拒绝复验"
cols: 2
---
解包 workloom_1.10.0-a2.2_amd64.deb，构建 0ae4b733-7eeb-4596-bc12-5cd3ceae8d09。私有 IPC 与健康 200 的构建、实例一致。每次使用独立空 HOME，WORKLOOM_HOME 指向其下 .workloom-a2-455，state 和 measurements 为 0700，无路径覆盖。

## A 显式开启 · PASS
包内 Electron Node 模式 fork bin/main.js --desktop-host --a2-measurements。实例 b52a6039，命令 e845f60d，codex/test、只读、随机未注册项目。POST /api/threads/launch 收到响应头后立即 POST /api/run-details/query，按 command 查，无等待、无重试。

409 ModelUnavailable → 200；包内 CLI 退出 0。两端同一 rejection b37d360f，水位 0，仅 stage、reason、observed_at_ms。停机后测量库 29 点，业务库 18 条迁移。第二 Host 返回 HOST_BUSY。

## B 默认与权限 · PASS
省略开关，实例 f3b9905c，命令 0a209543：同类 409 → 404，CLI 3，测量目录空，18 条迁移。两组无认证 HTTP 均为 401。

实例 883bea59，命令 b8c27b58 即查 200。移走本轮 CLI 授权文件后，新查及旧游标均退出 3，旧游标无标准输出；恢复后退出 0。此项仅验证本地凭据缺失，不涵盖业务会话撤权。

## C 证据边界 {span=2}
Host 清除 ELECTRON_ 后，同包 worker 由 workerData 启动写入，主入口受 isMainThread 限制。实际写入和读回成功，未观察到重复 Host。查询等待已入队拒绝的批次确认；本次未量到等待分支是否命中。

NOT_TRIGGERED：空环境先拒绝模型，原 WorktreeUnavailable 需有可用模型的隔离环境。UNVERIFIED：app.asar 静态核对运行详情文案、版本和参数门控、预加载透传、渲染端默认关闭及 sandbox: true。解包 sandbox 非 root 4755，安装后由用户终审实际入口和点击测点。根 check 和 344 测试沿用主线报告。
