---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/689
---

# 驱动声明导入范围与原生请求失效 · 本地编号 2026122808

[P1.3](../plans/2026-12-27-architecture/migration.md)，基线 7901f2bb。保留注册、公开接口与旧历史，不改存储格式、账号或授权模型。

## 验收标准

- [ ] C14/C34：三驱动登录、探测、历史及绑定各自核验；实例替换不误续接，权限仍由 Host 判断。
- [ ] A20：显式和缺省配置、无驱动、环境锁与掩码等价；旧前缀只精确去一次。

## 执行步骤（Tasks）

- [x] 调整驱动声明、历史解析与配置装配，完成隔离自验。
- [ ] 独立验真 C14、C34 与 A20，按证据决定是否合回。

## 验收证据

2026-12-28 实施自验，基线 7901f2bb。本机资料目录 `~/.local/share/agent/artifacts/MyAgent/p13-689/`。使用非 Git 私有临时目录、空 HOME 和隔离数据库，未发送模型请求。

### 原生程序与合成历史

- `native.log`：真实 Host 逐实例刷新均 HTTP 200。Codex 0.180.0 未登录、error；Pi 认证 unknown、warning；Antigravity 未登录、warning。三者模型数均为 0。未验证真实账号登录成功、付费执行或原生答复结果。分叉能力声明仅 Codex 支持，Pi 与 Antigravity 不支持，未实测原生分叉。
- `candidate.log`：注册表连接原生 Codex thread/read（原工作目录已不存在）、Pi RPC（本地 JSONL），Antigravity 由本地读者读取合成 transcript。三条历史读回。Pi、Antigravity 错线程、目录、原生 ID 均拒绝。三个静态前缀分别剥离，双前缀只去一次，相似正文保留。
- `baseline.log` 对照：同一 ID 修改 binaryPath 为不存在的程序，旧版仍进入三种原生打开路径，Antigravity 还可导入旧历史。候选三者在 prepareEntry 返回 INSTANCE_MISMATCH，旧历史导入均为 null。作用域为本次 Host 观察到的替换；旧绑定行没有驱动、账号或代次，跨离线换号不能据此证明身份。缺失原生标识时不据名称找回。

### 受控 Host 与门禁

- `control.log`：已有受控驱动的 /status 成功；不支持、缺实例、非项目目录分别 400、409、400。超时后命令 409，重探后 200，两次执行均未进入提示队列。零驱动列表为空、命令 409。缺省解析读到 binaryPath，环境锁可见，掩码回填一致；真实 Host 缺旧值拒存 400。两代历史引用与相似正文分离。空、截断或异主绑定均拒读且拒覆盖。
- 首轮 check 类型检查发现旧前缀导出仍有消费者、文件常量误作类型；保留同源导出并修正导入。首轮测试 435/436，注册工厂的类型化配置调用受身份校验误伤，改在 Host 接纳实例时检查。`check3.log` 六项通过；`test2.log` 43 文件、436 项通过。取证脚本首轮服务调用和基线旧路径解析错误另存 first 日志。
