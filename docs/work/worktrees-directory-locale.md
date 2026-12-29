---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/670
---

# 工作树根目录的绝对路径错误跟随设置界面语言

## 验收标准

- [x] 在设置 → 工作区 → 全局默认中输入相对路径，失焦后按界面语言提示需要绝对路径。错误显示在原输入框旁，其他校验错误不误报为相对路径。
- [x] 修正途中不写入，Esc 回到已存值。Tab 和 Enter 能提交有效路径，重开和重启后内容一致。

## 执行步骤（Tasks）

- [x] 复现英文错误，比较 Host 对相对路径和超过 4096 字符的绝对路径的响应。
- [x] 用已有错误信封传递原因；由设置页翻译，保留原有草稿与保存流程。
- [x] 按[设置旅程](../../.agents/skills/verify/features/settings.md)独立核对双语、按键、请求、磁盘与重启读回。
- [ ] 合入后人工验收：切换中英文后输入相对路径，检查错误提示，再撤销或修正目录。

## 验收证据

第 22 批 · 2026-12-27。基线 4cdfecde，英文界面输入 relative/work 后显示中文；4097 字符的绝对路径同样返回 HTTP 400、Http:InvalidInput，但原因不同。首测见本机 typography-reading/workloom/reading-21/02-settings/baseline。范围仅限全局工作树目录的错误表达，不改变 Host 路径规则或其他设置。

首次独立验收失败：相对路径失焦后直接点击 origin 开关，目录请求 400、开关请求 200。共用的最近一次变更结果导致错误消失，草稿和磁盘不一致。见 02-settings/independent/verdict.md。修复后共用原串行保存和缓存逻辑，目录有独立的变更结果。

第二版真实 Host 64fb0d80 验真通过，见 02-settings/independent-v2/verdict.md。中英文相邻开关、逐字纠错、Esc、Tab、Enter、重置、重开和新实例重启读回一致。根 check 六项通过。默认并发的 P15 两次超过 5000ms（5005、5118ms），单文件 2079ms；按 [RC.10](m1.10-rc10.md) 的双 worker 原预算全量 43 文件、436 项通过，P15 1893ms。

## RC.16 复核 · 转入 A2

第 22 批 Host 64fb0d80 独立复验确认切换相邻开关不再清除目录错误；双语、逐字修正、Esc、Tab、Enter、重启回读均通过。

下一步：用户在安装版切换中英文后输入相对路径并失焦，确认原框旁提示正确，撤销或修正后重开仍是已保存目录。
