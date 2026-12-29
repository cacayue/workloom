---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/740
---
# 成员执行期间保留侧栏父对话
## 验收标准
- 主代理空闲、成员活跃时，运行分组和仅运行筛选显示父对话并标明成员执行；最后一个成员结束且主代理空闲后移出。
- 不单列子线程，不改变主代理控制语义。
## 执行步骤（Tasks）
- 复用父摘要活跃成员数，检查分组、筛选与状态。
## 验收证据
原例：成员运行 8 分 44 秒，侧栏分组只判断主运行。

check:fast 通过。Chrome 离屏加载真实 SidebarThreadItem，输入成员数 2 → 1 → 0，成员文案随之更新并恢复空闲；主运行 queued / running 分类保持。0489903c 独立验收：真实隔离 Host 派发、筛选、刷新、结束移出通过；默认宽度悬停时父标题宽度为 0 px，退回。快捷操作出现时改用成员计数，待复验。
