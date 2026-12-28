---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/692
---

# 统一菜单与工作台快捷键 · 本地编号 2026122809

[P1.2](../plans/2026-12-27-architecture/migration.md)，基线 b4a1da32（已采用 #690）。

## 验收标准

- [ ] C03：四命令菜单、键盘、提示和设置一致；禁用、组合输入、长按与项目面板回焦无回退。
- [ ] C04：热切换语言和主题保留工作台状态与连接。

## 执行步骤（Tasks）

- [x] 统一命令定义并隔离自验。
- [ ] 独立验真后决定合入。

## 验收证据

2026-12-28 自验，代码 f2479ef7。证据目录 `~/.local/share/agent/artifacts/MyAgent/p12-692/`。Linux 隔离 HOME、Host 和私有非 Git TMPDIR；Electron 44.10.1 解包副本借用本机 Chrome 沙箱助手，Host build ID 6ff0df4b-da90-4407-b8e3-e92ce74c0e11。Web 为 Chrome + Vite + 独立 Host。UI 偏离：无。

- C03：`actions.jsonl` 中 electron4 executions、web4 executions 为调用点观测：侧栏开关、右栏开关、新建、设置共六次。Electron 键盘未重复发菜单 IPC；另调用真实 MenuItem.click，逐项收到一次 IPC。650px Web、690px Electron 收起抽屉后回到对应按钮。原生菜单与四处提示、只读设置同键；Mac Web 为 Linux Chrome 模拟 MacIntel 和 Meta，未做 macOS 实机验收。
- 首败：16f2b7bf 长按 Ctrl+B 1.1 秒收到 13 次 IPC；eb988698 筛选菜单及应用菜单可与设置叠开；f2e8504b 输入框吞 Ctrl+B，组合时 Ctrl+, 误开设置。最终仅四键交给渲染端判断；同条件长按只执行一次，两个菜单均不叠开，输入框可切换，CDP 组合输入时 Ctrl+, 未开设置。原生菜单点击和通知仍走 IPC。
- 项目面板：Web 隔离目录登记一次，已登记禁用时再确认无新增 POST；Electron 新建隔离项目后回到输入框。取消回到添加按钮，面板中不切侧栏。登记和新建在渲染端统一前核验，最终候选复核取消和互斥。
- C04：中英及明暗切换保留设置入口节点，Web stream 请求数 6 → 6，Electron 未新增 stream，原生菜单同步中文。见 zh4、switch4 与 electron-zh.png。
- 首次脏树打包、解包沙箱与 Knip 失败见 build.log、native.log、check.log；提交后打包、使用隔离副本和恢复类型复用。默认并发 P15 缓存属性测试两次超过 5 秒（test2.log、test3.log）。最终 pnpm run check 六项通过，pnpm test --maxWorkers=2 原时限 43 文件 436 项通过（check4.log、test4.log）。

stage: verify
done: 四命令实现与隔离自验完成。
gate: 待独立验真。
next: 主线程按 C03/C04 核候选，再决定合回；回退基线 b4a1da32。
