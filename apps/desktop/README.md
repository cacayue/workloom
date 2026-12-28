# 在 Linux x64 使用 Workloom

优先选 **deb**：安装后从应用菜单打开 Workloom。没有系统安装权限且桌面允许普通应用创建用户命名空间时，可直接运行 **AppImage**。两者都内置工作台、Host、Node 和 SQLite；Git、Codex、Pi、Antigravity（`agy`）及账号使用本机环境。

首次从 Web 切换时，先在原浏览器导出草稿和侧栏偏好。停掉 Web Host 并[备份设置、状态目录和桌面数据](../../docs/plans/2026-12-13-m1.6.1-desktop/continuity.md)。同一状态目录只允许一个 Host。

## 安装或换版本

下例以 1.10.0-rc.5 示范文件名，请替换为实际版本。以下命令在存放安装包的目录运行。首次安装前确认系统没有其他 Workloom 安装、同名菜单项、`/usr/bin/workloom`、`/opt/Workloom` 或同名 AppArmor 配置；有冲突先确认归属，不覆盖。升级仅针对本次安装，先完整退出应用、备份并保留旧包。

- **deb**：`sudo apt install ./workloom_1.10.0-rc.5_amd64.deb`。从系统菜单启动，或运行 `/opt/Workloom/workloom`。更新时安装新版本的 deb；用 `dpkg-query -W workloom` 核对版本。卸载本次安装用 `sudo apt remove workloom`，用户目录另行保留。
- **AppImage**：`chmod +x ./Workloom-1.10.0-rc.5-x86_64.AppImage` 后双击或运行该文件。文件可移到其他目录；若桌面已有 AppImage 集成工具，重新指定新的文件位置。普通桌面也可以按下节注册菜单。更新时先退出，再将入口切到新版文件；卸载只移除本次创建的菜单项、图标和镜像。

### Ubuntu 提示无法启动 Chromium 沙箱

如果启动器提示系统限制了用户命名空间（退出码 78），或终端报 `SUID sandbox helper`，请改用上面的 **deb**。若已手动注册 AppImage 菜单，先移除自己创建的入口，避免仍然启动旧镜像。管理员安装的 deb 带有专用 AppArmor 配置及自己的沙箱助手。没有安装权限时，请联系管理员。

不要关闭沙箱或修改系统安全策略。只有 FUSE 挂载失败时才可尝试镜像自带的 `--appimage-extract-and-run`；解包不能解决命名空间限制。

### 手动将 AppImage 加入当前用户菜单

将镜像放在固定位置，以下以 `$HOME/Applications` 为例。需要 `desktop-file-install`，路径中不要使用引号、美元符、百分号、反斜线、反引号或换行。已有同名文件时停止；若确认是自己注册的旧版，改用下方更新命令。

```sh
set -e
image="$HOME/Applications/Workloom-1.10.0-rc.5-x86_64.AppImage"
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
entry="$data/applications/workloom.desktop"
icon="$data/icons/workloom-appimage.png"
test -x "$image" && test ! -e "$entry" && test ! -e "$icon" || exit 1
mkdir -p "$data/applications" "$data/icons"
tmp=$(mktemp -d)
(cd "$tmp" && "$image" --appimage-extract workloom.desktop && "$image" --appimage-extract usr/share/icons/hicolor/512x512/apps/workloom.png)
install -m 644 "$tmp/squashfs-root/usr/share/icons/hicolor/512x512/apps/workloom.png" "$icon"
desktop-file-install --dir="$data/applications" --set-key=Icon --set-value="$icon" \
  --set-key=Exec --set-value="\"$image\"" "$tmp/squashfs-root/workloom.desktop"
```

镜像移位或升级后把 `image` 改成新绝对路径，确认是上面注册的 `entry`，再运行 `desktop-file-edit --set-key=Exec --set-value="\"$image\"" "$entry"`。

## 日常操作

- 桌面版 **Ctrl+N** 新建对话（网页版 **Ctrl+Alt+N**，Mac 网页版 **⌘⌥N**），**Ctrl+,** 打开设置，**Ctrl+B** 切换侧栏，**Ctrl+\\** 切换检查器。添加本地项目时使用系统目录选择器；文件预览工具栏可在文件管理器中定位文件。
- **Ctrl+W** 或关闭按钮隐藏到托盘。没有托盘宿主时最小化到任务栏。再次启动会唤回同一窗口。若允许系统通知，点击任务结束通知可回到该线程。
- **Ctrl+Q** 或左上菜单的「退出 Workloom」才会停止 Host。仍有任务或无法核对状态时先确认；取消会继续运行。
- 默认数据位于 `~/.workloom`，窗口和草稿位于 `desktop/`。独立验收时在两次启动中使用同一临时 `WORKLOOM_HOME`，同时隔离已有的 `WORKLOOM_STATE_DIR`、`WORKLOOM_SETTINGS_PATH` 覆盖。CLI 登录和工作树不随这个变量迁移。

## 从源码构建

在仓库根使用 Node 24 和锁定的 pnpm 运行 `pnpm install --frozen-lockfile`。保留本地 Web 开发入口 `pnpm dev`。

先运行 `pnpm product:version show` 核对版本。[版本与送验流程](../../docs/handbook/workflows/issue-driven-development.md#产品版本与送验)说明何时换号。

- `pnpm desktop:unpacked`：开发版入口为 `.local/desktop/<版本>/linux-unpacked/workloom`；候选与正式版在 `.local/desktop/unpacked/<版本>/` 下解包。
- `pnpm desktop:package`：只在 `.local/desktop/<版本>/` 生成当前版本的 deb 和 AppImage。deb 将预发布分隔符转成 `~`。升级验证使用保留的上一版和本次真实产物，不再构造两个版本。
- 在「设置 → 通用 → 关于 Workloom」复制版本信息或查看 GitHub 发布记录。开发版低于同目标的 RC，请用解包入口试用，不要覆盖已安装的 RC。

构建中的 Electron 主进程、preload 和浏览器工作台分别检查类型。运行时由主进程启动私有 Host，工作台固定使用 `workloom://app`。首次构建需取得 Electron、AppImage 和 FPM 工具。制品只写到本地。
