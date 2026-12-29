# P0 基线冻结单

[总计划](PLAN.md) · [验收矩阵](acceptance.md) · 仅研究快照已复算，工程基线待批准。以下命令在仓库根目录运行，只读 Git 对象，不拿当前目录内容冒充历史。

## 冻结前先分清版本

| 口径 | 对象和结果 | 用途 |
|---|---|---|
| 历史传播：原样本 | 70118746，涉及 apps 或 packages 的 570 笔非合并提交 → 523 笔，4,726 次触达 | 固定任务池；减半线 2,363，不扣原型的 77 次，不采用有 51 次差异的 380 笔子样本 |
| 历史传播：对照 | 4cdfecde，同口径 573 笔 → 526 笔，4,738 次触达 | 对照减半线 2,369。三笔桌面提交 507c86a1、e1c2303a、4cdfecde 分别增加 10、1、1 次触达，不改原样本 |
| 源码盘点 | 4cdfecde，597 个 TS 系列文件、85,485 非空行（含注释）、2,493 条解析边，50 条未在集合内解析的导入记录 | 可复算的宽口径对照。不是运行时 SLOC；不能据此判定未使用代码 |
| 运行时旧估算 | 4cdfecde，按静态入口排除 45 文件后为 552 文件、74,378 有效行、2,271 条边 | 83,652 − 9,274 = 74,378，分桶合计 74,384，差 6 行未对齐。缺完整可达清单与去注释器，**暂不作为验收分母**；减半线 37,189 行、1,135 边仅作压力测试 |
| 本轮静态普查 | 998655e3：3,187 条跟踪路径，筛查 1,016 份文本（含 200 份测试与演示），另 14 项仅索引 | [20 类处置表](survey.md)的证据坐标，不是 3,187 份逐行审查，也不替代旧任务池 |
| 改写前对照 | 90bf4c3a 已包含 f77ca1df 的架构评审稿；相对 998655e3，apps、packages、scripts、.github 和 .githooks 无变化 | 文档及 .agents 变动单列。原稿覆盖度固定在 f77ca1df，不用本次新增条款回填旧结果 |
| 开发起点 | 待定：批准提交与隔离切片 | 工程负责人记录完整提交、工作树差量、工具版本与采样时间，重新跑同一统计。新旧并列，禁止换分母 |

在规划工作项附上以下四份记录，由工程负责人和验收者逐项确认。原始旧库及令牌不得进仓；仅登记脱敏样本编号、保管位置和恢复结果。

1. **版本**：以 `git rev-parse HEAD`、`git status --short -uall`、`git diff HEAD --stat` 当次结果为准。原稿的 36 个已修改文件、72 个未跟踪文件仅为当时快照，不沿用作本轮差量。除桌面工作台、快捷键、设置、Diff 与 Story 外，单列 M26 的 [settings-service.ts](../../../apps/server/src/settings/settings-service.ts)（[工作树目录错误原因](../../work/worktrees-directory-locale.md)）、`.agents/` 和文档差量。逐项写采用提交或排除理由；未采用内容留原工作区，切片只从批准的干净提交开始。
2. **入口与权限**：按[协议表](contracts.md)逐条核验 [77 条 HTTP 路由](http-routes.csv)（CSV 带 UTF-8 BOM，Python 用 `encoding="utf-8-sig"` 读取首列“操作”）。另列角色 × 发现 × 挂载 × 直调 × 撤权续页矩阵，记录现有差异及决定人。不能以新名单覆盖旧直调行为。
3. **恢复样本**：隔离副本覆盖旧格式、已删记录、旧摘要、未消费成果、未知写者、在途审批和无驱动。含一致的附件与库外证据，按[恢复合同](state-and-recovery.md)从原入口读回。未验证恢复的副本不能用作回退点。
4. **指标**：记录下面两段输出，另留文件集合、边列表及未解析项。复核别名、生成文件和动态导入；若无法还原旧有效行和边清单，标未知并单独评审替代口径，不宣称减半。P1.1 另记规则定义位置与执行核验位置，前者同源，后者不得删除。

## 哪些证据能放行哪一批

先把版本和适用范围对齐。其余证据按受影响的动作分别签认，记录通过、带条件保留或阻断的原因。下表是裁决规则，不代表已经取得证据。

| 决定人 | 候选必须提供 | 缺失时的处理 |
|---|---|---|
| 发行与数据负责人 · A29/A30/A34 | 按[恢复演练](state-and-recovery.md#恢复副本与首次初始化)复现旧指引遗漏；分开验证缺失、同源且完整、证据领先、身份错配和首次初始化中断 | 不批准依赖该副本的写入迁移或换版；工具与菜单的无库改动可独立审 |
| 执行与驱动负责人 · A01/A02/A19 | [2026-12-28 确认](../../work/m1.10-architecture-plan.md#已确认的口径与首批阻断)：默认只验 Codex、Pi、Antigravity，旧稿未具名的第四种本次不适用。逐一列绑定样本、答复结果能否核实、是否支持分叉及原生标识丢失后的查回条件。支持、明确不支持、未证实分列 | 保留历史读法；有具体历史绑定或注入驱动时，按来源单列核验。没有证据的通道只能给出待核对结果，不能宣称可自动恢复 |
| Host 与桌面负责人 · A04/A05/A21/A36 | 旧客户端的可见、直调、撤权和错误样本；变更一次工具参数或菜单键时，分别列出声明位置、实际核验点和消费者 | 涉及权限的差异未裁决，保留原入口。菜单另有输入法和焦点对照，不等待驱动故障注入 |
| 工程与验收负责人 · A47 | 任务、改前与候选触达并集、保留原因、一次性迁移成本及复现命令 | 没有同口径分母则不报告全仓收益；不据此搁置恢复缺口 |

原程序能打开空库、旧库能完成 SQL 迁移、用户能从原入口取回自己的历史是三个不同结果。主库 25 份历史迁移中 9 份未显式赋值 `user_version`，其中 6 份在首次设为 17 之后；核[迁移日志及外键检查](../../../apps/server/scripts/verify-sqlite-migration.mts)和实际读回，不能据版本号判定漏迁移。

## 历史复算

同一提交内按路径去重，不追溯改名。分别将 REV 设为 70118746、4cdfecde 和获准提交，保留各自输出。对每个需求先核验行为等价，再记仍改、可撤、替代和新增的路径并集。只有整个路径不再因该需求修改才计节省。

```sh
REV=70118746 python3 - <<'PY'
import os
import subprocess as sp
from pathlib import PurePosixPath
data=sp.check_output(['git','log',os.environ['REV'],'--no-merges','--format=@@%H','--name-only','--','apps','packages'],text=True)
def keep(f):
    return (f.startswith(('apps/desktop/','apps/server/','packages/contracts/','packages/provider-core/'))
            and PurePosixPath(f).suffix in ('.ts','.tsx','.mts','.mtsx','.css','.sql')
            and not any(k in f for k in ('__tests__','.test.','stories','.story.','fixture','/.storybook/')))
counts=[len(set(filter(keep,c.splitlines()[1:]))) for c in data.split('@@')[1:]]
print(len(counts),sum(n>0 for n in counts),sum(counts),sum(n==1 for n in counts),sum(n for n in counts if n>10))
PY
```

输出依次为非合并提交数、过滤后提交数、总触达、单文件提交数、超过十文件提交贡献的触达。70118746 预期 `570 523 4726 93 3265`，4cdfecde 预期 `573 526 4738 95 3265`。原样本若只优化最后一组，需从 3,265 降到 902；抽样不能替代全量回放。

## 源码盘点复算

使用仓库已有 TypeScript 6.0.3。按有向文件对去重，包含类型导入，外部依赖不计。输出版本、文件数、非空行、内部边、未命中次数。留清单时分别输出 files、展开的 edges，并在 outside 分支记录 f 与 n。对照版本只替换 REV。

```sh
REV=4cdfecde node <<'JS'
const {execFileSync}=require('node:child_process'), ts=require('typescript'), path=require('node:path').posix
const rev=process.env.REV
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024})
const files=git('ls-tree','-r','--name-only',rev,'--','apps/desktop/src','apps/desktop/electron','apps/server/src','packages/contracts/src','packages/provider-core/src')
  .split('\n').filter(f=>/\.(tsx?|mts|cts)$/.test(f) &&
  !/\.d\.ts$|__tests__|\.(test|spec|stories|story|gen)\.|\/(stories|fixtures?|mocks?|_generated|tests?)\/|fixture/i.test(f))
const known=new Set(files), edges=new Set()
let lines=0, outside=0
for(const f of files){
  const body=git('show',rev+':'+f)
  lines+=body.split('\n').filter(x=>x.trim()).length
  for(const {fileName:n} of ts.preProcessFile(body,true,true).importedFiles){
    const base=n.startsWith('.') ? path.join(path.dirname(f),n).replace(/\.js$/,'')
      : n.startsWith('@/') ? 'apps/desktop/src/'+n.slice(2)
      : /^@workloom\/(contracts|provider-core)$/.test(n) ? 'packages/'+n.split('/')[1]+'/src/index.ts' : null
    if(!base)continue
    const target=['','.ts','.tsx','.mts','.cts','/index.ts','/index.tsx'].map(x=>base+x).find(x=>known.has(x))
    if(target)edges.add(f+'>'+target)
    else outside++
  }
}
console.log(ts.version, files.length, lines, edges.size, outside)
JS
```

## 评审预算，不是收益承诺

| 轻量方案旧估算 | 计算口径 | 结果 |
|---|---|---|
| 有效行 | 旧估算 74,378 行；毛减 11,000–18,500，新增 2,600–4,500，扣重 1,000–1,800 | 净减 4,700–14,900；距减半最少还差 22,289 行 |
| 依赖边 | 旧估算 2,271 条；减 480–760，增 100–180 | 剩 1,611–1,971 条 |
| 历史触达 | 70118746 原样本 4,726 次；减 320–600，增 40–90 | 剩 4,166–4,496 次 |

结构试点先回放两种改动：调整一个现有工具参数、增加一个仅 root 可见的隔离样例。分别记录旧版与候选必须同步修改的定义、调用点和保护点；新增解析器、映射或兼容分支都要计入。只有重复定义确实减少、保护不变且新维护成本可解释，才向其他模块推广。

不同单位不相加。首次迁移、测试及持续维护单列，人时未知。六组规则的 16→7 只是候选定义数；宽松覆盖 290 次不等于可省 290 次。

P0 退出记录格式：版本与差异决定｜样本和读回证据｜权限矩阵例外｜统计结果与未知项｜签署人和日期｜允许开始的切片。涉及首批的差异未决则不放行；其余未知仅限制对应结论。
