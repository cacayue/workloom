import {
  boardWriteSchema,
  threadLiveStreamEventSchema,
  workspaceFileReadResponseSchema,
  type BoardBlock,
  type PendingRequest,
  type WorkspaceFileReadResponse,
} from "@workloom/contracts";
import {
  PLAN_COMPLETED_5_OF_5,
  PLAN_RUNNING_1_OF_5,
  buildTraceEntries,
} from "./reply-batch1-fixtures";
import { DEFAULT_DRAFT_TEXT } from "./reply-batch2-fixtures";
import {
  BATCH3_INITIAL_MEMBERS,
  BATCH3_RECIPIENT_OPTIONS,
  PARENT_REPORT_FILE,
} from "./reply-batch3-fixtures";

export type Batch4ScenarioId =
  | "mixed-turn"
  | "revision-and-confirm"
  | "refreshed-confirmed"
  | "artifacts-dedupe"
  | "artifacts-security-and-errors"
  | "execution-done-collapsed";

export interface ProposalVersion {
  readonly block: BoardBlock;
  readonly goal: string;
  readonly steps: readonly string[];
  readonly constraints: readonly string[];
  readonly revisionNote?: string;
}

export type ArtifactKind = "html" | "report" | "image" | "pr";
type ArtifactStatus = "ready" | "auth_expired" | "missing";

export interface Batch4ArtifactItem {
  readonly mentionId: string;
  readonly kind: ArtifactKind;
  readonly title: string;
  readonly pathOrRef: string;
  readonly sourceThreadId: string;
  readonly sourceLabel: string;
  readonly originRunId: string;
  readonly revision?: string;
  readonly status: ArtifactStatus;
  readonly statusReason?: string;
  readonly summary: string;
  readonly file?: WorkspaceFileReadResponse;
  readonly imageDataUrl?: string;
  readonly prMeta?: {
    readonly number: number;
    readonly branch: string;
    readonly provenance: string;
    readonly url: string;
  };
}

export interface DeduplicatedArtifact {
  readonly sourceKey: string;
  readonly item: Batch4ArtifactItem;
  readonly refCount: number;
  readonly mentionIds: readonly string[];
}

export interface PlainPrLinkRef {
  readonly label: string;
  readonly url: string;
  readonly reason: string;
}

export const BATCH4_MAIN_THREAD_ID = "refund";
export const BATCH4_DEFAULT_DRAFT = DEFAULT_DRAFT_TEXT;
export const BATCH4_DEFAULT_RECIPIENT_ID = "child-verify-a";
export const BATCH4_RECIPIENT_OPTIONS = BATCH3_RECIPIENT_OPTIONS;
export const BATCH4_PLAN_RUNNING = PLAN_RUNNING_1_OF_5;
export const BATCH4_PLAN_COMPLETED = PLAN_COMPLETED_5_OF_5;
export const BATCH4_TRACE_ENTRIES = buildTraceEntries({
  step5Failed: false,
  step11Status: "completed",
});

export const BATCH4_SCENARIO_OPTIONS: readonly {
  readonly value: Batch4ScenarioId;
  readonly label: string;
}[] = [
  { value: "mixed-turn", label: "同轮混排 · 清单/方案/进度" },
  { value: "revision-and-confirm", label: "方案修订 · v1 只读与 v2 确认" },
  { value: "refreshed-confirmed", label: "刷新读回 · 已确认不可重提" },
  { value: "artifacts-dedupe", label: "成果去重 · 同名异源与返回" },
  { value: "artifacts-security-and-errors", label: "安全异常 · 失效/禁脚本/普通链" },
  { value: "execution-done-collapsed", label: "完成态 · 5/5 折叠与版本回看" },
];

export const BATCH4_PLAIN_CHECKLIST_MARKDOWN = [
  "先整理这次导出超时排查的核对项：",
  "",
  "- [x] 核对慢查询日志与 `OFFSET` 深翻页耗时",
  "- [ ] 确认最终方案后单独启动修改",
  "- [ ] 复核两位成员的报告与对账截图",
].join("\n");

export const BATCH4_PLAIN_PR_LINK: PlainPrLinkRef = {
  label: "example/workloom#602",
  url: "https://github.com/example/workloom/pull/602",
  reason: "未核实创建状态",
};

const PROPOSAL_V1_MARKDOWN = [
  "目标：消除 10 万行退款导出 CSV 的偶发超时问题。",
  "步骤：1. 将 OFFSET 分页替换为 (created_at, id) 游标；2. 单批设置 30s 超时；3. 失败批次独立重试。",
].join("\n");

const PROPOSAL_V2_MARKDOWN = [
  "目标：消除 10 万行退款导出超时，并在异常时支持安全降级与快速回滚。",
  "步骤：1. 改为 (created_at, id) 游标分批读取（5000 行/批）；2. 单批配置 statement_timeout=30s 与 3 次重试上限；3. 保留旧导出开关并补充压测与回滚说明。",
  "修订说明：按意见补充旧导出开关与财务抽样核对步骤。",
].join("\n");

const PROPOSAL_V1_WRITE = boardWriteSchema.parse({
  requestKey: "req-b4-prop-v1",
  title: "退款导出超时修复方案",
  markdown: PROPOSAL_V1_MARKDOWN,
  kind: "proposal",
  visibility: "shared",
  sources: [{ threadId: BATCH4_MAIN_THREAD_ID, inputId: "in-b4-1" }],
});

const PROPOSAL_V2_WRITE = boardWriteSchema.parse({
  requestKey: "req-b4-prop-v2",
  blockId: "prop-reply-b4",
  baseRevision: 1,
  title: "退款导出超时修复方案",
  markdown: PROPOSAL_V2_MARKDOWN,
  kind: "proposal",
  visibility: "shared",
  sources: [{ threadId: BATCH4_MAIN_THREAD_ID, inputId: "in-b4-2" }],
});

const PROPOSAL_V1_BLOCK: BoardBlock = {
  blockId: "prop-reply-b4",
  revision: 1,
  title: PROPOSAL_V1_WRITE.title,
  markdown: PROPOSAL_V1_WRITE.markdown,
  kind: "proposal",
  ownerThreadId: BATCH4_MAIN_THREAD_ID,
  authorThreadId: BATCH4_MAIN_THREAD_ID,
  authorRunId: "run-b4-plan-1",
  updatedAt: "2026-12-25T08:02:00Z",
  visibility: "shared",
  sources: [{ threadId: BATCH4_MAIN_THREAD_ID, inputId: "in-b4-1", acceptedSeq: 1 }],
  superseded: false,
};

const PROPOSAL_V2_BLOCK: BoardBlock = {
  blockId: "prop-reply-b4",
  revision: 2,
  title: PROPOSAL_V2_WRITE.title,
  markdown: PROPOSAL_V2_WRITE.markdown,
  kind: "proposal",
  ownerThreadId: BATCH4_MAIN_THREAD_ID,
  authorThreadId: BATCH4_MAIN_THREAD_ID,
  authorRunId: "run-b4-plan-2",
  updatedAt: "2026-12-25T08:06:00Z",
  visibility: "shared",
  sources: [{ threadId: BATCH4_MAIN_THREAD_ID, inputId: "in-b4-2", acceptedSeq: 2 }],
  supersedes: { blockId: "prop-reply-b4", revision: 1 },
  superseded: false,
};

export function buildInitialProposals(withRevision: boolean): readonly ProposalVersion[] {
  const v1Block: BoardBlock = withRevision
    ? { ...PROPOSAL_V1_BLOCK, superseded: true }
    : PROPOSAL_V1_BLOCK;
  const v1: ProposalVersion = {
    block: v1Block,
    goal: "消除 10 万行退款导出 CSV 的偶发超时问题。",
    steps: [
      "将 OFFSET 分页替换为 (created_at, id) 游标分批读取。",
      "为单批查询设置 statement_timeout = 30s。",
      "失败批次独立重试，上限 3 次。",
    ],
    constraints: ["不影响在途导出任务", "保持 CSV 字段顺序不变"],
  };
  if (!withRevision) return [v1];
  const v2: ProposalVersion = {
    block: PROPOSAL_V2_BLOCK,
    goal: "消除 10 万行退款导出超时，并补充应急回滚与财务抽样核对。",
    steps: [
      "改为 (created_at, id) 游标分批读取（5000 行/批）。",
      "为单批查询配置 statement_timeout = 30s 与 3 次重试上限。",
      "保留旧版导出开关，上线后通知财务完成首轮抽样对账。",
    ],
    constraints: ["不影响在途导出任务", "保留旧版应急回滚开关"],
    revisionNote: "已补充旧版导出开关与财务抽样核对步骤。",
  };
  return [v1, v2];
}

export function buildNextProposalVersion(
  prev: readonly ProposalVersion[],
  feedback: string,
): readonly ProposalVersion[] {
  const latest = prev.at(-1)!;
  const nextRevision = latest.block.revision + 1;
  const supersededPrev = prev.map((entry) => ({
    ...entry,
    block: { ...entry.block, superseded: true },
  }));
  const write = boardWriteSchema.parse({
    requestKey: `req-b4-prop-v${nextRevision}`,
    blockId: latest.block.blockId,
    baseRevision: latest.block.revision,
    title: latest.block.title,
    markdown: `${latest.block.markdown}\n修订意见（v${nextRevision}）：${feedback}`,
    kind: "proposal",
    visibility: "shared",
    sources: [{ threadId: BATCH4_MAIN_THREAD_ID, inputId: `in-b4-${nextRevision}` }],
  });
  const nextBlock: BoardBlock = {
    ...latest.block,
    revision: nextRevision,
    markdown: write.markdown,
    authorRunId: `run-b4-plan-${nextRevision}`,
    updatedAt: new Date().toISOString(),
    supersedes: { blockId: latest.block.blockId, revision: latest.block.revision },
    superseded: false,
  };
  return [
    ...supersededPrev,
    {
      block: nextBlock,
      goal: latest.goal,
      steps: [...latest.steps, `补充：${feedback}`],
      constraints: latest.constraints,
      revisionNote: feedback,
    },
  ];
}

export function buildProposalConfirmRequest(
  revision: number,
): Extract<PendingRequest, { kind: "approval" }> {
  const event = threadLiveStreamEventSchema.parse({
    type: "live.request",
    threadId: BATCH4_MAIN_THREAD_ID,
    pendingRequests: [
      {
        id: `req-prop-confirm-v${revision}`,
        attemptId: `plan-attempt-v${revision}`,
        providerSessionId: "session-main-b4",
        providerTurnId: `turn-b4-v${revision}`,
        status: "pending",
        kind: "approval",
        prompt: `采用「退款导出超时修复方案」v${revision}`,
        allowedDecisions: ["accept", "decline"],
      },
    ],
  });
  if (event.type !== "live.request") {
    throw new Error("Expected live.request for proposal confirmation");
  }
  const req = event.pendingRequests[0]!;
  if (req.kind !== "approval") {
    throw new Error("Expected approval request");
  }
  return req;
}

const SVG_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="400" viewBox="0 0 840 400">
    <rect width="840" height="400" fill="#181715"/>
    <rect x="28" y="28" width="784" height="344" rx="14" fill="#23211e" stroke="#3a3630"/>
    <text x="54" y="68" fill="#ece6dc" font-family="system-ui,sans-serif" font-size="18" font-weight="600">10 万行退款导出耗时对比</text>
    <text x="54" y="94" fill="#9e988e" font-family="system-ui,sans-serif" font-size="13">单位：秒（压测环境，单批 5000 行）</text>
    <text x="54" y="160" fill="#c9c2b8" font-family="system-ui,sans-serif" font-size="14">改前（OFFSET）</text>
    <rect x="200" y="138" width="520" height="32" rx="6" fill="#6f4139"/>
    <text x="734" y="160" fill="#f3a698" font-family="monospace" font-size="14">48.0s</text>
    <text x="54" y="228" fill="#c9c2b8" font-family="system-ui,sans-serif" font-size="14">改后（游标分页）</text>
    <rect x="200" y="206" width="68" height="32" rx="6" fill="#425d49"/>
    <text x="282" y="228" fill="#8fd3a4" font-family="monospace" font-size="14">6.2s</text>
    <rect x="54" y="276" width="232" height="68" rx="10" fill="#1c1a17" stroke="#332f29"/>
    <text x="74" y="304" fill="#9e988e" font-family="system-ui,sans-serif" font-size="12">单批超时上限</text>
    <text x="74" y="328" fill="#ece6dc" font-family="monospace" font-size="16">30s</text>
    <rect x="304" y="276" width="232" height="68" rx="10" fill="#1c1a17" stroke="#332f29"/>
    <text x="324" y="304" fill="#9e988e" font-family="system-ui,sans-serif" font-size="12">失败重试上限</text>
    <text x="324" y="328" fill="#ece6dc" font-family="monospace" font-size="16">3 次 / 批</text>
    <rect x="554" y="276" width="232" height="68" rx="10" fill="#1c1a17" stroke="#332f29"/>
    <text x="574" y="304" fill="#9e988e" font-family="system-ui,sans-serif" font-size="12">去重键</text>
    <text x="574" y="328" fill="#ece6dc" font-family="monospace" font-size="16">refund_id</text>
  </svg>`,
)}`;

const MEMBER_A = BATCH3_INITIAL_MEMBERS[0]!;
const MEMBER_B = BATCH3_INITIAL_MEMBERS[1]!;

const AUDIT_HTML_PLACEHOLDER = workspaceFileReadResponseSchema.parse({
  path: "audit-access-log.html",
  mimeType: "text/html",
  sizeBytes: 1,
  content: "",
});

export const BATCH4_RAW_ARTIFACTS: readonly Batch4ArtifactItem[] = [
  {
    mentionId: "m-html-main",
    kind: "html",
    title: "report.html",
    pathOrRef: "report.html",
    sourceThreadId: BATCH4_MAIN_THREAD_ID,
    sourceLabel: "主线程",
    originRunId: "run-turn-2",
    revision: "rev-2",
    status: "ready",
    summary: "导出耗时对比与排查汇总",
    file: PARENT_REPORT_FILE,
  },
  {
    mentionId: "m-html-member-a",
    kind: "report",
    title: "report.html",
    pathOrRef: "report.html",
    sourceThreadId: MEMBER_A.childThreadId,
    sourceLabel: `${MEMBER_A.title} · ${MEMBER_A.roleBadge}`,
    originRunId: MEMBER_A.runId,
    revision: "rev-a1",
    status: "ready",
    summary: "移动端汇总表对齐与滚动复核",
    file: MEMBER_A.report,
  },
  {
    mentionId: "m-html-member-a-dup",
    kind: "report",
    title: "report.html",
    pathOrRef: "report.html",
    sourceThreadId: MEMBER_A.childThreadId,
    sourceLabel: `${MEMBER_A.title} · ${MEMBER_A.roleBadge}`,
    originRunId: MEMBER_A.runId,
    revision: "rev-a1",
    status: "ready",
    summary: "移动端汇总表对齐与滚动复核",
    file: MEMBER_A.report,
  },
  {
    mentionId: "m-html-member-b",
    kind: "report",
    title: "report.html",
    pathOrRef: "report.html",
    sourceThreadId: MEMBER_B.childThreadId,
    sourceLabel: `${MEMBER_B.title} · ${MEMBER_B.roleBadge}`,
    originRunId: MEMBER_B.runId,
    revision: "rev-b1",
    status: "ready",
    summary: "历史文档改名与游标补丁复核",
    file: MEMBER_B.report,
  },
  {
    mentionId: "m-image-shot",
    kind: "image",
    title: "export-summary.png",
    pathOrRef: "docs/assets/export-summary.png",
    sourceThreadId: BATCH4_MAIN_THREAD_ID,
    sourceLabel: "主线程",
    originRunId: "run-turn-2",
    revision: "img-2",
    status: "ready",
    summary: "10 万行导出耗时前后对比",
    imageDataUrl: SVG_DATA_URL,
  },
  {
    mentionId: "m-pr-verified",
    kind: "pr",
    title: "PR #557 · 退款导出超时与重试",
    pathOrRef: "pull/557",
    sourceThreadId: BATCH4_MAIN_THREAD_ID,
    sourceLabel: "GitHub · milestone/m1.10",
    originRunId: "run-turn-2",
    revision: "pr-557",
    status: "ready",
    summary: "游标分页、30s 超时与批次重试改动",
    prMeta: {
      number: 557,
      branch: "milestone/m1.10",
      provenance: "样例回执（未核实远端创建）",
      url: "https://github.com/example/workloom/pull/557",
    },
  },
  {
    mentionId: "m-report-auth-expired",
    kind: "report",
    title: "audit-access-log.html",
    pathOrRef: "audit-access-log.html",
    sourceThreadId: "child-restricted-9",
    sourceLabel: "财务审计会话",
    originRunId: "run-r-9",
    status: "auth_expired",
    statusReason: "授权已过期或无读取权限，无法预览。",
    summary: "授权已过期或无读取权限，无法预览。",
    file: AUDIT_HTML_PLACEHOLDER,
  },
  {
    mentionId: "m-image-missing",
    kind: "image",
    title: "previous-export-shot.png",
    pathOrRef: "docs/assets/previous-export-shot.png",
    sourceThreadId: BATCH4_MAIN_THREAD_ID,
    sourceLabel: "历史轮",
    originRunId: "run-turn-1",
    status: "missing",
    statusReason: "历史截图已清理，无法加载。",
    summary: "历史截图已清理，无法加载。",
  },
];

export function artifactSourceKey(item: Batch4ArtifactItem): string {
  return `${item.kind}:${item.sourceThreadId}:${item.pathOrRef}:${item.revision ?? "latest"}`;
}

/** Deduplicates repeated mentions of the exact same source while preserving same-name items from different sources. */
export function dedupeArtifacts(items: readonly Batch4ArtifactItem[]): readonly DeduplicatedArtifact[] {
  const indexByKey = new Map<string, number>();
  const out: {
    sourceKey: string;
    item: Batch4ArtifactItem;
    refCount: number;
    mentionIds: string[];
  }[] = [];
  for (const item of items) {
    const key = artifactSourceKey(item);
    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      const target = out[existingIdx]!;
      target.refCount += 1;
      target.mentionIds.push(item.mentionId);
      continue;
    }
    indexByKey.set(key, out.length);
    out.push({ sourceKey: key, item, refCount: 1, mentionIds: [item.mentionId] });
  }
  return out;
}
