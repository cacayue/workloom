# Host 反馈处置清单

[实施单](../../work/unified-feedback.md) · bed38f9e5 · 路径相对 apps/server/src。按事实产生点分组，关联[场景矩阵](PLAN.md#05-场景矩阵与验收读回)。表中删除为目标，不代表已经清除。

| 入口 | 文件与定位 | 处置与依据 | 后续读回 |
| --- | --- | --- | --- |
| L01、L08 首轮与重读 | runtime/record-history.ts recordedHistory、thread-read.ts history | 删除在读取输入前判为空的捷径，保留没有记录仓储时不可用、身份冲突和导入状态 | B3 首轮等待与真实读取失败对照 |
| L02 健康、设置 | providers/provider-registry.ts modelUnavailable、initialSnapshot、composer、resolveModel | 去除有现成实例原因却只抛无参数异常的路径；保留启用状态、能力、热更新检查 | B1 区分原因，切换实例重读 |
| L02、L07 派发 | runtime/run-dispatch.ts revalidate、dispatchError | 删除模型和权限二选一误报与直接转换异常文本；保留两次校验和 notSent | B1 结构化安全原因，B3 失败回合仅一次操作 |
| L03、L04 工作区与命令 | transport/http/routers.ts providers.workspace、runtime/composer-target.ts checkComposerTarget | 保留目标与引用检查，不让技能读取替代目录授权 | B1 单独区分候选读取和必要检查 |
| L05 受理 | runtime/send-message.ts、transport/http/error-mapper.ts mapHttpError | 保留状态码、引用边界与原命令。执行异常映射须区分子原因，不暴露私有数据 | B1 拒绝与丢回执分别读回 |
| L06 队列、答复 | persistence/runtime/queue-store.ts pauseUnknownSteer、execution-store.ts steer_released、runtime/attempt-control.ts | 保留暂停、版本比对和应答核对，不能根据刷新清队列 | B4 原请求核对零派发 |
| L07 停止与运行 | persistence/runtime/cancellation-store.ts、runtime/attempt-state.ts mapSessionError、toErrorInfo | 保留停止待定与原错误码，去除将任意异常直接作为用户诊断的路径 | B1 安全展示，B4 停止未确认 |
| L08、L09 权限与成员 | runtime/thread-reference.ts、persistence/runtime/delegation-store.ts | 保留原成员绑定和撤权检查 | B4 逐成员回查，不恢复旧正文 |
| L10 结果与独立操作 | runtime/workspace-git.ts、filesystem.ts、process/background-jobs.ts、persistence/runtime/run-query.ts | 保留目标、运行记录、任务结果与独立读回；不改变 Git 和进程操作 | B4 原对象与实际副作用 |
| 用量、驱动与传输 | providers/codex/_internal/usage-limits.ts、session-error.ts、providers/acp/protocol/protocol.ts | 保留驱动协议事实，诊断不得直接展示或复制原始报错 | B1 只允许安全参数，B4 不以零代替不可用 |
