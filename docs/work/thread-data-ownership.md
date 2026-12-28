---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/699
---

# P2.1 统一桌面线程数据归属 · 本地编号 2026122811

[迁移合同](../plans/2026-12-27-architecture/migration.md)，基线 49bcef4d，桌面数据层，不接 P2.2 布局。

## 验收标准

- [ ] 快照和流同条件接收，摘要与详情独立推进；乱序快切不串稿，停止仅针对原 Run。
- [ ] 旧稿可读、仅 ID 不重放，草稿单写，保存失败可辨认；右栏仅记引用、版本和位置。
- [ ] 详情刷新和恢复分类一致，项目错配不撤销线程，用量缓存由查询方管理。

## 执行步骤（Tasks）

- [x] 复用体验专项已采用路径，统一接收和请求归属。
- [ ] 隔离 Host 自验后交主线程独验。

## 验收证据

采用 #690（b2ac0143）、#694（dac0d73c）和 #698（49bcef4d）。保留 [输入交接](experience-input-continuity.md)、[恢复命令](experience-resume-target.md) 的已采用路径。旧反例：点击恢复后目标被替换；回执迟到覆盖下一稿；旧快照覆盖较新详情。恢复分类仍由 requestResume 负责，停止仍向点击时的线程和 Run 发命令，不根据新选择重算。

- 摘要用 updatedAt，详情用 throughSeq，重连不接受前代帧。撤去 reducer 内重复判断，唯一调用方先判归属和序号，再判缺口。排队仍属活跃，不能插话。用量键归查询模块，索引和 Provider 刷新只通知失效。
- 保留 workloom:draft-sessions:v1 单写入口及 v0 读法。旧稿仅 commandId 不补造 pendingCommand 或 pendingBinding。右栏原键 v0 迁至版本 1；剔除预览正文和无 Run 的单轮差异，恢复位置而非读取权限。回退基线 49bcef4d；旧版不识别新版右栏版本，回退前保留配置副本，不把导航重建当成草稿迁移。
- 隔离 Web、真实 Host、受控本地 CLI：延迟 A 响应 850 ms，切至第三线程后放行，中文稿「原稿-隔离」「B-保留」分别读回。停止 A 即切 B，数据库 A cancelled、B running，随后 B 正常结束，驱动只收到一次 interrupt。两个新建稿交替四次原文一致。模拟配额失败后编辑器保留新值、磁盘仍为旧值，重试后落盘。v0 重载保留仅 ID 和正文。右栏 31 项留后 30 项，撤销成员后对应文件移除，其他位置仍为第 13 行。
- 错项目洞察 unavailable，撤权通知 0 次，原项目仍可读；隔离查询对 404 默认、关闭重试、返回 unavailable 的请求次数为 2、1、1。未据此改全局重试。全测首次 P15 超时，第二次 P15 和 PM 管道超时，私有 TMPDIR、3 workers 原预算下 436 项通过。
- 独验待核：真实权限切换、三成员 W5a 同场计数及 A50 修复候选。UI 偏离：无。

### A50 用量查询拒绝后的重试

c03be385 独验首败：单次打开用量，GET /api/usage?range=7d 在 130、1157 ms 两次得到真实 Host 401。仅在 usageQueryOptions 复用 isAccessDenied，401/403 停止自动重试，其他错误仍重试一次。查询键、筛选参数、显式刷新及写命令不变。

隔离生产 Web 自验（空库，两个 Host，观察 2.6 秒）：401 仅一次，显示失败和重试入口；恢复访问后手动刷新一次返回 200。首次 503 为改写 Host 200，168、1209 ms 两次请求后恢复；注入 403 一次、404 两次。该验证不代替 W5a 或真实撤权。
