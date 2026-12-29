---
milestone: A2
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/762
---
# 桌面启动时识别终端工具链

## 验收标准
精简 PATH 启动桌面，Host 派生的 bash -lc 能使用用户终端的 Node 执行 pnpm flow。已有优先工具目录不被覆盖，探测失败仍可使用继承环境。只读取 PATH，不导入登录凭据。

## 执行步骤（Tasks）
在 desktopEnvironment 统一解析交互登录路径，沿用限时和 AppImage 过滤。不修改驱动、用户配置或已有进程。

## 验收证据
首次失败：系统 Node 22.22.1 加载 flow-context.mts 抛 ERR_UNKNOWN_FILE_EXTENSION。旧探测 bash -lc 返回系统 Node，交互登录可找到 Node 24.21.0。

本地候选：精简 PATH 和当前会话经 desktopEnvironment → bash -lc 均选中 Node 24.21.0，pnpm flow 输出分支。显式前缀保留；不支持的 shell 沿用系统 PATH，复现原错。check:fast 通过。待安装版新会话核对 node -v 与 pnpm flow。

## RC.16 复核 · 转入 A2

PR #763 的独验 path.log 已覆盖精简路径、显式前缀和回退。RC.16 的 installed.log 使用安装版 Host 的 PATH 另起 shell，Node 24.21.0 和 pnpm flow 正常。

下一步：在精简 PATH 启动的安装版新会话内，让 Host 实际派生 bash -lc，读回 Node 24.21.0 与 pnpm flow 分支，排除仅外部复用 PATH 的差异。
