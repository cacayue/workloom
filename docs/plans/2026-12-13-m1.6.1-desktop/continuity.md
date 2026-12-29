# 换到桌面与离线恢复

## 第一次换用桌面

1. 在原浏览器、原地址打开新版 Web，进「设置 → 系统与存储 → 草稿与侧栏偏好」，点「导出 JSON」。核对草稿数，保护明文文件。原浏览器的数据保持原样。
2. 等当前回合结束。确认待提交、待受理或待审批的结果后，退出 Web Host。按下节备份。桌面与 Web 使用同一状态目录时只能启动一个 Host；若提示被占用，先找出写入者并退出，别删锁或登记文件。无法确认旧进程已停止时只在独立、停写时取得的副本上验证。
3. 在桌面打开同一设置行，选择文件。核对新增、冲突副本、重复、失效引用与偏好数。点「取消」不导入；点「合并」后检查侧栏中的草稿和置顶项目，重开后再核对一次。

v1 文件（最多 5 MiB）携带未发正文、引用、已上传附件的标识，以及置顶对话、置顶项目和项目折叠状态。缺失的项目、工作树、对话或附件不自动改绑；回原浏览器核对后重试。附件本体、主题、语言与其他 Host 设置随数据目录迁移。文件不包含账号配置、待确认的请求、运行权限、模型选择或线程历史；需要时重新选择模型与权限。既有输入与新输入冲突时，原输入留在原处，导入内容另存草稿。

## 升级前备份，失败时从副本重开

用旧包完成任务并**退出 Workloom**，不是关窗。核对无后台 Host、CLI 或其他写入者，再保存旧安装包和备份。默认路径为 `~/.workloom`；改过环境变量时以原启动环境及「系统与存储」显示的真实路径为准。不要把副本放在源目录、Git 工作树或共享目录内。

```sh
set -e
umask 077
home=${WORKLOOM_HOME:-"$HOME/.workloom"}
state=${WORKLOOM_STATE_DIR:-"$home/state"}
settings=${WORKLOOM_SETTINGS_PATH:-"$home/settings.json"}
test -f "$state/host-state.db"
backup=$(mktemp -d "$HOME/workloom-backup.XXXXXXXX")
cp -a -- "$(realpath -e -- "$state")" "$backup/state"
if test -f "$settings"; then cp -L -- "$settings" "$backup/settings.json"; fi
if test -d "$home/desktop"; then cp -a -- "$(realpath -e -- "$home/desktop")" "$backup/desktop"; fi
printf '备份目录：%s\n' "$backup"
```

状态目录包含数据库及其旁文件、附件、原生会话登记和 Pi 会话；`desktop` 包含窗口状态与本机草稿。若入口为软链，先将三个来源改成真实目录或文件；另存任何外置挂载的数据。项目、工作树与 CLI 自管账号及原生历史仍在原路径，勿把备份当作这些位置的副本。

升级失败就退出新包，保留故障目录。把上一步的 `backup` 指向与**旧包**配套的备份，另建恢复目录。不要让旧二进制直接打开已迁移的库。

```sh
set -e
umask 077
test -f "$backup/state/host-state.db"
restored=$(mktemp -d "$HOME/workloom-restore.XXXXXXXX")
cp -a -- "$backup/." "$restored/"
env WORKLOOM_HOME="$restored" WORKLOOM_STATE_DIR="$restored/state" \
  WORKLOOM_SETTINGS_PATH="$restored/settings.json" "$old_executable"
```

`old_executable` 是保留的旧 AppImage 或已恢复的旧 deb 可执行文件。先在隔离副本上比对线程 ID、附件内容、工作树、原生会话绑定、已完成审批终态和桌面草稿。绝对路径变动会影响工作区及 CLI 续接；恢复原路径、切换默认数据目录前先停机并保留两份数据。若历史或审批不可对账，停止写入，不重发输入。

## 菜单启动找不到工具

应用先沿用实例中明确配置的 CLI 路径，其余保留继承 PATH 中排在首个系统目录（/usr/local/bin、/usr/bin 或 /bin）之前的绝对路径，再按交互式登录 shell 的 PATH 查找，最后补齐继承路径。探测失败时沿用继承路径。登录探测只取 PATH，限 1.8 秒；不会把登录环境中的账号配置带入应用。Git 缺失时按启动提示安装并重启。Codex、Pi、Antigravity（`agy`）在「设置 → 提供商」逐个查看状态、指定可执行文件绝对路径并重新检测。要在 CLI 原有账号环境中完成登录。找到文件、检测认证、真正完成回合是三次不同的核对。
