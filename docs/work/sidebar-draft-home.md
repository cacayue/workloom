---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/547
---
# 侧栏与新对话空白页
## 验收标准
- 空项目不重复显示计数和空提示；能直接进入对应项目草稿，非空项目仍可折叠。
- 自由对话切换不丢草稿；宽窄屏、深浅主题可操作。
## 执行步骤（Tasks）
- 在独立 Story 评审通过后再接入真实工作台。
## 验收证据
候选 A（Workbench/DraftHome）：双主题 1440 与 400 宽无横向溢出，键盘新建项目草稿、原草稿恢复、自由对话切换、分组折叠及项目列表失败重试已实看。tokens:check、check:fast、Storybook 构建通过。用户已确认候选 A，授权接入、合入 M1.10 和本机更新。

正式接线：移除预览开关。UI 偏离声明：无。
隔离 Host 与 Chrome 实页：键盘进入 MyAgent，切换自由对话保留输入，另开 MOM 为空白，返回侧栏原草稿后文字仍在。浅色桌面和深色 400px 实看通过。Story 双主题 1440/400px、空项目和已有会话折叠再展开通过。tokens:check、check 六项、434 项测试通过。安装版另验。
