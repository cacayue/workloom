# Matt Pocock Skills · Workloom 适配

先读 [根规则](../../../AGENTS.md) 和当前任务。Issue 维护范围、接受条件和进度；需要仓内细节时，沿 Issue 读取 `docs/work-items/issue-N/` 对应文件。执行证据按 [artifacts 规则](../../../artifacts/AGENTS.md) 保存。

- 术语引用 [产品文档](../../../docs/product/README.md) 或拥有该术语的架构正文。没有专用词汇表时更新所属正文，不另造词汇副本。
- 跨任务的架构选择记录于 [架构决定](../../../docs/decisions/README.md)；局部任务选择留原 Issue。已确认决定按原范围使用。
- 查当前实现时引用实际文件、调用链和验证。建议说明可选项、适用条件和验证动作；缺证据写明缺项，不猜状态。
- 诊断和验收优先复用已有检查或复现入口。按[测试编写边界](../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)，测试文件默认只读；运行已有测试不授予写权。只有任务合同或用户本轮明确授权，才采用 TDD 或新增、修改、删除测试文件。
- 讨论默认不写文件。需持久化时，沿 [文档生命周期](../../../docs/handbook/standards/document-lifecycle.md) 和当前 Issue 授权写回现行来源。使用宿主实际允许的执行方式；方法本身不授权委派。
