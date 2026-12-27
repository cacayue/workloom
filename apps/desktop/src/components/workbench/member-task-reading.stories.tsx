import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  delegationMemberSummarySchema, delegationResultViewSchema, delegationSummarySchema, threadsContract,
  type DelegationSummary,
} from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InspectorPanel } from "@/features/inspector/inspector-panel";
import { MemberDisposition } from "@/features/thread/member-disposition";
import { computeMemberIdentityMeta } from "@/features/thread/member-projection";
import { CopyThreadReference } from "@/features/thread/thread-reference";
import { memberTabId } from "@/stores/right-panel-store";
import { STORY_AGENTS } from "@/stories/workbench/delegation-story-fixtures";
import { row } from "@/stories/workbench/story-data";
import { MemberTaskHeading, MemberTaskLink, memberTaskIdentity } from "./member-task-reading";

// Reuse the displayed summaries, dispositions and results from the isolated April history.
const samples = [
  { handle: "d1", title: "结算复核", role: "审核",
    prompt: "华东 · 初次检查：仅核对 EAST-01 出账状态和应付账款。",
    answer: "EAST-01 初审：底表与渠道对账单一致，已交付初审清单。",
    disposition: "adopted", note: "初审清单已用于月报。" },
  { handle: "d2", title: "结算复核", role: "审核",
    prompt: "华北 · 复核 NORTH-02 缺失的退款凭证。按交易编号追溯到账日，注明受阻原因和需要补充的文件。",
    failed: "NORTH-02：缺少 4 月 19 日的退款凭证，需补齐原始对账单。",
    disposition: "rejected", note: "缺少凭证，请补齐后复核。" },
  { handle: "d3", title: "月报交接", role: "整理",
    prompt: "交接 HANDOFF-03：按地区汇总复核表，区分已提交和待处理项目。",
    answer: "HANDOFF-03 交接包已提交给主线程。附件清单：华东初审、华北缺失项、资料索引。" },
  { handle: "d4", title: "结算复核", role: "审核",
    prompt: "华东 · 追问 EAST-04：按原订单、退款方向与结算日核对每一条跨月退款，区分本期已冲销、本期已到账和下期应付三种情况。对照 payment_total、fee_discount 与 refund_total，核对 North A07 回冲批次和原交易号，保留逐笔的时间戳、时区、分币差异、关联凭证与复核责任人。所…",
    answer: "EAST-04 复核表已交付。4 月 30 日冲回 50.00 元，需核对 5 月 2 日到账回执。",
    disposition: "pending_review", note: "请对照 5 月银行回执，再决定是否采用。" },
];

const scenes = ["历史任务", "最新追问", "同名失败", "单人交接", "长成员名"] as const;
type Scene = typeof scenes[number];
const widths = { "窄窗": 316, "默认": 400, "宽栏": 680 };

function replay(longName: boolean) {
  const target = STORY_AGENTS[0]!.selection;
  const tasks = samples.map((sample, i) => {
    const { handle, role, prompt, failed, disposition, note } = sample;
    const at = new Date(Date.UTC(2026, 11, 26, 7, 32, 30 + i * 10)).toISOString();
    return delegationSummarySchema.parse({
      id: handle, handle, role, title: longName && i !== 2 ? "门店月报正式发布前的交易流水及跨期退款复核" : sample.title,
      taskSummary: prompt, parentThreadId: "april", parentRunId: "settlement",
      childThreadId: i === 1 ? "north" : i === 2 ? "handover" : "east", followUpInputId: i === 3 ? "april-follow-up" : null,
      boundRunId: "run-" + handle, boundAttemptId: "attempt-" + handle, requestedTarget: target, actualTarget: target,
      status: failed ? "failed" : "completed", runtimeMode: "read-only", blockedReason: null, resultReady: true,
      errorCode: failed ? "providerError" : null, errorMessage: failed ?? null, consumptionState: failed ? "interrupted_rereadable" : "consumed",
      createdAt: at, updatedAt: at, settledAt: at, readAt: at, consumedAt: failed ? null : at, elapsedMs: 7000,
      ...(disposition && { resultDisposition: { disposition, note, recordedAt: at } }),
    });
  });
  const results = tasks.map((task, i) => delegationResultViewSchema.parse({
    delegationId: task.id, handle: task.handle, status: task.status, resultReady: true, refs: [],
    ...(samples[i]!.answer && { body: samples[i]!.answer }), ...(task.resultDisposition && { resultDisposition: task.resultDisposition }),
  }));
  const members = [...new Set(tasks.map(task => task.childThreadId))].map(id => {
    const group = tasks.filter(task => task.childThreadId === id);
    const last = group.at(-1)!;
    return delegationMemberSummarySchema.parse({ ...last, displayName: last.title, latestHandle: last.handle,
      latestDelegationId: last.id, latestStatus: last.status, taskCount: group.length, latestTaskAt: last.createdAt,
      reuse: { canFollowUp: false, reasonCode: "target_unavailable" },
      tasks: group.map(task => ({ ...task, delegationId: task.id })) });
  });
  const identities = computeMemberIdentityMeta(members, tasks);
  return tasks.map((task, i) => {
    const member = members.find(value => value.childThreadId === task.childThreadId)!;
    const meta = identities.get(member.childThreadId)!;
    const id = memberTabId(member.childThreadId, task.id, task.id !== member.latestDelegationId);
    const thread = threadsContract.snapshot["~orpc"].outputSchema!.parse({
      thread: { ...row, id: task.childThreadId, parentThreadId: "april", title: task.childThreadId === "east" ? "华东初审" : task.title },
      throughSeq: 1, bindings: [], runs: [], attempts: [], pendingRequests: [], history: null,
    }).thread;
    return { task, meta, member, id, thread, result: results[i]!, identity: memberTaskIdentity(member, meta, task) };
  });
}

type Sample = ReturnType<typeof replay>[number];

function PreviousHeading({ sample, heading }: { sample: Sample; heading: React.Ref<HTMLHeadingElement> }) {
  const { task, meta } = sample;
  return <header className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/60 px-3 py-1 text-[11px] text-secondary">
    <h2 ref={heading} tabIndex={-1} data-i18n-preserve className="truncate font-medium text-primary outline-none">{meta.displayName}</h2>
    {meta.disambiguator && <Badge tone="neutral"><span data-i18n-preserve>{meta.disambiguator}</span></Badge>}
    {task.handle !== meta.disambiguator && <span className="ml-auto truncate font-mono text-muted">{task.handle}</span>}
  </header>;
}

function TaskContent({ current, related, next, inspect }: {
  current: Sample; related: readonly DelegationSummary[]; next: boolean; inspect: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const { task, thread, result, identity, meta } = current;
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(task.id);
  useLayoutEffect(() => {
    if (previous.current !== task.id) heading.current?.focus({ preventScroll: true });
    previous.current = task.id;
  }, [task.id]);
  return <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={next ? `候选版 · ${identity.title}` : `当前版 · ${meta.tabTitle}`}>
    {next ? <MemberTaskHeading ref={heading} identity={identity} /> : <PreviousHeading sample={current} heading={heading} />}
    <div key={task.id} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
        <div className="space-y-2">
          <p>{task.taskSummary}</p>
          <details><summary className="cursor-pointer">{t("decisionRuns")}</summary>
            {related.map(item => <p key={item.id}>{item.boundRunId}</p>)}
          </details>
          <p data-i18n-preserve className="whitespace-pre-wrap break-words">{result.body}</p>
          <p className="text-xs text-secondary">{t("decisionRead")} · {task.consumedAt ? t("inspectConsumedShort") : t("decisionUnused")} · {t("decisionUnverified")}</p>
          {related.filter(other => other.id !== task.id).map(other => next
            ? <MemberTaskLink key={other.id} task={other} inspect={inspect} />
            : <Button key={other.id} onClick={() => inspect(other.id)}>{other.taskSummary}</Button>)}
        </div>
        <CopyThreadReference thread={thread} projectName="门店结算" />
        {result.resultDisposition && <MemberDisposition disposition={result.resultDisposition} />}
        {task.errorMessage && <p role="alert" className="text-danger">{task.errorMessage}</p>}
      </div>
    </div>
  </section>;
}

function Panel({ group, initial, width, next }: {
  group: Sample[]; initial: Sample; width: number; next: boolean;
}) {
  const panelId = useId();
  const [opened, setOpened] = useState(group);
  const [active, setActive] = useState<string>(initial.id);
  const current = opened.find(item => item.id === active) ?? opened[0];
  if (!current) return <Button onClick={() => { setOpened(group); setActive(initial.id); }}>重新打开</Button>;
  const inspect = (taskId: string) => {
    const selected = group.find(item => item.task.id === taskId);
    if (!selected) return;
    if (!opened.some(item => item.id === selected.id)) setOpened([...opened, selected]);
    setActive(selected.id);
  };
  // The application mounts one inspector. Name each copy for side-by-side review.
  return <div className="relative h-[604px]" onFocusCapture={event => {
    // Only the historical side lacks the inspector's group reveal on keyboard focus.
    if (!next && event.target.parentElement?.querySelector(":scope > [data-inspector-tab]")) event.stopPropagation();
  }} ref={container => {
    const inspector = container?.querySelector<HTMLElement>('[role="complementary"]');
    if (!inspector) return;
    inspector.id = panelId;
    inspector.setAttribute("aria-labelledby", `${panelId}-side ${panelId}`);
  }}>
    <span className="sr-only" id={`${panelId}-side`}>{next ? "候选版" : "当前版"}</span>
    <InspectorPanel open width={width} overlayHeight={604} activeMemberVisible
      tabs={opened.map(({ id, task, member, identity, meta }) => ({
        id, kind: "member", childThreadId: task.childThreadId,
        title: next ? identity.title : meta.tabTitle,
        subtitle: next ? identity.subtitle : meta.disambiguator ?? task.handle,
        ...(task.id !== member.latestDelegationId && { delegationId: task.id }),
      }))}
      activeTabId={current.id} fileContents={{}} onChangeViewMode={() => {}}
      onSelectTab={setActive} onClosePanel={() => setOpened([])}
      onCloseTab={id => setOpened(opened.filter(item => item.id !== id))}
      memberContent={<TaskContent current={current} related={group.map(item => item.task)} next={next} inspect={inspect} />}
    />
  </div>;
}

type Size = keyof typeof widths;

function Review() {
  const [scene, setScene] = useState<Scene>("历史任务");
  const [size, setSize] = useState<Size>("窄窗");
  const width = widths[size];
  const records = replay(scene === "长成员名");
  const initial = records[scene === "同名失败" ? 1 : scene === "单人交接" ? 2 : scene === "最新追问" ? 3 : 0]!;
  const group = records.filter(item => item.task.childThreadId === initial.task.childThreadId).reverse();
  return <TooltipProvider><main className="min-h-screen bg-canvas px-2 py-5 text-primary sm:px-4">
    <div className="mx-auto" style={{ maxWidth: width * 2 + 24 }}>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading">成员任务</h1>
        <div className="w-40">
          <Select size="sm" aria-label="场景" value={scene} onValueChange={setScene} options={scenes.map(value => ({ value, label: value }))} />
        </div>
        <SegmentedControl size="sm" aria-label="面板宽度" value={size} onValueChange={setSize}
          options={(Object.keys(widths) as Size[]).map(value => ({ value, label: `${value} ${widths[value]}` }))} />
      </header>
      <div key={scene} className="flex flex-wrap justify-center gap-6">
        {["当前版", "候选版"].map((name, index) => <section key={name} aria-label={name} className="min-w-0 max-w-full" style={{ width }}>
          <h2 className="mb-2 text-ui text-secondary">{name}</h2>
          <Panel group={group} initial={initial} width={width} next={index === 1} />
        </section>)}
      </div>
    </div>
  </main></TooltipProvider>;
}

export default { title: "Design-Only/Member Task Reading", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
export const BeforeAfter: StoryObj<typeof Review> = {};
