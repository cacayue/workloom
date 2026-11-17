# UI 设计验证

所属任务：[Issue #2](https://github.com/cacayue/workloom/issues/2)。
候选入口：[双布局工作台](../../../ui-design/features/workbench/README.md)。

## 已完成检查

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 原件保存与重新打开 | 完成 | OpenPencil save_file → close_file → open_file |
| 画板结构 | 六个 1440 × 900 页面与一个 1440 × 560 组件画板 | 重新打开后的 get_page_tree |
| 字体可用性 | faithful=true；无替换问题 | get_font_status，保存前与重开后 |
| 共享颜色 | 15 个 COLOR 变量，重开后保留 | list_variables |
| 共享组件 | 3 个主组件，Agent 标识使用实例 | get_components |
| 字号与对比度 | 指定两项规则 0 errors、0 warnings | lint: color-contrast、min-text-size |
| 父级边界 | 825 个节点中未发现父级溢出 | analyze_overlaps: parent-overflow |
| 实际预览 | 已查看七张最终导出图 | previews/*.png |
| 原件重开后的视觉 | 已导出并检查 UI/UX 页面 | artifacts/issue-2/reopened-design.png |
| HTML 展示 | 四个面板；生成器 0 warnings | previews/index.html |
| 宿主展示 | 两个主布局在 728px 预览中完整；无控制台消息 | artifacts/issue-2/review-inline.html |

这些检查只适用于当前静态设计，不代表全部 lint 规则通过。
本轮修正了缺字、字号、字体替换、契约确认状态和记忆页标题。
页面示例来自同一迭代的不同阶段，不作为真实运行快照。

## 工具与恢复

使用已安装的 OpenPencil MCP 0.16.0。
通过原生 stdio bridge 自动发现连接。未安装依赖，未读取或输出凭据。
当前 CLI 名称 openpencil 不在 PATH；pencil 属于其他产品，未用作替代工具。
实际服务使用 new_document、save_file 和 open_file 名称。
实际 JSX 环境接受单个表达式。创作脚本使用 IIFE，并按实际接口处理字体和变量。
创作脚本仅作为 artifacts/issue-2 中的执行记录；.fig 是唯一可编辑原件。
后续原件维护通过目标文档和图层 ID 定向修改。

## 未执行与验收边界

- 未实现产品代码、插件通信、状态持久化或多对话写入锁。
- 未验证真实按钮、键盘导航、读屏或运行权限。
- 未设计移动端逐屏稿，未验证窄屏编辑器行为。
- 未把所有错误弹窗绘制为独立画板；关键状态已写入交互说明。
- 人工设计批准待用户完成，批准需绑定准确提交和路径。
- 本地提交不代表远端可恢复；未推送。

## 资料检查

运行记录保留在 artifacts/issue-2。目录默认被 Git 忽略。
提交前检查本次 Markdown 与 HTML 的本地链接。
提交前检查七张 PNG 的尺寸及非空原件。
提交前执行 git diff --check。
