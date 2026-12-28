---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/692
---

# 统一菜单与工作台快捷键 · 本地编号 2026122809

[P1.2](../plans/2026-12-27-architecture/migration.md)，基线 b4a1da32（已采用 #690）。

## 验收标准

- [x] C03：四命令菜单、键盘、提示和设置一致；禁用、组合输入、长按与项目面板回焦无回退。
- [x] C04：热切换语言和主题保留工作台状态与连接。

## 执行步骤（Tasks）

- [x] 统一命令定义并隔离自验。
- [x] 独立验真后决定合入。

## 验收证据

2026-12-28 自验，代码 f2479ef7。证据目录 `~/.local/share/agent/artifacts/MyAgent/p12-692/`。Linux 隔离 HOME、Host 和私有非 Git TMPDIR；Electron 44.10.1 解包副本借用本机 Chrome 沙箱助手，Host build ID 6ff0df4b-da90-4407-b8e3-e92ce74c0e11。Web 为 Chrome + Vite + 独立 Host。UI 偏离：无。

- C03：`actions.jsonl` 中 electron4 executions、web4 executions 为调用点观测：侧栏开关、右栏开关、新建、设置共六次。Electron 键盘未重复发菜单 IPC；另调用真实 MenuItem.click，逐项收到一次 IPC。650px Web、690px Electron 收起抽屉后回到对应按钮。原生菜单与四处提示、只读设置同键；Mac Web 为 Linux Chrome 模拟 MacIntel 和 Meta，未做 macOS 实机验收。
- 首败：16f2b7bf 长按 Ctrl+B 1.1 秒收到 13 次 IPC；eb988698 筛选菜单及应用菜单可与设置叠开；f2e8504b 输入框吞 Ctrl+B，组合时 Ctrl+, 误开设置。最终仅四键交给渲染端判断；同条件长按只执行一次，两个菜单均不叠开，输入框可切换，CDP 组合输入时 Ctrl+, 未开设置。原生菜单点击和通知仍走 IPC。
- 项目面板：Web 隔离目录登记一次，已登记禁用时再确认无新增 POST；Electron 新建隔离项目后回到输入框。取消回到添加按钮，面板中不切侧栏。登记和新建在渲染端统一前核验，最终候选复核取消和互斥。
- C04：中英及明暗切换保留设置入口节点，Web stream 请求数 6 → 6，Electron 未新增 stream，原生菜单同步中文。见 zh4、switch4 与 electron-zh.png。
- 首次脏树打包、解包沙箱与 Knip 失败见 build.log、native.log、check.log；提交后打包、使用隔离副本和恢复类型复用。默认并发 P15 缓存属性测试两次超过 5 秒（test2.log、test3.log）。最终 pnpm run check 六项通过，pnpm test --maxWorkers=2 原时限 43 文件 436 项通过（check4.log、test4.log）。

### C03 独验退回与复验（7f67bd12）

独验 `verify692-independent/record.jsonl` 132–134 行：Chrome 抢走 Ctrl+N 并另开窗口，先前页面注入不足以证明系统可达。另复现筛选菜单点击后立即按 Ctrl+, 叠开设置，焦点尚在触发器，甚至还没有 aria-expanded。改为从主键按下至菜单状态回调标识打开过程，并检查展开中的触发器与菜单本身。

新增证据在上述目录的 `recheck/`。Linux X11 系统实键从搜索框进入输入框，Chrome Ctrl+Alt+N 保持一个页面，Electron Ctrl+N 保持一个窗口。两端调用点均为 new、sidebar 两次、surface 两次、settings；无键盘重复 IPC。点击筛选立即按 Ctrl+, 各 3 次均只留菜单，Esc 后设置可用。AltGraph、组合、重复标志事件不新增调用。见 before、after-web、paired。MacIntel 模拟 ⌘⌥N，见 after-mac；不代替 macOS 实机。

#690 回归：单独主库缺独立删除证据被拒（ehost），配套复制 verify-return-dfc199fb 的主库和删除证据后，Host 70b2cb5c-15e4-450f-bf08-96206d1122b1 读到 North-718 原问原答，答复与原证据逐字一致。返回直接输入得到 D31x，保留搜索词。全检 6/6，两个 worker 原时限 436/436。C04 复用原独验。

### C03 第二次退回：Electron 组合输入（5a80a258）

旧包 7f67bd12 的窗口级菜单开关随按键事件切换，快速松键时原生加速键仍可能触发。Linux X11 重载后只订阅一次，CDP 建立组合态，再用 xdotool 发送 Ctrl+,。按 80、10、1、0 ms 顺序，旧包原生 settings IPC 增量为 0、0、1、1，渲染命令均为零，复现独验 verify692-second/ime.log。筛选菜单也有相同 IPC 增量。

5a80a258 解包版 Host cd3a5430-2be8-4fe2-8287-10fb5b7bd0f9。四项菜单保留显示，不注册原生快捷键，并排除加速键回调。两组四档均无命令、无 IPC，组合态保留编辑器焦点，筛选菜单未叠开设置。正常四键每按一次执行一次，长按 Ctrl+B 1.1 秒只切换一次。弹出应用原生子菜单后 X11 鼠标点 Settings，收到一次 settings IPC，设置打开。仅 Linux 实测。见本地 p12-692/ime/ 的 base、final、mouse、popup.png。全检 6/6，两个 worker 43 文件 436/436。Web 与 C04 复用独验。

### 独立复验通过（c176e029）

Linux Electron 44.10.1 打包版（产品 5a80a258）在组合输入及筛选菜单下各测 80、10、1、0 ms，八次均无渲染命令、无 IPC、无误开。正常四快捷键各执行一次，长按 Ctrl+B 1.1 秒仅切换一次，鼠标点四个原生菜单各收到一次 IPC。复用此前 Chrome 实键、正文返回与 C04 独验证据。MacIntel 为模拟，未验 macOS 实机。证据见本机 `~/.local/share/agent/artifacts/MyAgent/verify692-third/answer.html`。
