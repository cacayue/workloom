# 参考项目维护规则

## 查找与拉取顺序

先查 README、catalog 与主仓 Reference（链接树从 git rev-parse --git-common-dir 上一级找）。已有未登记先预览再限定项目 update --offline。确缺才在线定位上游，按领域登记 projects.json 并 pnpm reference update --project <名称> 拉到主仓再分析。线上搜索另限实时资讯和非仓库文档。

## 维护约束

进上游先读其局部 AGENTS，仅在该项目有效。独立项目保留原路径，默认只读；仅明确在线 update 可克隆或快进，先核 origin 和干净状态。忽略不授权删除。
README 从清单生成，CLI 仅刷新标记导读，保留手写原件及快照。pnpm reference check 查漂移，update --offline --no-register 同步登记项，加 --dry-run 仅预览。检查和预览不写不联网。根跑 node Reference/check-index.mts --catalog，主仓源码齐时再跑无参数版。
