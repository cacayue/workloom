---
milestone: M1.11
feature: bugfix
status: open
ref: https://github.com/cacayue/workloom/issues/897
---

# 线程打开 R0 分段测量

## 验收标准

- [ ] 隔离开发环境区分侧栏首次打开与切回，对齐请求排队、Host 检查、实时正文和当前轮可见时间；不记录正文。

## 执行步骤（Tasks）

- [ ] 用浏览器 Performance 和 Network 对照同次 SSE 的 Server-Timing，核对取消及重连。

## 验收证据

隔离开发版在 Chrome Performance 查 thread-open:<序号>:<阶段>。click.cold / click.cached 表示点击时无 / 有视图，不保证已有正文。snapshot 为首次历史页解析完成，access 为访问复核完成。按 connect 的 detail 对照 Network 中同编号的 SSE；开发模式可能有取消的连接，不能用前一次 connect 配后一次响应。Network Timing 看排队和请求发送，Server-Timing 的 entry 描述为 Host 处理入口 Unix 毫秒，三个 dur 依次为入口到访问检查、访问检查、游标查询。live.text 为首次含文字的实时帧，commit 和 visible 只观察目标轮，后者是可见性复核而非像素首绘。

隔离 Host 空线程 A/B/A 三次成功，排队至发送约 1/1/0 ms。现有 conversation 夹具中，首次与切回可见为 325/207 ms；仅将目标线程实时发布推迟 1500 ms 后为 1905/118 ms。未取得正式环境慢连接的同次完整记录，下一次需区分缓存无正文、重同步和请求排队。单次样本不作 P95。
