# P5 技术方案｜一种工具选择结果，多种调用入口

[决策](PLAN.md) · [分阶段验收](02-acceptance.md)。以下为基线源码推演，接口是草图。

## 依赖与取舍

[Host 组合根](../../../apps/server/src/host-program.ts#L100)显式创建业务用例和适配器，沿用 Effect Layer / Scope 管资源，监听成功后发布挂载选择器。Runtime 保留 Thread、Input、Run、Attempt、排队、审批、取消、恢复及会话，不导入记忆或工作台。Knowledge 管引用、可见性和查读；Memory 管经验版本与纠错；Dream 调用二者和已有执行能力。Desktop 经受守卫的本机入口绑定主体，MCP 绑定活动执行，CLI 只做客户端或独立命令，不绕过 Host 写经验。

基线方案是往三组数组继续加工具，成本低但 Pi 仍会漏掉非编排工具。另一极端是动态插件框架，目前无第三方进程内加载需求，不承担扫描、版本协商、生命周期和卸载成本。选择静态函数组合：新增业务只改自己的用例、真实入口和 Host 组合声明。第二种模块出现相同资源管理问题前，不抽取模块基类、事件总线或第二套 DI。

## 最小接口

```ts
type Knowledge = {
  search(reader: KnowledgeReader, query: SearchQuery): Promise<SearchPage>;
  read(reader: KnowledgeReader, ref: KnowledgeRef): Promise<KnowledgeDocument>;
};
type Memory = {
  save(writer: MemoryWriter, input: SaveMemoryInput): Promise<SavedMemory>;
};
type AgentTool = {
  readonly definition: ToolDefinition;
  invoke(caller: AgentCaller, input: unknown): Promise<unknown>;
};
type ToolProfile = {
  readonly definitions: readonly ToolDefinition[];
  readonly instructions: string;
  readonly fingerprint: string;
};
```

业务函数参数只传可信的读写范围与业务数据。参考 [Agent 查询绑定](../../../apps/server/src/runtime/agent-run-details.ts#L6)，每次从活动会话绑定项目、checkout、Run、Attempt，异步返回前和实际提交前复核。MCP 参数不能自证身份。AgentTool 将定义与调用绑定以防分叉，维护成本是协议描述与参数校验需同步；ToolProfile 是从选中工具派生的不可变描述，成本是稳定排序、版本与缓存失效。二者只服务工具入口，业务函数不实现插件接口。

## 生产路径与反例

1. [派发](../../../apps/server/src/runtime/run-dispatch.ts#L91)保留驱动可达性和委派执行上限，通过注入选择器组合角色、提交范围与当前授权。按名称去重校验，重名拒绝装配。每个会话绑定同一次选择的执行映射；列表只能收窄，直接调用既要命中映射又要通过实时授权。知识操作不落入[仅 parent 分支](../../../apps/server/src/mcp/orchestration-handlers.ts#L231)。
2. [MCP 列表](../../../apps/server/src/mcp/orchestration-mcp-server.ts#L49)不再重选数组。[Pi](../../../apps/server/src/providers/pi/orchestration-extension.ts#L20)消费选中定义而非过滤 parent 全集；扩展[驱动挂载契约](../../../packages/provider-core/src/session/session-types.ts#L27)，Codex 所需名称从定义派生。Antigravity 保留[旧说明去除](../../../apps/server/src/providers/antigravity/runtime.ts#L28)并读回新说明。撤掉重复选择逻辑，不删除协议特有错误和结构化返回。
3. [root 与 board](../../../apps/server/src/mcp/orchestration-tools.ts#L44)同名工具不代表同权。[Registry](../../../apps/server/src/mcp/mcp-session-registry.ts#L73)按角色和稳定描述复用工厂，不逐轮创建闭包；只缓存描述，不缓存许可。保留同一注册表、实例、会话、线程、有效凭据、策略与驱动检查。正文版本、时间、Run ID 不进工具指纹。挂载不兼容时沿用[关闭连接后恢复原生线程](../../../apps/server/src/runtime/session-entry.ts#L281)，不承诺任意驱动热切换。
4. [通知合并](../../../apps/server/src/persistence/runtime/delegation-store.ts#L277)当前按父线程查找排队批次。专业任务出现后必须补来源归属与分批，覆盖预留 Run、迟到、停止和重启；本期不新增空 Task 表。
5. Dream 手动与空闲入口复用同一整理用例。记录批次来源、进度和模型选择，复用已有执行器；[输入来源约束](../../../apps/server/src/persistence/runtime/schema.ts#L64)不允许伪造用户消息或成员通知。F7 先核定内部触发归属与恢复路径，不另建队列、常驻 Bot 或 Provider 管理器。
6. 逐来源进度不等于逐条删除。F3 保存可定位的条目与原始依据关系，删除后仅保留阻止同一旧依据再生所需的最小标识，不复制正文。F7 验证同一来源两条经验可分别处理，不用主题黑名单或整段跳过。

### 2026-12-24 接入补充

按 [ADR 0035](../../decisions/0035-knowledge-workbench.md)，Host 在调用整理任务前选出一个可运行项目。用来源进度、首次就绪时间、批次和预算恢复候选，不改普通 Run 领取算法。项目与目标 Provider 的原始资料授权在发送前复核。稳定短指令随能力挂载，动态提示仅作当前回合低权限参考，不能改变工具指纹。

Desktop 共用工作台容器、右侧标签、线程与草稿。[F9](../../architecture/07-knowledge-memory.md#知识转化与持续改进) 用现有任务、原件引用和局部 Diff 表达建议；仅整理来源关联 Dream 批次。前台提案不创建批次、不占整理名额。正式文件仍经项目写入流程修改，不让记忆工具写 Git 正文。
