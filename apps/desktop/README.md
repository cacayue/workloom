# 在 Linux x64 使用 Workloom

优先选 **deb**：安装后从应用菜单打开 Workloom。没有系统安装权限且桌面允许普通应用创建用户命名空间时，可直接运行 **AppImage**。两者都内置工作台、Host、Node 和 SQLite；Git、Codex、Pi、Antigravity（`agy`）及账号使用本机环境。

首次从 Web 切换时，在原浏览器、原地址打开「设置 → 系统与存储 → 草稿与侧栏偏好」，导出 JSON 并妥善保存。退出 Web Host，按[现行指引](#升级前备份失败后从副本试恢复)备份，再在桌面同一设置项选择文件、预览并合并。重开后，从侧栏「未发送草稿」打开原稿，并核对置顶项。遇到冲突可查[草稿合并规则](../../docs/plans/2026-12-13-m1.6.1-desktop/continuity.md#第一次换用桌面)，不要沿用该历史文档里的备份命令。同一状态目录只允许一个 Host。

## 安装或换版本

下例以 1.10.0-rc.5 示范文件名，请替换为实际版本。以下命令在存放安装包的目录运行。首次安装前确认系统没有其他 Workloom 安装、同名菜单项、`/usr/bin/workloom`、`/opt/Workloom` 或同名 AppArmor 配置；有冲突先确认归属，不覆盖。升级仅针对本次安装，先完整退出应用、[备份并保留旧包](#升级前备份失败后从副本试恢复)。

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
- 安装版默认数据位于 `~/.workloom`，窗口和草稿位于其下的 `desktop/`。试恢复按下节启动；只换 `WORKLOOM_STATE_DIR` 仍会共用 HOME 下的删除记录和桌面数据。更换 WORKLOOM_HOME 不会迁移 CLI 登录或工作树。

## 升级前备份，失败后从副本试恢复

**恢复历史需要主库，也需要同一安装最新的独立删除记录。** 两者可能分处不同目录。旧备份能打开，不代表它知道备份后删过什么。以下步骤只适用于已停写、版本匹配的隔离试恢复。只在新目录启动副本，不覆盖原库，也不适用于仍有任务写入时的生产回退。

### 先停写，再取同一时点的副本

1. **记下来源。** 保存原安装包、版本、Host 构建与包来源，记录本次安装和要核对的线程、审批、附件等。用原启动环境和「设置 → 系统与存储」的本机路径核实下表；当前终端变量不一定与菜单或 Web Host 相同。用 `realpath -e` 核对软链目标，用 `findmnt` 核对相关挂载（含外置盘和绑定挂载），记下真实路径及来源。盘未挂上或路径归属不明时停止。

   | 数据 | 安装版默认位置 |
   | --- | --- |
   | 工作台 HOME（`WORKLOOM_HOME`） | `~/.workloom`；下文的 HOME 指工作台目录，不是 Linux 登录家目录 |
   | 主库、旁文件和附件（`WORKLOOM_STATE_DIR`） | 工作台 HOME 下的 `state/`：`host-state.db`、现有的 `-wal`、`-shm` 等旁文件，以及 `attachments/` 等状态数据 |
   | 设置（`WORKLOOM_SETTINGS_PATH`） | 工作台 HOME 下的 `settings.json` |
   | 桌面窗口与本机草稿 | 工作台 HOME 下的 `desktop/` |
   | 独立删除记录 | 工作台 HOME 下的 `conversation-deletions.json`，即使 state 已外置也在这里取 |

2. **确认无人再写。** 即使关闭「重启后自动续跑」，已排队但尚未创建运行（Run）的普通消息，重开后仍可能首次执行。等在途、排队和待审批任务处理完，用 **Ctrl+Q** 或「退出 Workloom」退出桌面；关窗不算。停止使用这些目录的 Web Host、后台任务和 CLI 写者，并核对进程已退出、主库及挂载目标没有打开的写入句柄（如用 `lsof` 辅助）。不能确认就不要复制或强行解锁。复制期间保持停写，不手动丢弃 SQLite 旁文件。
3. **复制到私有目录。** 以下命令用于已经建立归档身份的安装。先填原实例的绝对路径；默认布局可保留前两行，外置状态或设置须改成实测路径。备份父目录必须是已存在的本机私有目录，位于所有源及其挂载别名之外，不在 Git 工作树或共享目录。设置或桌面目录只有在确认原来就不存在时才可省略。状态与桌面的复制范围不能包含彼此或备份目录。

命令会解析顶层软链。遇到内部软链等特殊文件时先停，由数据负责人核实外置目标，另备普通文件或目录副本，不能留下指回源的链接。

```sh
(
  set -eu
  umask 077
  home="$HOME/.workloom"
  state="$home/state"; settings="$home/settings.json"
  backup_parent='/填写/已核实的私有备份父目录'

  home=$(realpath -e -- "$home")
  state=$(realpath -e -- "$state")
  backup_parent=$(realpath -e -- "$backup_parent")
  test -d "$backup_parent" && test -f "$state/host-state.db" || exit 1
  case "$backup_parent/" in "${home%/}/"*|"${state%/}/"*) exit 1;; esac
  evidence=$(realpath -e -- "$home/conversation-deletions.json")
  test -f "$evidence"

  backup=$(mktemp -d -- "$backup_parent/workloom-backup.XXXXXXXX")
  copy_tree() {
    dir=$(realpath -e -- "$1")
    test -d "$dir"
    case "$backup/" in "${dir%/}/"*) exit 1;; esac
    special=$(find "$dir" ! -type d ! -type f -print -quit)
    test -z "$special" || { printf '请先核对：%s\n' "$special" >&2; exit 1; }
    cp -a -- "$dir" "$2"
  }
  copy_tree "$state" "$backup/state"
  if [ -e "$settings" ] || [ -L "$settings" ]; then
    file=$(realpath -e -- "$settings")
    test -f "$file"
    cp -- "$file" "$backup/settings.json"
  fi
  if [ -e "$home/desktop" ] || [ -L "$home/desktop" ]; then
    copy_tree "$home/desktop" "$backup/desktop"
  fi
  cp -- "$evidence" "$backup/conversation-deletions.json"
  printf '备份完成：%s\n' "$backup"
)
```

核对主库、停写时存在的旁文件、附件、设置、桌面数据及删除记录都已复制，并把路径清单和旧包来源一起留存。未复制完成的目录不能用于恢复。项目、工作树、Linux 账号下的 CLI 登录和 CLI 自管原生历史不随备份迁移。

### 试恢复前，先核对主库与删除记录的来源

退出失败的新版，确认 Host 已停，保留故障目录、旧包和原备份。用与备份库格式匹配、**确实支持独立删除记录核验和重放**的旧安装包试读；只有不支持该机制的旧包时先停。不要让旧包打开已经升级的原库。

请数据负责人在停写副本上只读核对主库 `conversation_archive_identity.store_id` 和独立记录的 `storeId`。身份相同只能说明同源，不能说明记录最新。

- **已有归档身份：** 从已停写的原实例 HOME 或有连续保管记录的同源备份取得最新可信的 `conversation-deletions.json`。核实它覆盖备份后的全部删除和禁止重新导入记录，不能只看文件时间。缺失、损坏、落后、身份不符或无法确认时，停在启动前，保留现场；不拼凑、补造或删除记录。
- **主库早于删除记录：** Host 会在提供服务前清理试恢复副本中已删的内容。先确认清理范围并取得许可；不能接受这项清理就不要启动。切勿把删除记录一起退回到删前版本。
- **无归档身份：** 确认是全新安装且没有旧数据才按正常首次启动处理；无身份且无记录也可能是支持首次迁入的历史库，须先独立确认来源和版本，并保留已有删除与禁止导入事实。旧开发库 v0 含 `outbox_dispatches` 或 v1 含 `thread_inputs` 会被归档后重建为空库，这不能恢复历史。若没有身份却已有记录，可能是首次初始化写出文件、数据库身份尚未提交就中断，也可能选错目录或拿到来源不明的旧库。保留两份材料，不试启动、不改身份；由数据负责人查清来源后只在另备副本上重建并复核。

### 用新 HOME 启动并读回

仅在来源和版本已核实、备份时无待跑任务、可确认重开不会自动续跑或派发时继续；修改 HOME 不会隔离仍指向真实项目、工作树或账号的外部路径。填入已核实的备份目录、最新可信记录、私有恢复父目录和匹配版本可执行文件的绝对路径。恢复父目录须在原数据、失败目录、备份及其挂载别名之外。用保留的 AppImage 或已具备该版本运行条件的 deb 可执行文件，不用菜单入口。

```sh
(
  set -eu
  umask 077
  backup='/填写/已核实的备份目录'
  latest='/填写/同源最新可信记录的绝对路径'
  restore_parent='/填写/已核实的私有恢复父目录'
  old_executable='/填写/匹配版本的可执行文件'

  backup=$(realpath -e -- "$backup")
  latest=$(realpath -e -- "$latest")
  restore_parent=$(realpath -e -- "$restore_parent")
  test -f "$backup/state/host-state.db" && test -f "$latest" || exit 1
  case "$old_executable" in /*) ;; *) exit 1;; esac
  test -f "$old_executable" && test -x "$old_executable" || exit 1
  case "$restore_parent/" in "${backup%/}/"*) exit 1;; esac
  special=$(find "$backup" ! -type d ! -type f -print -quit)
  test -z "$special"

  trial=$(mktemp -d -- "$restore_parent/workloom-restore.XXXXXXXX")
  cp -a -- "$backup/state" "$trial/state"
  if [ -f "$backup/settings.json" ]; then cp -- "$backup/settings.json" "$trial/settings.json"; fi
  if [ -d "$backup/desktop" ]; then cp -a -- "$backup/desktop" "$trial/desktop"; fi
  cp -- "$latest" "$trial/conversation-deletions.json"
  printf '仅打开试恢复目录：%s\n' "$trial"
  env -u WORKLOOM_STATE_DIR -u WORKLOOM_SETTINGS_PATH WORKLOOM_HOME="$trial" "$old_executable"
)
```

- **打开后先核路径，再核内容。** 在「设置 → 系统与存储」核对主库、附件和设置均指向本次打印的试恢复目录。比对线程 ID、未删历史、审批终态、父子线程或分叉关系、附件内容、本机草稿、相关导入批次和原生会话绑定。对已知删除的线程核对原链接、查找和引用均不能读出；需验重新导入时，只在另备隔离演练中使用对应的脱敏样本，核对仍被拒绝。不要发消息、重提审批或继续执行来弥补缺口。
- **失败就退出。** 桌面可能只报告 `Host exited: 1`，这条消息不能单独说明原因。选「退出」，在本机留存终端里的 Host 报错和试恢复路径，不重试猜配。隔离变量只作用于本次命令；失败或退出后不要点菜单或直接运行包，否则可能打开默认 HOME。修正依据后用本节从另一空目录重验。即使读回成功，也保留原目录、故障目录和备份，不把试恢复副本覆盖回去。

## 从源码构建

在仓库根使用 Node 24 和锁定的 pnpm 运行 `pnpm install --frozen-lockfile`。保留本地 Web 开发入口 `pnpm dev`。

先运行 `pnpm product:version show` 核对版本。[版本与送验流程](../../docs/handbook/workflows/issue-driven-development.md#产品版本与送验)说明何时换号。

- `pnpm desktop:unpacked`：开发版入口为 `.local/desktop/<版本>/linux-unpacked/workloom`；候选与正式版在 `.local/desktop/unpacked/<版本>/` 下解包。
- `pnpm desktop:package`：只在 `.local/desktop/<版本>/` 生成当前版本的 deb 和 AppImage。成功后释放本次暂存目录。开发版按下述规则轮换；RC、正式版和历史备份不参与轮换。deb 将预发布分隔符转成 `~`。升级验证使用保留的上一版和本次真实产物，不再构造两个版本。
- 在「设置 → 通用 → 关于 Workloom」复制版本信息或查看 GitHub 发布记录。开发版低于同目标的 RC，请用解包入口试用，不要覆盖已安装的 RC。

### 开发版留存与回滚

首次用 `pnpm desktop:retention list` 盘点本地目录、分配字节数和保护原因。只管理本流程新生成的开发版本，未登记的同名目录不会被覆盖。由验收人员按完整版本号登记：

- 当前使用的版本：`pnpm desktop:retention current VERSION`。换版前先确认可正常启动并核对桌面与 Host 的构建标识。
- 完成回滚实测的版本：`pnpm desktop:retention verify VERSION`。保留最近登记的两个非当前回滚版；登记只记录人工结果，不替代实测。
- 验收开始前：`pnpm desktop:retention pin VERSION`；结束后用 `pnpm desktop:retention unpin VERSION` 解除额外保护。保护中的同名版本不能覆盖。

成功发布后保留最新候选，核对受管旧版目录清单，用 Linux lsof 检查占用；有变动、在用或无法判定时保留。升级和数据回退仍按上文备份流程执行。

开发版打包失败时保留日志和最近一份完整现场。发布前收到 SIGTERM、SIGINT 或 SIGHUP 时，等待在途构建步骤结束，按失败处理。下次成功后清掉未变动且空闲的失败现场，保留日志。SIGKILL 等强杀遗留和未登记目录仅列出。

构建中的 Electron 主进程、preload 和浏览器工作台分别检查类型。运行时由主进程启动私有 Host，工作台固定使用 `workloom://app`。首次构建需取得 Electron、AppImage 和 FPM 工具。制品只写到本地。
