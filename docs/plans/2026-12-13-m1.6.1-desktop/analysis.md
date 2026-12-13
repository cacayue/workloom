# T3 桌面实现：哪些机制值得移植

调研基线：[T3 Code 66cc44d75b](https://github.com/pingdotgg/t3code/tree/66cc44d75b95b76933443b6864054a5354d52c27/apps/desktop/src)（主仓 Reference/agent-runtimes/t3code），Workloom adfae271。以下是固定版本的源码追踪，不代表运行实测。T3 路径相对 apps/desktop/src；工作树不复制上游。落实方式见 [PLAN](PLAN.md)。

## 从点击图标到第一条消息

1. **先确定身份，再开窗。** app/DesktopApp.ts:369–444 安装 shell 环境、设置 userData、等待 Electron ready、启动本地后端；app/DesktopClerk.ts:112 请求单实例锁。单实例只挡第二个壳，挡不住手动启动的 Web Host。Workloom 要分别处理应用实例和数据目录写入权。
2. **后端是受托管的进程。** backend/DesktopBackendConfiguration.ts:568–590 用 process.execPath、ELECTRON_RUN_AS_NODE 和 fd 3 传启动信息；:832–857 组装引导凭据和就绪配置。DesktopBackendManager.ts:464–479 编码启动数据，:273–278、378–396 区分本次 PID、地址和 HTTP 就绪。不能看见端口可连就认定是自己的 Host。Workloom 先复用运行时，单独验证 node:sqlite、迁移与子进程；不复制多环境池。
3. **窗口有稳定地址。** electron/ElectronProtocol.ts:15–27、112–131、166 区分开发与生产 scheme 和 app 主机。window/DesktopWindow.ts:465–510、795–819、932 装载受限页面、约束新窗口和导航。preload.ts:106、250–292 提供选目录、外链、菜单等具体操作；ipc/DesktopIpc.ts:121、158、193 验证发送方和主 frame。Workloom 应复用业务协议，不把原生权限下放给 Markdown、HTML 预览或任意子框架。
4. **登录环境是独立问题。** shell/DesktopShellEnvironment.ts:719–750、819–828 先应用缓存再探测和发布变化。Workloom 首版只补发现 CLI 必需的路径，显式实例路径优先，失败给出可操作诊断；不引入环境缓存、整份 shell 输出或凭据副本。

## 关闭、故障与分发

- backend/DesktopBackendManager.ts:1154–1230 在意外退出后调度重启，复核 desiredRunning，主动停止撤销重启。app/DesktopLifecycle.ts:112–113、284–309 区分主动退出和显示服务断开。**Linux 最后一个窗口关闭默认退出**；Workloom 选择隐藏到托盘，保留原窗口和运行中的任务，不能把这项描述为 T3 原行为。
- app/DesktopLegacyLocalStorage.ts:81–82 按旧 Chromium 目录和 origin 读取数据。这不等于浏览器中的 Workloom 数据天然可见。只允许用户从原 Web 入口主动导出，桌面预览后导入，不扫描浏览器配置目录。
- [上游打包脚本](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/scripts/build-desktop-artifact.ts#L2970) 第 169、2964–2970 行以 AppImage 为 Linux 默认目标并附带 deb；3659–3669 校验 app.asar 自包含，3839 使用已构建客户端，4133–4149 调用 electron-builder。上游 apps/desktop/package.json:26、41 使用 Electron 44.10.1、electron-builder 26.16.1，作为候选而非已验证的 Workloom 依赖。只借鉴分阶段装配与离线校验，不移植其更新服务、WSL、远程连接或品牌资源。

## Workloom 最容易断开的四处

| 当前事实（仓库相对路径） | 直接套壳的后果 | 验证点 |
| --- | --- | --- |
| apps/desktop/vite.config.ts:18 开发代理；src/api/orpc-client.ts:40 使用页面 origin；src/features/thread/thread-index.ts:50 和 use-thread-stream.ts:63 使用 EventSource | 只改 RPC 地址会导致列表或线程静默停止刷新 | 生产包同时走两条流，断线按游标恢复，验证上传与下载 |
| apps/server/src/transport/http/write-guard.ts:4–40 限制回环来源；http-server.ts:130–145 返回实际监听地址 | 自定义来源直连写入遭拒；放宽全局校验会影响 Web | 桌面专属会话与 Web 校验分开，拒绝错误来源和过期会话 |
| apps/server/src/shared/runtime-paths.ts:4–16 与 apps/desktop/src/features/thread/draft-store.ts:58 分别管理磁盘和 localStorage | 线程能打开不代表草稿还在 | 既有库、附件、未发草稿、偏好分别读回 |
| apps/server/src/host-program.ts:38–78 注册三驱动；persistence/host-state-db.ts:3 使用 node:sqlite；apps/server/package.json 的 build 复制 drizzle 和 build-id | 只打包 JS 可出现窗口正常但数据库或驱动无法启动 | 从无源码目录、无开发 PATH 的菜单启动，核对实际资源路径和驱动 |

## 封装时发现的差异

- electron-builder 26.16.1 的 `app-builder-lib/out/targets/appimage/AppImageTarget.js` 会给旧工具生成关闭沙箱的启动参数。即便用 1.0.3 静态运行时和空参数，`appImageUtil.js` 生成的 AppRun 仍会在用户命名空间探测失败时关闭沙箱。因此在 `afterPack` 中放入本仓 AppRun，利用该静态工具将应用目录覆盖到模板目录的顺序。工具升级时从最终镜像读回 AppRun 与 desktop 的 Exec，不能只查配置。
- 本机 Electron 分发文件含 0777 的主程序和沙箱助手，直接封装后仍可被其他用户改写。组装完成后只处理独立复制的目录与常规文件，统一为 0755 或 0644。deb 的 postinst 在安装路径按系统能力配置自身助手和专用 AppArmor 配置；AppImage 需要系统允许创建用户命名空间。
- deb 采用 `LinuxTargetHelper.getSanitizedVersion` 的预发布版本转换：`1.6.1-rc.1` 为 `1.6.1~rc.1`，低于 `1.6.1`。这是同源代码的两次封装，用于验收系统包升级；旧库迁移需另取停写副本。

## Ubuntu 26.04.1 上的 AppImage 限制

1.6.1 双版本在含空格目录都进入 Chromium 后以 133 退出。该机允许创建用户命名空间，但 AppArmor 的 `apparmor_restrict_unprivileged_userns` 为 1；`unshare --user --map-current-user /bin/true` 被拒绝写入 UID 映射。只检查系统开关会遗漏实际限制。移动镜像或解包都不能让普通用户持有特权助手。

1.6.2 在限制开启且当前用户映射失败时，于 Electron 启动前提示对应的 deb 文件名和菜单入口，保留原来的沙箱要求。桌面提示使用系统的 Zenity、KDialog 或 xmessage；终端始终可读到同一原因。受限机器走 [deb 安装路径](../../../apps/desktop/README.md)，AppImage 窗口、移动与重开仍需在允许用户命名空间的 Linux 验真。
