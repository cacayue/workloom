---
name: workloom-dev
description: >-
  用于 Workloom 开发、Bug 修复、审查和规范查阅，覆盖前端、后端、测试、打包与部署。
  按变更定位 UI、TypeScript、Node.js/Effect Host、传输、数据、Agent 协议与工具，
  确定要读的规范、要保留的行为和要做的验证。纯 Git、Issue 管理和其他项目走各自入口。
  部署技术准备与验证从这里进入；提交、推送、发布等操作仍遵守各自授权。
---

# Workloom 开发

## 1. 先确定改什么

1. **只查规范**：直接选下表的专题，注明参考资料的版本和适用边界。**要实现或修复**：先绑定 [Issue](../../../docs/handbook/workflows/issue-driven-development.md#接入任务)，明确要改变与必须保留的行为。修复先找能重现问题的最小场景；审查先定位受影响调用方和缺少的验证。
2. 从[技术栈](../../../docs/architecture/01-technology-stack.md)和[运行契约](../../../docs/architecture/02-runtime-and-providers.md#执行与恢复契约)确认责任边界。沿请求入口找到实际拥有规则的服务、直接调用方和测试；从目标包的清单、锁文件及脚本确认实际版本和验证入口。
3. 缺目标包、脚本或同版本证据时，先完成可独立进行的契约分析和验证设计，写明缺项。只有任务授权新建入口时才补入口。未确认 API 签名时不猜导入路径，也不为查资料安装或升级依赖。

## 2. 按变更选读，再守住对应行为

先选直接拥有改动的一行；只有变更跨边界时才追加相邻主题。项目正文决定 Workloom 的行为，目标 checkout 决定实际 API 和脚本；[离线规范目录](assets/standards/README.md)和 [SOURCE.json](assets/standards/SOURCE.json)用于查官方资料、固定来源和许可。

| 改动落点 | 先读什么、从哪里着手 | 最小验证 |
| --- | --- | --- |
| **前端界面与交互**：React、布局、组件、动效 | 读[前端指引](assets/frontend-ui.md)、技术栈与已批准设计。先找真实组件和状态所有者，再改调用方；Aceternity 仅按需作为视觉参考。 | 检查正常、加载、空、失败状态；实际查看窄屏与桌面页面，验证键盘、焦点和减少动态效果偏好。 |
| **语言与编译器**：类型、公共接口、TSConfig | 查[官方 TypeScript 专题](assets/standards/typescript/README.md)和目标 `tsconfig`。区分类型收窄、运行时解码和 Node 执行 `.ts`；外部数据先解码。 | 跑目标包类型检查，核对直接消费者。改边界时加非法输入用例，不用类型断言代替校验。 |
| **运行时与服务**：Node.js、Effect | 模块、流、进程读 [Node.js](assets/nodejs.md)；服务、Schema、Layer、Scope 先过 [Effect 版本核对](assets/sources.md#effect)。把资源放回拥有它的服务；用同版本本地证据确认 API。 | 按改动测启动失败、取消或退出；确认关联进程、订阅或连接确实释放。 |
| **应用传输与访问**：HTTP、WebSocket | 从共享契约追到命令、查询或订阅处理器。用 [RFC 节选](assets/standards/http-websocket/README.md)查传输语义，用[首跑范例](assets/host-first-run.md)查解码、授权和重连。动作授权在副作用前完成。 | 非法或未授权命令不创建 Run、不派发。重连恢复既有状态，不启动第二次 Run。 |
| **持久数据与搜索**：SQLite、WAL、Outbox、FTS5、Markdown | 按目标驱动读[日常 SQLite](assets/sqlite-basics.md)和[事务与备份](assets/sqlite.md)。先定位事务边界，再改写入或迁移。搜索另读 [FTS5](assets/standards/sqlite-3.54.1/fts5.html)和[正文与索引边界](../../../docs/architecture/07-knowledge-memory.md)。 | 用隔离的空库和旧库验证迁移及失败回滚。副作用只在提交后派发，未知结果先对账。改搜索时验证索引重建及中文命中。 |
| **Agent 与工具协议**：Codex、Pi、ACP、MCP | 从[传输与执行器](assets/host-tooling.md#传输与执行器)选对应原生协议。协议由适配器翻译；核对原生会话与 Attempt 的关联及实际能力。 | 用[协议回放范例](assets/host-first-run.md#回放与读回)检查映射、错误与终态。区分页面断连、发出停止和确认停止。 |
| **Host 工具能力**：终端、浏览器、Git | 按动作查 [node-pty](assets/standards/node-pty/upstream-readme.md)、[Playwright/CDP](../playwright-skill/core/browser-apis.md)或 [Git worktree](../delivery-operations/worktree-management/SKILL.md)。先确认资源所有者、项目范围和实际授权。 | 检查越权请求无副作用；正常路径结束后，只有归该操作所有的资源被释放。 |
| **协作同步**：Yjs、y-websocket | 先读[协作约束](../../../docs/architecture/04-collaboration.md)，再按目标版本查 [Yjs 13](assets/standards/yjs-v13/upstream-readme.md)和 [y-websocket 3](assets/standards/y-websocket-v3/upstream-readme.md)。明确房间权限和正文的唯一维护源。 | 在已授权且隔离的场景验证同步、断线重连和撤权；同步或在线状态不能替代身份与权限证明。 |
| **测试与验收**：单元、协议、浏览器、真实集成 | 读[测试指引](assets/testing-packaging-deployment.md#测试)，用既有 Vitest、回放和 Playwright 入口。按行为和失败后果选检查。 | 缺陷先复现，再检查修复后的同一路径。分别记录类型检查、规则测试、协议回放、浏览器和真实 Provider 结果。 |
| **工作区与打包**：pnpm、Vite、Host 构建 | 读[打包指引](assets/testing-packaging-deployment.md#打包)，从目标清单、锁文件和已有脚本确认入口。 | 检查产物可启动、静态资源可读、配置边界正确；源码测试不能替代产物验证。 |
| **部署与恢复**：目标环境、迁移、健康与回退 | 读[部署指引](assets/testing-packaging-deployment.md#部署)，确认环境、授权、当前版本和恢复路线。 | 读回实际运行版本，检查关键业务路径；失败时按已确认路线恢复，保留未通过项。 |

## 3. 验证用户能看到的结果

- 以正常路径和一个相关失败或恢复路径证明行为。接口变更沿契约检查发送、处理、订阅或其他直接消费者；不补与改动无关的测试矩阵。
- 报告实际运行的入口、观察到的结果和未验证的层。回放通过不等于真实 Provider 或浏览器通过。[交付操作](../delivery-operations/README.md)和[验证与交接](../../../docs/handbook/workflows/issue-driven-development.md#验证与交接)按项目流程执行。

**例：刷新后重复启动回合。** 先走「应用传输」确认订阅没有调用启动命令；若是同一命令被重送，再走「持久数据」检查是否返回原回执。用[首跑范例](assets/host-first-run.md#回放与读回)在快照与重新订阅之间加入事件，核对恢复原 Thread、Run、Attempt 和输出，且 Provider 只收到一次启动。
