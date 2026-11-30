export const workspaceFiles = [
  { path: 'src/order/RefundService.cs', icon: 'file-code', meta: 'C# · Order' },
  { path: 'src/order/RefundController.cs', icon: 'file-code', meta: 'C# · API' },
  { path: 'tests/RefundServiceTests.cs', icon: 'flask-conical', meta: 'Tests · 8' },
  { path: 'tests/LedgerReconcileTests.cs', icon: 'flask-conical', meta: 'Tests · 6' },
  { path: 'apps/web/RefundModal.tsx', icon: 'layout-template', meta: 'TSX · UI' },
  { path: 'docs/product/refund.md', icon: 'file-text', meta: 'Markdown' }
];

export const workspaceSkills = [
  { name: 'ddd-context-mapper', scope: 'Repo Skill', desc: '梳理限界上下文与聚合根边界' },
  { name: 'unit-test-auto-generator', scope: 'Repo Skill', desc: '生成边界值与幂等回归单测' },
  { name: 'playwright-skill', scope: 'Repo Skill', desc: '端到端截图与交互验证' },
  { name: 'code-smell-detector', scope: 'Global Skill', desc: '静态坏味道与复杂度检查' },
  { name: 'unslop', scope: 'Global Skill', desc: '清理界面冗余装饰与排版打磨' }
];

export const slashCommands = [
  { cmd: '/model', desc: '打开模型、推理强度与权限浮层' },
  { cmd: '/side', desc: '切换右侧工具面板 (Surface)' },
  { cmd: '/compact', desc: '压缩当前对话历史上下文' },
  { cmd: '/clear', desc: '清空当前草稿与附件胶囊' },
  { cmd: '/goal', desc: '跳转到项目与待办目标清单' }
];

export const sampleAttachments = [
  { name: 'refund-payload.json', size: '2.4 KB' },
  { name: 'gateway-timeout-504.log', size: '14.8 KB' },
  { name: 'refund-modal-spec.png', size: '186 KB' }
];
