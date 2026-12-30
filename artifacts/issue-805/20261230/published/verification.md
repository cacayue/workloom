# 阅读版的选区与重载

2026-12-30 · [#805](https://github.com/cacayue/workloom/issues/805) · PR #806 · ae60fd29c

在 390px Storybook 中调用正式 renderMessage，生成、完成与重载后三次正文高度均为 1393px。完成后选区仍在。合并前两次 P15 超时，限制进程并行度后合并树 434 项通过。真实 Host 历史重开和输入框遮挡仍待实机验收。

## 生成完成后保留选区

![生成完成后保留选区](settled.png)

## 组件重新加载

![组件重新加载](reopen.png)
