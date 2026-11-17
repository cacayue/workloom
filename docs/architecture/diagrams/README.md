# 架构堆叠图

本目录对应[目标架构总览](../README.md)。图中 PROPOSED 表示目标设计。

- `stack-draft.html`：可编辑源，维护层、节点和标签。
- `icons/`：构建所需的通用图标与来源清单。
- [stack.html](stack.html)：内嵌图标与字体的离线页面。
- [stack.png](stack.png)、[stack-dark.png](stack-dark.png)：从页面导出的预览。

图是逻辑分层，不表达每条 API 调用或独立进程。
三种数据的写入职责由[协作专题](../collaboration.md)解释。

## 更新方法

1. 修改 `stack-draft.html`。
2. 在仓库根目录构建页面。

```bash
python3 .agents/skills/visual-answer/runtime/stack/scripts/build.py \
  docs/architecture/diagrams/stack-draft.html \
  docs/architecture/diagrams/icons \
  docs/architecture/diagrams/stack.html \
  --fonts .agents/skills/visual-answer/runtime/stack/assets/fonts
```

3. 使用已准备的 Chrome 导出页面。
4. 检查浅色和深色预览中的文字、图标与边界。
5. 同步总览的图示说明。

导出复用 visual-answer 的 Stack 模式。
没有可用浏览器时保留页面，标注预览未验证，不自动安装依赖。

图标是通用符号，不是品牌标识。
模板许可见 [STACK-LICENSE](STACK-LICENSE)。
字体许可见 [Geist](OFL-Geist.txt) 与 [JetBrains Mono](OFL-JetBrainsMono.txt)。
