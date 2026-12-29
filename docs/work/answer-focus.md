---
milestone: M1.10
feature: run-details
status: done
ref: https://github.com/cacayue/workloom/issues/752
---

# 对话正文优先，调用记录与撤销同行

## 验收标准

- [x] 调用记录在左、撤销在右，已恢复的读取失败在展开后可查，未解决失败可定位。
- [x] 完成尾栏保留耗时、差异、计划、文件树和运行详情，正文与签字 Story 一致。

## 执行步骤（Tasks）

- [x] 用户确认 A 版 Story。
- [x] 在 features/thread 复用已审组件，删除候选切换；沿用撤销权限，归档仅增加读取恢复标记。
- [x] 验证正式入口、窄屏及历史回看。

## 验收证据

用户已通过 Workbench/Answer focus A；正式组件已接入。check:fast、tokens:check、Storybook 构建通过。Chrome 1280 浅色及 400 深色验证调用记录与撤销同行、Enter 展开过程播报；失败定位和运行详情可达。首次类型检查发现缺省计划未处理，恢复空计划默认值后通过。UI 偏离：无。首次独立验真 05ffedf4：隔离 Host 归档去掉目标后，已恢复读取仍抢占失败定位；P15 默认并发超时。修复为 Host 同一次尝试、同一轮、同名同目标读取成功后只记录 readRecovered，不持久化路径。旧记录无证据时保留失败定位。

独立复验 cc43f17b 放行（PR #753）。隔离 Host + 受控 Provider：同目标重读后仅定位未恢复的第 3 步，新浏览器回看一致；归档未检出路径、参数或输出标记。过程归组、窄屏、耗时、差异、文件树、运行详情和撤销对话通过。无快照，未触发同时恢复文件。L2 全检 6/6；本机默认并发 P15 5728ms 超时，双 worker 保持 5 秒预算全量 436/436 通过，[远端 CI](https://github.com/cacayue/workloom/actions/runs/52506189942) 通过。验真工作树证据：.local/verify-752/cc43f17b/index.html。
