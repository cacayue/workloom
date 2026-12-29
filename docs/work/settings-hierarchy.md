---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/539
---

# 设置五区层级与交互优化

## 验收标准

- [x] 五区同构 Story 双主题及窄屏检查，用户确认 H3 层级和操作归属。
- [x] H3 接入并本机试装后，用户人工检查通过。

## 执行步骤（Tasks）

- [x] 调整共享样式与五区布局，核对切换、恢复及长文本。

## 验收证据

H1 · 8bfbb945 + experiment/settings-hierarchy 工作树差量。入口 apps/desktop/src/components/workbench/settings-focus.tsx，同目录 settings-focus.stories.tsx，design-only-settings-focus--*。静态包 apps/desktop/storybook-static/，本机 6007/settings-review.html。

tokens:check、check:fast、storybook:build 通过。16 场景检查浅色宽屏与深色窄屏，重试四组合读到检测完成（.local/retry-success/run-N6OHVo）。离线不导入桌面文件。

H2 · 通用页关于区域仅显示完整版本号，复制仍包含里程碑、阶段与完整提交号。快检、静态构建和双主题通用页检查完成。

H3 · 取代 H2。17 个 design-only-settings-focus--* 场景，新增 override。见 apps/desktop/storybook-static/settings-review.html。项目环境切换后显示 1 项自定义，重置恢复全部继承全局。路径按需展开，复制完整路径。服务商开关跟随选中实例。快检、Token 和静态构建通过，浅色宽屏及深色窄屏逐场景检查（.local/h3-view），双主题两种宽度重试见 .local/h3-inspect/run-tqtem0。

用户明确「H3 通过」，授权复用 H3 TSX 接入并试装。候选 design-only-settings-focus--*（含 override），来源 experiment/settings-hierarchy 工作树 8bfbb945 + H3 差量。

安装读回：1.10.0-dev.1227.g8bfbb945.dirty，Host b270993c-cd03-4907-b1f2-db5be84d5e4a。UI 偏离声明：无。复用 H3 原组件和既有 SettingsModal 入口。主仓 tokens:check、check:fast、desktop:package 通过；H3 Story 键盘证据在试验树 .local/h3-keyboard/run-LX5iQV。安装版隔离 Host 双主题切换五区，1320px 浅色与 400px 深色展开路径、Tab 往返及收起。隔离环境无已登记项目，项目覆盖与恢复由 H3 Story 验证。用户随后确认安装版「人工检查通过」。
