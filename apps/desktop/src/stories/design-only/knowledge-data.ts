export const dddDomains = {
  'Coffee.Order': {
    id: 'Coffee.Order',
    name: '订单与结算',
    code: 'Coffee.Order',
    expanded: true,
    summary: '负责全渠道订单状态流转、多次部分退款幂等校验以及与财务台账的异步结算冲正。',
    aggregates: ['Order', 'RefundRecord'],
    upstream: ['Coffee.Product'],
    downstream: ['Coffee.Device', '财务台账'],
    categories: [
      { key: 'rule', name: '业务规则', expanded: true, docIds: ['refund', 'order-lifecycle'] },
      { key: 'contract', name: '接口合约', expanded: true, docIds: ['ledger-contract'] },
      { key: 'ui', name: '交互规范', expanded: true, docIds: ['refund-modal'] },
      { key: 'ops', name: '排障经验', expanded: true, docIds: ['reconciliation'] }
    ],
    relations: [
      { label: '部分退款与幂等校验 (codex)', threadId: 'refund' },
      { label: '财务对账单测 (pi)', threadId: 'reconcile' }
    ]
  },
  'Coffee.Product': {
    id: 'Coffee.Product',
    name: '商品与定价',
    code: 'Coffee.Product',
    expanded: false,
    summary: '管理饮品 SPU/SKU、杯型与加料叠加定价及门店菜单增量同步。',
    aggregates: ['Product', 'PriceRule'],
    upstream: ['总部商品中心'],
    downstream: ['Coffee.Order'],
    categories: [
      { key: 'rule', name: '业务规则', expanded: true, docIds: ['pricing'] },
      { key: 'contract', name: '接口合约', expanded: true, docIds: ['menu-sync'] }
    ],
    relations: []
  },
  'Coffee.Membership': {
    id: 'Coffee.Membership',
    name: '会员与权益',
    code: 'Coffee.Membership',
    expanded: false,
    summary: '维护储值余额、积分抵扣规则与部分退款后的权益按比例回退机制。',
    aggregates: ['MemberAccount', 'PointLedger'],
    upstream: ['微信会员体系'],
    downstream: ['Coffee.Order'],
    categories: [
      { key: 'rule', name: '业务规则', expanded: true, docIds: ['membership'] }
    ],
    relations: []
  },
  'Coffee.Device': {
    id: 'Coffee.Device',
    name: '设备与履约',
    code: 'Coffee.Device',
    expanded: false,
    summary: '对接门店自动咖啡机制作队列、POS 断网重连幂等及异常人工接管。',
    aggregates: ['BrewJob', 'DeviceHeartbeat'],
    upstream: ['Coffee.Order'],
    downstream: ['门店 Touch 屏'],
    categories: [
      { key: 'ops', name: '排障经验', expanded: true, docIds: ['device-queue'] }
    ],
    relations: []
  },
  'Workloom.Core': {
    id: 'Workloom.Core',
    project: 'workloom',
    name: '工作台与内核',
    code: 'Workloom.Core',
    expanded: true,
    summary: '定义 Workloom 桌面工作台骨架、统一对话线程模型、FTS5 知识索引与多 Worktree 级联上下文。',
    aggregates: ['Thread', 'WorktreeSlot'],
    upstream: ['Local Git'],
    downstream: ['Workloom.Runtime'],
    categories: [
      { key: 'arch', name: '架构文档', expanded: true, docIds: ['wl-tech-stack', 'wl-workbench'] }
    ],
    relations: [
      { label: '落地 FTS5 中文短词检索 (codex)', threadId: 'wl-fts' }
    ]
  }
};

export const kbDocs = {
  refund: {
    id: 'refund',
    domainId: 'Coffee.Order',
    categoryName: '业务规则',
    folder: 'docs/product',
    filename: 'refund.md',
    path: 'docs/product/refund.md',
    title: '部分退款与幂等校验',
    aliases: ['部分退费', '退款规则', 'idempotency'],
    dirty: true,
    outlinks: ['ledger-contract', 'refund-modal'],
    backlinks: ['order-lifecycle', 'reconciliation', 'membership'],
    relations: [
      { label: '部分退款与幂等校验 (codex)', threadId: 'refund' },
      { label: '财务对账单测 (pi)', threadId: 'reconcile' }
    ],
    source: `---\ndomain: Coffee.Order\ntype: rule\naliases: [部分退费, 退款规则, idempotency]\n---\n# 部分退款与幂等校验\n\n1. 订单支付成功后 24 小时内支持退款，须先校验可退余额。\n2. 订单支持多次部分退款，累计金额不超过实付总额。\n3. 每次请求携带 \`order_id:item_id\` 复合幂等键，外部超时统一标记 Unknown 并触发对账。\n4. 退款成功后异步写入 [[ledger-contract]]，前端交互见 [[refund-modal]]。`,
    diff: [
      { type: 'ctx', text: '  1. 订单支付成功后 24 小时内支持退款，须先校验可退余额。' },
      { type: 'del', text: '- 2. 订单仅支持单次全额退款。' },
      { type: 'add', text: '+ 2. 订单支持多次部分退款，累计金额不超过实付总额。' },
      { type: 'add', text: '+ 3. 每次请求携带 order_id:item_id 复合幂等键，外部超时统一标记 Unknown 并触发对账。' },
      { type: 'add', text: '+ 4. 退款成功后异步写入 [[ledger-contract]]，前端交互见 [[refund-modal]]。' }
    ]
  },
  'order-lifecycle': {
    id: 'order-lifecycle',
    domainId: 'Coffee.Order',
    categoryName: '业务规则',
    folder: 'docs/product',
    filename: 'order-lifecycle.md',
    path: 'docs/product/order-lifecycle.md',
    title: '订单生命周期',
    aliases: ['订单状态机', '履约状态'],
    dirty: false,
    outlinks: ['refund', 'ledger-contract'],
    backlinks: [],
    relations: [{ label: '部分退款与幂等校验 (codex)', threadId: 'refund' }],
    source: `---\ndomain: Coffee.Order\ntype: rule\n---\n# 订单生命周期\n\n- 主状态流转：待支付 → 已支付 → 制作中 → 已完成。\n- 已支付与已完成订单均允许进入 [[refund]] 流程。\n- 终态结算变更同步写入 [[ledger-contract]]。`,
    diff: []
  },
  'ledger-contract': {
    id: 'ledger-contract',
    domainId: 'Coffee.Order',
    categoryName: '接口合约',
    folder: 'docs/arch',
    filename: 'ledger-contract.md',
    path: 'docs/arch/ledger-contract.md',
    title: '财务台账与对账契约',
    aliases: ['台账契约', 'ledger'],
    dirty: false,
    outlinks: ['reconciliation'],
    backlinks: ['refund', 'order-lifecycle'],
    relations: [{ label: '财务对账单测 (pi)', threadId: 'reconcile' }],
    source: `---\ndomain: Coffee.Order\ntype: contract\n---\n# 财务台账与对账契约\n\n- 写入事件必须携带 \`idempotencyKey\` 与 \`tenantId\`。\n- 退款冲正分录采用负向金额记录，禁止物理删除原支付分录。\n- 每日 02:00 触发 [[reconciliation]] 核对外部渠道批次。`,
    diff: []
  },
  'refund-modal': {
    id: 'refund-modal',
    domainId: 'Coffee.Order',
    categoryName: '交互规范',
    folder: 'docs/ui',
    filename: 'refund-modal.md',
    path: 'docs/ui/refund-modal.md',
    title: '退款审核弹窗规范',
    aliases: ['退款弹窗', 'UI规范'],
    dirty: false,
    outlinks: ['refund'],
    backlinks: ['refund'],
    relations: [{ label: '退款审核弹窗原型 (codex)', threadId: 'modal-proto' }],
    source: `---\ndomain: Coffee.Order\ntype: ui\n---\n# 退款审核弹窗规范\n\n- 输入金额超过可退余额时即时拦截，禁用提交按钮。\n- 提交后进入锁定态，配合 [[refund]] 复合幂等键防止重复点击。`,
    diff: []
  },
  reconciliation: {
    id: 'reconciliation',
    domainId: 'Coffee.Order',
    categoryName: '排障经验',
    folder: 'docs/ops',
    filename: 'reconciliation.md',
    path: 'docs/ops/reconciliation.md',
    title: '外部超时对账排障',
    aliases: ['对账排障', '超时'],
    dirty: false,
    outlinks: ['refund'],
    backlinks: ['ledger-contract'],
    relations: [{ label: '财务对账单测 (pi)', threadId: 'reconcile' }],
    source: `---\ndomain: Coffee.Order\ntype: ops\n---\n# 外部超时对账排障\n\n- 第三方支付网关返回 504 时保留 Unknown 状态，禁止静默重试。\n- 排查时核对 [[refund]] 中的复合幂等键与渠道流水号，错误码映射见 [[gateway-v2-error]]。`,
    diff: []
  },
  pricing: {
    id: 'pricing',
    domainId: 'Coffee.Product',
    categoryName: '业务规则',
    folder: 'docs/product',
    filename: 'pricing.md',
    path: 'docs/product/pricing.md',
    title: 'SPU/SKU 与加料定价规则',
    aliases: ['定价', 'SKU'],
    dirty: false,
    outlinks: ['menu-sync'],
    backlinks: [],
    relations: [],
    source: `---\ndomain: Coffee.Product\ntype: rule\n---\n# SPU/SKU 与加料定价规则\n\n- 最终售价 = 杯型基价 + 加料叠加价，下单时固化为订单快照。\n- 门店调价通过 [[menu-sync]] 下发至 POS。`,
    diff: []
  },
  'menu-sync': {
    id: 'menu-sync',
    domainId: 'Coffee.Product',
    categoryName: '接口合约',
    folder: 'docs/arch',
    filename: 'menu-sync.md',
    path: 'docs/arch/menu-sync.md',
    title: '门店菜单同步接口',
    aliases: ['菜单同步'],
    dirty: false,
    outlinks: [],
    backlinks: ['pricing'],
    relations: [],
    source: `---\ndomain: Coffee.Product\ntype: contract\n---\n# 门店菜单同步接口\n\n- 采用增量版本号拉取，支持门店断网恢复后的幂等重放。`,
    diff: []
  },
  membership: {
    id: 'membership',
    domainId: 'Coffee.Membership',
    categoryName: '业务规则',
    folder: 'docs/product',
    filename: 'membership.md',
    path: 'docs/product/membership.md',
    title: '储值卡与积分抵扣规则',
    aliases: ['储值卡', '积分'],
    dirty: false,
    outlinks: ['refund'],
    backlinks: [],
    relations: [],
    source: `---\ndomain: Coffee.Membership\ntype: rule\n---\n# 储值卡与积分抵扣规则\n\n- 部分退款时按实付比例回退积分与储值余额，联动规则见 [[refund]]。`,
    diff: []
  },
  'device-queue': {
    id: 'device-queue',
    domainId: 'Coffee.Device',
    categoryName: '排障经验',
    folder: 'docs/ops',
    filename: 'device-queue.md',
    path: 'docs/ops/device-queue.md',
    title: '咖啡机制作队列与异常重试',
    aliases: ['制作队列', 'POS重连'],
    dirty: false,
    outlinks: [],
    backlinks: [],
    relations: [],
    source: `---\ndomain: Coffee.Device\ntype: ops\n---\n# 咖啡机制作队列与异常重试\n\n- 硬件离线超过 30 秒自动暂停派单，并在 Touch 屏提示人工接管。`,
    diff: []
  },
  'wl-tech-stack': {
    id: 'wl-tech-stack',
    project: 'workloom',
    domainId: 'Workloom.Core',
    categoryName: '架构文档',
    folder: 'docs/arch',
    filename: '01-technology-stack.md',
    path: 'docs/arch/01-technology-stack.md',
    title: '技术栈与本地运行时选型',
    aliases: ['技术栈', 'FTS5', 'SQLite'],
    dirty: true,
    outlinks: ['wl-workbench'],
    backlinks: [],
    relations: [{ label: '落地 FTS5 中文短词检索 (codex)', threadId: 'wl-fts' }],
    source: `---\ndomain: Workloom.Core\ntype: arch\naliases: [技术栈, FTS5, SQLite]\n---\n# 技术栈与本地运行时选型\n\n- 本地知识索引采用轻量 JS 中文分词预处理，再以 SQLite FTS5 索引正文与 aliases；用“退款”验证短词召回。\n- 多分支并行开发通过 git worktree 物理隔离，工作台交互规范见 [[wl-workbench]]。`,
    diff: [
      { type: 'ctx', text: '  - 本地知识索引采用 JS 中文分词预处理与 SQLite FTS5。' },
      { type: 'add', text: '+ - 多分支并行开发通过 git worktree 物理隔离，按项目独立记忆最近 Worktree。' }
    ]
  },
  'wl-workbench': {
    id: 'wl-workbench',
    project: 'workloom',
    domainId: 'Workloom.Core',
    categoryName: '架构文档',
    folder: 'docs/arch',
    filename: '03-workbench-and-tools.md',
    path: 'docs/arch/03-workbench-and-tools.md',
    title: '统一对话工作台与工具面',
    aliases: ['工作台', 'Composer', 'Worktree'],
    dirty: false,
    outlinks: ['wl-tech-stack'],
    backlinks: ['wl-tech-stack'],
    relations: [{ label: '落地 FTS5 中文短词检索 (codex)', threadId: 'wl-fts' }],
    source: `---\ndomain: Workloom.Core\ntype: arch\naliases: [工作台, Composer, Worktree]\n---\n# 统一对话工作台与工具面\n\n- 44px 全局图标轨 + 224px 可折叠上下文面板，所有项目切换共享级联记忆。\n- 底层运行时与索引方案见 [[wl-tech-stack]]。`,
    diff: []
  }
};

export const globalDocs = {
  'g-idempotency': {
    id: 'g-idempotency',
    categoryName: '工程实践',
    path: '~/.workloom/knowledge/payment-idempotency.md',
    title: '支付幂等与对账通用模式',
    aliases: ['幂等模式', 'ToB支付'],
    source: `# 支付幂等与对账通用模式\n\n- 优先使用业务复合唯一键（如 \`order_id:item_id\`）加数据库唯一索引。\n- 外部网关超时一律落库为 \`Unknown\`，交由异步对账任务闭环，禁止盲目重发扣款/退款。`
  },
  'g-tenant': {
    id: 'g-tenant',
    categoryName: '检查清单',
    path: '~/.workloom/knowledge/tob-tenant-isolation.md',
    title: 'ToB 多租户数据隔离检查清单',
    aliases: ['多租户', '权限隔离'],
    source: `# ToB 多租户数据隔离检查清单\n\n- 所有核心表查询与写入必须显式携带 \`tenantId\`。\n- 导出 CSV 与异步队列任务须二次校验操作者所属租户。`
  },
  'g-playwright': {
    id: 'g-playwright',
    categoryName: '验收规范',
    path: '~/.workloom/knowledge/playwright-baseline.md',
    title: 'Playwright 验收基线模板',
    aliases: ['E2E', '截图验收'],
    source: `# Playwright 验收基线模板\n\n- 核心交易弹窗至少覆盖：边界值拦截、并发双击防重、提交后状态刷新 3 个用例。\n- 验收证据须附带关键状态截图与接口断言日志。`
  }
};
