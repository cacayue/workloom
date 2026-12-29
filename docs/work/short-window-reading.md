---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/668
---

# 矮窗放大后正文、输入与设置焦点各自可见

## 验收标准

- [x] 用同一会话在 320×270、360×300 及较宽矮窗里读到完整一行以上的正文，可以上滚和回到底部。输入长草稿仍能看见光标，控件可由键盘和鼠标到达，焦点不把顶栏推出屏幕。
- [x] 设置导航与内容可达，Tab 经过最后分区和语言框时焦点完整；下拉与 Esc 按层关闭还焦。中文、英文、深浅主题均保留，较高窗口不牺牲阅读空间。
- [x] 分别核验系统和应用 100%、125%、150%、200% 的实际显示、正文、输入、表格滚动和设置。记录 CSS 内窗、外窗、显示器逻辑尺寸和比例，不用模拟视口代替真实缩放。

## 执行步骤（Tasks）

- [x] 真实 Host 和隔离工作台复现，分别改变高度、宽度、草稿长度、系统缩放和应用缩放；核对原有输入与菜单。
- [x] 在同一个 Story 中复用工作台和设置实页做同数据对照，交用户选择。
- [x] 签字后复用候选，保持既有回底与引用操作行、交互、权限、字号和主题。另用新隔离 Host、数据和客户端独立验收。
- [ ] 合入后人工验收：放大到窄矮窗，分别滚动正文和长草稿，核对设置 V2 的三行英文导航、搜索与关闭键。

## 验收证据

第 27 批 · 2026-12-27。基线 4cdfecde，1.10.0-rc.10，证据目录 typography-reading/workloom/reading-21/10-scale。见 verdict.md：独立 GNOME Wayland 显示 2880×1800，外窗 1220×800 下系统 200% 仍有 1196px 页面宽度，应用 200% 为 598px。应用 200% 将外窗调至 664×591，实得 320×270，正文 20px 全为上内边距，36px 的语言控制仅露 24px。700×270 时语言控制完整，正文仍无完整行。只增加高度即可恢复。

接入第 26 批后的正式版 index-DYALCa7t.js，Host aada2595。320×270 英文标题已可读，正文仍只有 20px，服务商只见 10.5/26px。598×374 输入前正文有 86.5px，长草稿将它挤至 20px。斜杠菜单可打开并返回。见 counter/26-dimensions.json、counter/26-draft.json、counter/26-en-fresh.json、counter/slash-original.png。原有操作行已保留 36px，需调整的是正文与输入区域的空间分配，以及窄矮窗中的设置导航。

V1 评审：`design-only-short-window-reading--before-after`，同一 StoryWorkspace 和设置页，左右独立文档对照。320×270 的阅读区 20→52px，英文语言框 24→36px；598×374 的 164 字草稿下 20→84px。极矮窗需在输入区向下滚或用 Tab 到服务商和权限。700×480 的空输入布局不变。10-scale/answer.html、story/、preview/ 为截图、同构源和离线包。深浅色单页均无 addon 违规，并排检查将两份文档的六组同名地标判重；遮挡区另按实际文字与背景色读回，最低为 5.39:1，见 story/foregrounds.json。

**签字与变更（2026-12-27）。** 用户确认 V1 后，指出设置导航的图文和相邻按钮太挤，撤回设置 V1。第一阶段只接入获批的阅读区和草稿部分，复用 short-window-reading.css。设置保留原有按钮高度 36px、左右内边距 12px 和图文间距 10px，另送 V2。第一版的设置样式仅在本地送审记录中保留。

**设置 V2 送审。** 对齐 320×270 英文三行导航，不压缩按钮。当前分区已高亮时让出重复标题行，关闭键移到搜索右侧。原型中筛选 storage 会把通用表单错看成系统表单，见 10-scale/v2/story/search-system.png；筛掉当前分区后保留标题，见 settings-v2/story/{search-system,after-system}.png。复用 SettingsFocus 与 SettingsModal，证据在 settings-v2/answer.html。阅读 V1 已单独构建 index-BvJ-MBmA.js。

**设置 V2 已签字。** 正式入口复用签字的 short-window-settings.css，原版对照只撤销矮窗样式层。除快捷键保留 region 外，分区表单使用有名称的 group。UI 偏离：无。

**首次失败。** 独验发现 164 字草稿在应用放大至 200%、退出服务商菜单或插入引用后，焦点虽在输入框，末行却在框外。见 independent/app200-resize、n320-provider-esc、n360-quote。原选区还在，浏览器滚动位置已回到开头。改为只在获焦后的首次布局与尺寸变化时调用编辑器的选区滚动，不监听用户滚动。另见 formal/tool-first.json：320×270 定位到的错误行在正文下方。输出框改为不高于阅读区内容高度，定位时把框和行都滚入视野。

**独立复验通过。** 正式 Web 工作台 index-BxMmNbeW.js，独立 Host 4cf68f20 → 1db22da7。系统与应用分别实测 100%、125%、150%、200%。320×270 正文有 52px，语言框 36px 完整可见；700×270 设置沿用侧栏。长稿在缩放、关闭服务商弹窗、插入引用后光标可见；主动上滚再滚正文，编辑器停留在原处。英文三行五个分区、搜索前后的表单归属和两层 Esc 正确。切中文和浅色后两次 PATCH 200，同库重启，新客户端读回原选择。见 independent-final/verdict.md。首轮根检查因另一工作项缺两节中止；获准整理后重跑原检查 6 项、43 文件 436 测试均通过，见 independent/l2.log 和 independent-final/{check,test}.log。

独立命令实例 4cbc04f6，320×270 按 Enter 定位后错误原因两行均在 y=110–142，滚动可读到 .mjs:12:18 与末行；360×772 保留 224px 高度。四行命令 224 字节，末尾 65,536 字节与原生记录一致，切窗和复制后保留选区。见 tool-independent-final/verdict.md。

同构对照见 formal/integrated/。接入后两种主题的单页均无 addon 违规，高亮文字实测对比度为 14.70:1 和 12.72:1。并排深色 Story 仍将左右两份工作台中的八组同名地标判重，已分别核对独立文档、标题和焦点。见 addon-pair.json、addon-single.json 及 active-colors.json。

## RC.16 复核 · 转入 A2

第 27 批独验 index-BxMmNbeW.js 覆盖系统与应用 100%–200% 缩放，320×270 正文 52 px，语言框 36 px，长稿光标和双层 Esc 复验通过。

下一步：用户在实际窄矮窗分别滚动正文和长草稿，检查光标、设置 V2 英文三行导航、搜索与关闭键后签认。
