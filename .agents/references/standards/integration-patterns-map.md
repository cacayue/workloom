# 现代集成设计与经典 EIP 对照

按当前问题查表。经典名取自 Gregor Hohpe 与 Bobby Woolf 的 [Enterprise Integration Patterns 目录](https://www.enterpriseintegrationpatterns.com/patterns/messaging/toc.html)。最后一栏是选型条件，不代表 Workloom 已部署相应设施。

## 集成风格

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 批量交换 | File Transfer | 跨系统搬运快照 | 约定完成标记 |
| 共享表 | Shared Database | 多个应用访问同一状态 | 明确唯一写入责任 |
| 同步 RPC | Remote Procedure Invocation | 立即取得结果 | 超时不等于未执行 |
| 异步投递 | Messaging | 双方不同时在线 | 明确交付时限 |

## 消息系统基础

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 队列或主题 | Message Channel | 连接收发端 | 指定所有者 |
| 信封与正文 | Message | 封装一次交付 | 区分事件与尝试 ID |
| 处理流水线 | Pipes and Filters | 组合独立步骤 | 逐段限制积压 |
| 分派器 | Message Router | 选择去向 | 未匹配要有出口 |
| 协议映射 | Message Translator | 格式不一致 | 不可静默丢语义 |
| 收发端口 | Message Endpoint | 应用接入通道 | 在此解码 |

## 消息通道

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 工作队列 | Point-to-Point Channel | 一项任务交给一个消费者 | 仍可能重投 |
| 主题订阅 | Publish-Subscribe Channel | 多个独立观察者 | 各自跟踪进度 |
| 类型化主题 | Datatype Channel | 隔离不同载荷 | 约定 schema |
| 拒收隔离 | Invalid Message Channel | 输入不合契约 | 记录拒因 |
| 死信队列 | Dead Letter Channel | 反复投递失败 | 修复后受控重放 |
| 持久投递 | Guaranteed Delivery | 崩溃不丢已确认消息 | 不保证只执行一次 |
| 驱动桥接 | Channel Adapter | 接入异构接口 | 隔离供应商字段 |
| 跨通道转发 | Messaging Bridge | 连接不同消息系统 | 防循环 |
| 共享消息骨干 | Message Bus | 多应用共享通道与契约 | 不默认建设 |

## 消息构造

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 异步指令 | Command Message | 要求执行动作 | 指定责任方 |
| 状态快照 | Document Message | 交换一份数据 | 带版本 |
| 领域事件 | Event Message | 广播既成事实 | 勿冒充指令 |
| 异步应答 | Request-Reply | 分离请求与结果 | 设置截止时间 |
| 回复通道 | Return Address | 指定响应去向 | 验证地址权限 |
| 关联键 | Correlation Identifier | 配对请求与结果 | 不同于去重键 |
| 分片序号 | Message Sequence | 重组有序片段 | 标识缺片 |
| 截止时间 | Message Expiration | 阻止过期工作 | 消费前检查 |
| 格式版本 | Format Indicator | 选择解码器 | 拒绝未知格式 |

## 消息路由

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 内容分派 | Content-Based Router | 按任务能力选执行器 | 显式兜底 |
| 订阅过滤 | Message Filter | 拦下不相关事件 | 记录过滤条件 |
| 动态路由表 | Dynamic Router | 随能力注册调整去向 | 处理撤销注册 |
| 定向扇出 | Recipient List | 一次发给指定集合 | 固定本次名单 |
| 任务拆分 | Splitter | 按项并行 | 保留父项关联 |
| 结果聚合 | Aggregator | 汇总相关结果 | 定义完成条件 |
| 序号缓冲 | Resequencer | 恢复接收顺序 | 限制等候窗口 |
| 拆分处理再合并 | Composed Message Processor | 逐项走不同处理链 | 保留项身份 |
| 并发询问与汇集 | Scatter-Gather | 比较多个执行结果 | 处理部分失败 |
| 随消息携带步骤 | Routing Slip | 每次路径不同 | 仅准入许可步骤 |
| 持久状态机 | Process Manager | 协调跨步决策 | 记录恢复位置 |
| 中介路由 | Message Broker | 集中分派规则 | 避免塞入全部业务逻辑 |

## 消息转换

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 协议封装 | Envelope Wrapper | 附加传输元数据 | 保留原始身份 |
| 上下文补齐 | Content Enricher | 缺少必要字段 | 标明来源 |
| 字段投影 | Content Filter | 仅传必要内容 | 先剔除敏感值 |
| 受控对象引用 | Claim Check | 正文过大 | 引用有权限与寿命 |
| 协议规范器 | Normalizer | 多种格式同一含义 | 保留无法归一的差异 |
| 共享领域契约 | Canonical Data Model | 避免两两翻译 | 限于共同语义 |

## 消息端点

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 领域网关 | Messaging Gateway | 隐藏传输细节 | 暴露领域动作 |
| 边界映射器 | Messaging Mapper | 领域与线格式不同 | 显式转换 |
| 本地事务客户端 | Transactional Client | 原子确认或发送 | 不延伸到外部副作用 |
| 拉取消费 | Polling Consumer | 按容量取件 | 限制批量 |
| 推送消费 | Event-Driven Consumer | 到达即处理 | 限制并发 |
| 工作池 | Competing Consumers | 分摊同类任务 | 避免重复副作用 |
| 端内分派 | Message Dispatcher | 选择本地处理器 | 区分通道与处理器 |
| 选择性读取 | Selective Consumer | 只接特定任务 | 防止其余任务饥饿 |
| 持久订阅 | Durable Subscriber | 断线续读 | 规定保留期 |
| 幂等接收 | Idempotent Receiver | 重复送达 | 去重与效果原子提交 |
| 服务调用适配 | Service Activator | 复用领域服务 | 不复制业务逻辑 |

## 系统管理

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| 管理通道 | Control Bus | 隔离运维控制 | 单独鉴权 |
| 诊断绕行 | Detour | 临时插入检查 | 保留原路径 |
| 旁路采样 | Wire Tap | 观测不干扰主流 | 录包脱敏 |
| 逐跳轨迹 | Message History | 定位走过的节点 | 限制元数据增长 |
| 消息归档 | Message Store | 异步查询历史 | 明确保留期 |
| 应答代理 | Smart Proxy | 跟踪双向会话 | 保留关联键 |
| 探针消息 | Test Message | 验证真实链路 | 隔离业务效果 |
| 通道清理 | Channel Purger | 清除残留消息 | 先界定范围并授权 |

## 现代工程补丁与 AI Agent 映射

| 现代对应概念 | 经典 EIP 术语 | 解决的问题 | 适用与避坑 / Workloom 落点 |
| --- | --- | --- | --- |
| Transactional Outbox / Inbox | Guaranteed Delivery / Idempotent Receiver | 避免业务提交与发消息双写分裂 | 同事务记录待发项；接收端原子去重 |
| Saga | Process Manager | 跨系统提交无法一起回滚 | 补偿已完成步骤，失败可接管 |
| Event Log / Replay | Message Store / Wire Tap | 重现执行分歧 | 固定工具结果与时钟，不重复调用工具 |
| Backpressure | Polling Consumer | 生产快于消费 | 有界缓冲，高水位暂停 |
| Circuit Breaker / Bulkhead | 无直接等价 | 依赖故障耗尽并发 | 按执行器隔离配额，熔断后有限探测 |
| CloudEvents / AsyncAPI | Envelope Wrapper / Message Channel | 事件身份与异步接口难以发现 | 前者描述信封，后者描述通道契约 |
| MCP / ACP / A2A 反腐层 | Channel Adapter / Normalizer | 工具、编辑器代理与代理间协议语义不同 | 逐协议映射能力、审批与取消 |
| HITL Durable Workflow | Process Manager | 跨重启等待人工决定 | 持久化审批身份、期限与状态，拒绝重复恢复 |
