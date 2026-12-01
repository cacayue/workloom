# 研发期本地决策路由

Owner：Workloom 研发工具维护者（Issue #165）。需要 Linux x86-64、Node 24、uv、Python 3.12、支持 BF16 的 NVIDIA GPU 和 CUDA 12.6 兼容驱动。仓库检查不启动服务。

首次运行 `pnpm router setup`。可用 `HF_ENDPOINT=https://hf-mirror.com` 指定镜像；下载器继承 HTTP_PROXY、HTTPS_PROXY、ALL_PROXY（含 SOCKS）。setup 校验固定 revision 中 provenance 文件记录的模型摘要，再执行两对输入的 GPU 冒烟。更新依赖后重跑 setup。

`pnpm router models` 列出槽位和模型；在运行目录的 models.local.json 中以同名 slots/models 字段覆盖配置。当前支持托管 hf-seq-cls。setup 和 start 接受 --model。默认运行目录为 ~/.cache/workloom-decision-router，可用 WORKLOOM_ROUTER_HOME 覆盖，同一服务的所有客户端须使用相同目录与端口。

`pnpm router start` 预热；评分也会自动启动。`pnpm router status` 或 GET http://127.0.0.1:18741/health 查看 PID、模型身份和已分配显存。WORKLOOM_ROUTER_PORT 可改端口。默认空闲 600 秒退出；启动时用 --idle-timeout 0 禁用。手动运行 `pnpm router stop` 会刷盘并释放显存。WORKLOOM_ROUTER=off 禁用客户端。

从 scripts/workloom-router.mts 导入 evaluateGroups(groups, {slot, model})；每个组提供 premise 和 hypotheses 字符串数组，合计 1–64 对。成功结果 groups 是同序的二维分数；ok:false 时使用调用方的离线路径。resolveSlotModel(slot, model) 返回配置与 identity。ensureServerReady({slot, model, idleTimeout}) 返回健康握手或降级原因。

启动失败查看运行目录 stderr.log、backoff.json 和 nvidia-smi；解决依赖或显存问题后等待 30 秒至 10 分钟退避结束再试。未安装时先 setup。进程意外退出后下一次请求会重新探活；持锁 PID 失效且锁龄超过 20 秒才回收。缓存按模型身份隔离，停服后可删除对应 cache 文件重算。
