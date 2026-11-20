# Workloom 技能目录

按主要交付物直接选入口，不必依次加载。

- [workloom-toolchain](workloom-toolchain/SKILL.md)：共享包、依赖声明、TypeScript 编译范围与工具命令排障。
- [workloom-frontend](workloom-frontend/SKILL.md)：Workloom 客户端界面、路由、状态与内容编辑的实现、审查和排障。
- [workloom-host](workloom-host/SKILL.md)：Workloom Host 服务、协议、存储、执行器与协作服务的实现、审查和排障。
- [workloom-test](workloom-test/SKILL.md)：为 Workloom 交付测试用例、协议回放、浏览器验证和独立验收证据。
- [workloom-build](workloom-build/SKILL.md)：构建 Workloom Web 与 Host，排查工作区、打包和产物启动问题。
- [workloom-deploy](workloom-deploy/SKILL.md)：为 Workloom 制定或执行已授权的环境部署、运行版本核验与恢复。

修弹窗焦点并验证走前端；只补回归用例走测试。产物缺静态资源走构建；正确产物未在目标环境生效走部署。刷新后重复启动 Run，先看客户端是否重发，再检查 Host 是否重复派发。跨层变更沿同一契约检查两端。

开发写入先绑定[本仓 Issue](../../../docs/handbook/workflows/issue-driven-development.md)。按目标包核对版本与脚本；缺少产品入口时记录缺项，不猜 API 或安装依赖。查资料不改变执行权限。纯 Git、Issue 管理和发布操作按[交付操作](../delivery-operations/README.md)执行。

[离线规范](resources/standards/README.md)与[版本及来源](resources/sources.md)由各入口共享。
