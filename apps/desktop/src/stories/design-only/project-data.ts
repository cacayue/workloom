export const goalsData = [
  {
    id: 'g-refund',
    project: '66Cafe',
    title: '部分退款与财务对账',
    domain: 'Coffee.Order',
    expanded: true,
    items: [
      { id: 't-1', title: '退款金额与可退余额核心校验', status: 'done', source: 'Local MD' },
      { id: 't-2', title: '部分退款与幂等键改造', status: 'decision', source: 'codex · 运行中', linkCard: 'decision', threadId: 'refund', worktreeId: 'wt-1' },
      { id: 't-3', title: '财务对账单测与台账契约同步', status: 'review', source: 'pi · 已完工', linkCard: 'review', threadId: 'reconcile', worktreeId: 'wt-1' },
      { id: 't-4', title: '补齐部分退款的财务对账 CSV 导出字段', status: 'todo', source: 'Local MD' }
    ]
  },
  {
    id: 'g-pos',
    project: '66Cafe',
    title: 'POS 断网重连幂等拦截',
    domain: 'Coffee.Device',
    expanded: true,
    items: [
      { id: 't-5', title: '本地订单队列持久化', status: 'done', source: 'GH #410' },
      { id: 't-6', title: '门店 POS 断网重连后重复推送订单的幂等拦截', status: 'todo', source: 'GH #412' }
    ]
  },
  {
    id: 'g-member',
    project: '66Cafe',
    title: '会员积分与退款扣减联动',
    domain: 'Coffee.Membership',
    expanded: false,
    items: [
      { id: 't-7', title: '退款触发积分回退事件监听', status: 'done', source: 'Local MD' },
      { id: 't-8', title: '会员端退款明细展示', status: 'done', source: 'Local MD' }
    ]
  },
  {
    id: 'g-wl-workbench',
    project: 'workloom',
    title: '统一对话工作台与知识索引',
    domain: 'Workloom.Core',
    expanded: true,
    items: [
      { id: 'wl-1', title: '落地 FTS5 中文短词检索', status: 'running', source: 'codex · 运行中', threadId: 'wl-fts', worktreeId: 'dev' },
      { id: 'wl-2', title: '补齐多 Worktree 派发与隔离', status: 'todo', source: 'Local MD' }
    ]
  },
  {
    id: 'g-wl-runtime',
    project: 'workloom',
    title: '本地运行时与多分支状态同步',
    domain: 'Workloom.Runtime',
    expanded: true,
    items: [
      { id: 'wl-3', title: 'Worktree 级联记忆与状态持久化', status: 'done', source: 'Local MD' },
      { id: 'wl-4', title: '多项目并存下的收件箱聚合视图', status: 'todo', source: 'GH #18' }
    ]
  }
];

export const prsData = [
  { id: 518, group: 'authored', title: 'fix(design): classify handoff files and guard Git tracking', repo: '66cafe/66cafe_development', author: 'cacayue', host: 'Local Host', add: 1269, del: 1, time: '5d ago', checks: 'pass', threadId: 'refund' },
  { id: 246, group: 'authored', title: 'docs(design): deliver approved Provider v12 to main (#244)', repo: '66cafe/66cafe_development', author: 'cacayue', host: 'Local Host', add: 41222, del: 17, time: '7d ago', checks: 'warn', threadId: 'reconcile' },
  { id: 33, group: 'others', title: 'feat(order): partial refund composite idempotency key', repo: '66cafe/66cafe_order', author: 'Samuele95', host: 'Local Host', add: 224, del: 0, time: '2d ago', checks: 'pass', threadId: 'refund' }
];
