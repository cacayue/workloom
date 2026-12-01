# UI 设计验证

所属任务：[Issue #2](https://github.com/cacayue/workloom/issues/2)。
候选入口：[双布局工作台](https://github.com/cacayue/workloom/blob/22de57f60f8c624c01d1b9bf2799e5962be67de1/ui-design/features/workbench/README.md)。

## 本轮范围

从 T3 固定参考提交提炼共享 DESIGN.md。
先定向修改当前原件。再从当前图层导出 JSX，修复保存后的布局残留。
没有重放初版创作脚本。
本轮检查与初版记录分别保留在 Git 历史。

## 检查

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 原件保存 | 完成 | save_file 成功，原件与七张导出均已更新 |
| 保存后读回 | 完成 | 将保存文件复制到忽略目录，原生打开验证副本并重新导出七张预览 |
| 画板结构 | 六个 1440 × 900 页面与一个 1440 × 560 组件画板 | roundtrip-readback-tree.json |
| 字体可用性 | faithful=true；无替换问题 | final-readback-get_font_status.json |
| 共享颜色 | 15 个 COLOR 变量，重开后保留 | list_variables |
| 共享组件 | 3 个主组件；删除回复区重复 Agent 品牌行 | get_components |
| 字号与对比度 | 指定两项规则 0 errors、0 warnings | lint: color-contrast、min-text-size |
| 父级边界 | 806 个节点中未发现父级溢出 | analyze_overlaps: parent-overflow |
| 读回后的视觉 | 七张最终预览均已检查 | previews/*.png 均来自保存后读回文件 |
| 布局持久化 | 对应图层尺寸无超过 1px 的变化 | roundtrip-dimensions.json |
| HTML 展示 | 四个面板；生成器 0 warnings | previews/index.html |
| 宿主展示 | 两个主布局在 728px 预览中完整；无控制台消息 | artifacts/issue-2/review-inline.html |

这些检查只适用于当前静态设计，不代表全部 lint 规则通过。
本轮收敛了标题、控件、中性配色、卡片和消息层级。
修正了共享标识边界、记忆文字对比度和画布标题对齐。
页面示例来自同一迭代的不同阶段，不作为真实运行快照。

## 工具与恢复

使用已安装的 OpenPencil MCP 0.16.0。
通过原生 stdio bridge 自动发现连接。未安装依赖，未读取或输出凭据。
当前 CLI 名称 openpencil 不在 PATH；pencil 属于其他产品，未用作替代工具。
实际服务使用 save_file 和 open_file 名称。
初次文字修改出现 CanvasKit 内存越界，用户重启后恢复。
修改、保存和导出随后成功。文件关闭后重开再次出现同类错误。
用户再次重启后，读取成功，但导出暴露旧布局残留。
从当前图层提取完整 JSX，重新物化图层并保存。
打开磁盘文件的验证副本，重新导出七张预览。
读回后的尺寸、字体、变量、组件、对比度与边界检查通过。
原件保持活动。验证副本仅位于忽略的 artifacts/issue-2。
渲染器内存故障未在本任务修复；避免再次关闭全部文档。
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
