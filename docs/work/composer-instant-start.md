---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/904
---

# 新建对话即开即用，按需校验输入内容

## 验收标准

- [x] 同项目连续新建十次不全量读技能；技能慢或失败时普通文本首次 Enter 只派发一次，重开可见。
- [x] 无有效目标可写禁发、保留草稿不补发，无加载误报；跨项目不沿用旧授权。
- [ ] 命令、技能、引用按需检查，保留上传、隔离工作区、断线恢复及 Host 授权。

## 执行步骤（Tasks）

- [x] 复用现有模型快照，精简输入框阻断与提示，不新增缓存或改变发送协议。
- [x] 在隔离桌面核对请求和首次发送读回。

## 验收证据

2027-01-02，bbced05e0 加本地差量，隔离 Electron 与同版 Host。旧版延迟 Provider 列表出现核对失败，新版同条件无误报、保留草稿、零补发。草稿从 alpha 移至 beta 后显式只读改为目标项目继承。同项目十次留稿新建未请求 Provider 列表或工作区。模拟技能请求失败后，普通文字一次 Enter 仅一次 launch；真实 Codex 回复 OK-941，重载可见，Host 一条 dispatched 输入、一条 succeeded 运行。直接输入 /status 只请求不带技能的校验及命令接口。check:fast 通过。隔离引用、上传与断线恢复仍待专项复验。
