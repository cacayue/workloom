# #455 / #456 · e4a8a37a 独立复验

[报告和双主题截图](index.html) · 本机 Linux，报告生成于 2026-12-22T13:59+08:00。开发 Host b30f8aa4、受控执行器、Chrome 1280×800。

- 隔离 Host 查 /healthz，核对实例与迁移。以实际挂载会话调用 tools/list、tools/call，按三种角色查询自身、父、成员和独立根，交叉复用游标。
- 同实例执行 `PORT=<端口> node apps/server/scripts/run-details.mts run <成员运行标识> --limit 1 --json`，对照返回水位及只读连接 data_version。
- Story 定位 C，刷新撤权，关闭再开；核对深浅主题。F4A 复用[同生产源码的记录](../verify-cli/verification.md)，不代替签字后同次发送联合验收。
