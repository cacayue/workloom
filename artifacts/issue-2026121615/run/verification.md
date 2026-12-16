# F7 阅读恢复 · 2026-12-16

[工作项 2026121615](../../../docs/work/m1.8-f7-reading-restore.md) · [原始反例](../../issue-2026121609/run/verification.md) · [复现入口](../../../docs/plans/2026-12-15-desktop-memory/01-baseline.md#f7-a复测入口)

## 同一条阅读路径

从 `d8460515` 到本提交。Linux、Node 24.21.0、Chrome 159.0.8154.58，1320×880，深色，独立 /var/tmp、HOME、systemd 用户 scope 与回环端口。用 `pnpm --filter desktop... run build` 构建桌面，沿 [replay.mjs](../../../docs/plans/2026-12-15-desktop-memory/replay.mjs) 启动源码 Host、Vite preview 和沙箱 Chrome。Host 与代理的健康响应身份一致；独立 SQLite v14，13 条迁移，0 外键违例。各从 1,000 条线程开始。

在临时副本只跑回放中的 [observeReading](../../../docs/plans/2026-12-15-desktop-memory/reading.mjs) 段，另在隔离页面记录 scrollBy / scrollTo 前后、scroll 和 ResizeObserver 时的 Run 993 几何量。trace 中 time 为 Unix ms，scroll 为 scrollTop，total 为 scrollHeight，offset 为 993 顶部减视口顶部，height 为 993 高度。宽高为 0 的通知发生在容器移除后。首个相交 Run 取 reading 中的 first，不能拿第一个完整段落 994 替代。

| 版本 | 离开前 | 经 Beta-000 单切 | 再经 Alpha-001～012 多切 |
|---|---|---|---|
| [修前事件](before-reading.jsonl) · [布局](before-trace.jsonl) | 993 / −125 px | [998 / −42 px](baseline-return.png) | 998 / −42 px |
| [修后事件](after-reading.jsonl) · [布局](after-trace.jsonl) | [993 / −125 px](single-before.png) | [993 / −125 px](single-return.png) | [993 / −125 px](multi-return.png) |

两组均从底部上滚 1,700 px；草稿 `Resume review at line 77` 保留，跟底为 false。容器编号 1 → 2 → 3，单切缓存仍在，多切到 Alpha-010 时删除，切回再插入。两次返回均读到了原锚点。

[按线程重挂载](../../../apps/desktop/src/features/thread/Threads.tsx)时，[长输入](../../../apps/desktop/src/features/thread/assistant-turn-footer.tsx)先量完整高度再折叠。修前 scrollBy(0, 6608) 一度正确定位；随后 24 轮总高 9711 → 7503，993 之前的 16 轮合计缩短 1472 px，scrollTop 仍为 6608，993 偏移变成 −1597。scroll 先于尺寸通知，写回 998。修后等折叠完成才按 5011 − (−125) = 5136 px 定位，最终 DOM 与写回都在原处。

## 历史、布局与流式正反例

[同次读回](actions.jsonl) · 源码 Host `dev-f522fa36-f3bb-40d3-bd4d-5a33161e47ae`，新隔离库，和上面相同的构建与诊断资料。下列坐标单位均为 CSS px。

- 动态高度：在 993 展开长输入，总高 7503 → 7625，按钮仍在 y=146。
- 旧页：滚到顶部，点击“加载更早的轮次”，从该页底部上滚 4710。翻页保留一轮重叠，实际范围 954～977。调试时按 24 取整会改读 937～960，滚到头也只能看到 959 / −3。保存实际页起点后，从 960 / −269 切到 Beta 再返回，及另经 Alpha-001～012 返回，都是原页、原 Run、原偏移。
- 1880×880：点目录 826，减少动态效果后点 843，均在目标顶部 0。编辑器 Ctrl+F 查 Alpha-000/970，转至 961～984，首个相交为 969 / −131，Esc 还焦后位置不变。点击回底返回 977～1000，底距 0。
- 440×720 亮色：同样上滚 1700，经侧栏切到 Beta 再返回，两次都是 [994 / −12](narrow-return.png)，草稿保留。
- 440×540 亮色：按回放入口单独启动 A，真实 Host 推送仓内离线 Provider 的更新。46 → 53 帧，scrollTop 171 → 215，底距 0；主动上滚 100 后，55 → 62 帧保持 [scrollTop 115、偏移 −95](reading.png)，底距 100 → 144 并提示有新内容；点回底后 65 → 73 帧，[scrollTop 281 → 325](follow4.png)，底距 0。读回结束时该 Run 仍为 running，此段只核对跟随。

## UI 与检查

UI 偏离：无。执行 `pnpm tokens:check`、`pnpm run check && pnpm test`，六项全检及 37 文件、302 测试通过。`pnpm ui:inspect --story features-conversation--streaming-timeline --snap --tree` 双主题无横溢和页面错误。addon-a11y 两主题各 31 项通过，深色无违规，亮色代码高亮 const 对比度 3.87:1，低于 4.5:1；交桌面语法高亮负责人单独评估。两主题 aria-prohibited-attr、color-contrast 均有待人工判断的节点。独立验真待办；正式内存对照与长跑仍归 F7-A 及后续计划。
