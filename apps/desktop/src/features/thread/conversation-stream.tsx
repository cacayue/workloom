import { Collapsible } from "@base-ui/react/collapsible";
import { Brain, Eye, FilePenLine, Terminal, Search, Globe, Wrench, ChevronRight } from "lucide-react";
import { Fragment, memo, type ReactNode, useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { normalizeModelSelection, type ServerProvider } from "@workloom/contracts";
import type { ModelSelection, Attempt, Run, SessionNotice, ThreadHistoryReasoning, ThreadToolCall, ThreadLiveSnapshot, ThreadHistoryMessage, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { getApiErrorMessage } from "@/api/error-message";
import { StatusDot } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { threads } from "./api";

const runLabels = { queued: "排队中", running: "运行中", succeeded: "已完成", failed: "运行失败", cancelled: "已取消" } as const;
const nativeLabels = { completed: "已完成", interrupted: "已中断", cancelled: "已取消", failed: "运行失败" } as const;
const lossLabels = { ackLost: "未收到启动回执", streamLost: "运行连接已中断", hostRestart: "Host 已重启" } as const;
const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "medium" });

function recordedModel(providers: readonly ServerProvider[], selection: ModelSelection) {
  return providers.find(p => p.instanceId === selection.instanceId)?.models.find(m => m.slug === selection.model);
}

const optionLabels = new Map(Object.entries({ reasoningEffort: "推理强度", serviceTier: "服务档位" }));
const valueLabels = new Map(Object.entries({ low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高", default: "默认", priority: "优先", true: "开", false: "关" }));

function selectionChange(providers: readonly ServerProvider[], before?: ModelSelection, after?: ModelSelection) {
  if (!before || !after) return "";
  const model = recordedModel(providers, after);
  const changes: string[] = [];
  if (before.instanceId !== after.instanceId) changes.push(`实例：${before.instanceId} → ${after.instanceId}`);
  if (before.model !== after.model) changes.push(`模型：${recordedModel(providers, before)?.name ?? before.model} → ${model?.name ?? after.model}`);
  if (changes.length) return changes.join("；");
  const from = normalizeModelSelection(before, model);
  const to = normalizeModelSelection(after, model);
  const ids = new Set([...(before.options ?? []), ...(after.options ?? []), ...(from.options ?? []), ...(to.options ?? [])].map(o => o.id));
  for (const id of ids) {
    const descriptor = model?.capabilities?.optionDescriptors?.find(d => d.id === id);
    const value = (s: ModelSelection) => s.options?.find(o => o.id === id)?.value;
    const label = (v: ReturnType<typeof value>) => v === undefined ? "默认"
      : valueLabels.get(String(v).toLowerCase()) ?? (descriptor?.type === "select" && descriptor.options.find(o => o.id === v)?.label || String(v));
    const old = value(descriptor ? from : before), next = value(descriptor ? to : after);
    if (old !== next && label(old) !== label(next)) changes.push(`${optionLabels.get(id) ?? descriptor?.label ?? id}：${label(old)} → ${label(next)}`);
  }
  return changes.join("；");
}

function attemptLabel(attempt: Attempt) {
  if (attempt.native.kind === "terminal") return nativeLabels[attempt.native.outcome];
  if (attempt.release) return "已人工解除";
  if (attempt.dispatch.kind === "notSent") return "未派发";
  if (attempt.dispatch.kind === "rejected") return "派发被拒绝";
  if (attempt.dispatch.loss) return lossLabels[attempt.dispatch.loss.reason];
  if (attempt.cancellation?.delivery === "rejected") return "停止被拒绝";
  if (attempt.cancellation?.delivery === "unconfirmed") return "停止未确认";
  return attempt.native.kind === "identified" ? "已启动" : "等待启动回执";
}

function runElapsed(run: Run) {
  if (!("finishedAt" in run) || !run.startedAt) return null;
  const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000));
  return duration(seconds);
}

function duration(seconds: number) {
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

const phases = { preparing: "准备中", thinking: "思考中", tool: "执行工具中", responding: "回复中", waiting_request: "等待确认" };

const WorkingTime = memo(function WorkingTime({ start }: { start: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  return <span className="tabular-nums"> · 已耗时 {duration(seconds)}</span>;
});

function RunRow({ live, run, attempts, stopping, needsReview }: {
  live: ThreadLiveSnapshot | null; run: Run; attempts: readonly Attempt[]; stopping: boolean; needsReview: boolean;
}) {
  const label = needsReview ? "待核对" : stopping ? "中断中" : runLabels[run.status];
  const elapsed = runElapsed(run);
  const context = run.firstContext;
  return (
    <Collapsible.Root>
      <div className="flex items-center gap-1.5 text-xs text-secondary">
        <StatusDot tone={needsReview ? "amber" : run.status === "running" ? "sage" : run.status === "failed" ? "danger" : "muted"} pulse={run.status === "running" && !stopping} />
        <span>{live && !stopping && !needsReview && !elapsed ? phases[live.phase] : label}{elapsed && ` · 耗时 ${elapsed}`}{!needsReview && !elapsed && (live || run.status === "running") && <WorkingTime start={live?.startedAt ?? ("startedAt" in run ? run.startedAt : undefined) ?? run.createdAt} />}</span>
        <Collapsible.Trigger className="group min-h-6 min-w-6 ml-1.5 inline-flex items-center gap-0.5 text-muted hover:text-primary">运行详情
          <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </Collapsible.Trigger>
      </div>
      {run.status === "failed" && !needsReview && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-danger">{run.error.message}</p>}
      <Collapsible.Panel className="mt-1 space-y-1 border-l border-hairline py-1 pl-3 font-mono-code text-[11px]/5 text-secondary">
        <p>Run <span className="text-primary">{run.id}</span> · <time dateTime={run.createdAt}>{dateTime.format(new Date(run.createdAt))}</time></p>
        {context && <p>{context.selection.instanceId} · {context.selection.model}
          {context.checkout?.branch && ` · ${context.checkout.branch}`}</p>}
        {context?.checkout && <p>{context.checkout.root}</p>}
        {attempts.map(attempt => <p key={attempt.id}>
          Attempt <span className="text-primary">{attempt.id}</span> · {attemptLabel(attempt)}
        </p>)}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

const toolIcons = { read: Eye, edit: FilePenLine, command: Terminal, search: Search, web: Globe, mcp: Wrench, other: Wrench };

function ToolTimeline({ calls }: { calls: ThreadToolCall[] }) {
  if (!calls.length) return null;
  const rows = calls.map(call => {
    const Icon = toolIcons[call.actionKind ?? "other"];
    const detail = call.detail;
    const body = [detail?.command, detail?.inputSummary, detail?.output, detail?.diff,
      detail?.additions !== undefined && `+${detail.additions}`, detail?.deletions !== undefined && `−${detail.deletions}`,
      detail?.exitCode !== undefined && `退出码 ${detail.exitCode}`].filter(Boolean).join("\n");
    const summary = (call.title ?? call.name).replace(/\s+/g, " ");
    const content = <>
      <Icon aria-hidden="true" className={`size-4 shrink-0 ${call.status === "running" ? "motion-safe:animate-pulse" : ""}`} />
      <span className="min-w-0 truncate" title={call.title ?? call.name}>{summary}</span>
      {call.status === "running" && <span className="sr-only">运行中</span>}
      {(call.status === "failed" || call.status === "declined") && <span className="shrink-0 text-danger">{call.status === "failed" ? "失败" : "已拒绝"}</span>}
    </>;
    return body ? <Collapsible.Root key={call.toolCallId}>
      <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm py-0.5 text-left hover:text-primary">
        {content}
        <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <pre className="my-1 max-h-64 overflow-auto rounded-md bg-subtle p-2 font-mono-code text-[12px]">{body}</pre>
      </Collapsible.Panel>
    </Collapsible.Root> : <div key={call.toolCallId} className="flex max-w-full items-center gap-2 py-0.5">{content}</div>;
  });
  const failed = calls.filter(call => call.status === "failed" || call.status === "declined").length;
  return <section aria-label="工具操作" className="space-y-1 text-[13px] text-secondary">
    {calls.length > 3 && calls.every(call => call.status !== "running")
      ? <Collapsible.Root>
          <Collapsible.Trigger className="group min-h-6 min-w-6 inline-flex max-w-full items-center gap-1.5 rounded-sm py-0.5 text-left hover:text-primary">
            <span>已结束 {calls.length} 项工具操作{failed > 0 && ` · ${failed} 项未成功`}</span>
            <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-1 space-y-1 border-l border-hairline pl-3">{rows}</Collapsible.Panel>
        </Collapsible.Root>
      : rows}
  </section>;
}

function MessageBody({ text }: { text: string }) {
  return <div className="space-y-2 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3
    [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em]
    [&_h1]:text-lg [&_h2]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_li]:my-0.5
    [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5
    [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-subtle [&_pre]:p-2.5 [&_pre_code]:px-0
    [&_table]:block [&_table]:overflow-x-auto [&_:is(th,td)]:border [&_:is(th,td)]:border-hairline [&_:is(th,td)]:px-2">
    <Markdown components={{ h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6" }} skipHtml remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{text}</Markdown>
  </div>;
}

type DisplayMessage = Pick<ThreadHistoryMessage, "messageId" | "role" | "text"> & { instance: string };

function renderMessage({ messageId, instance, role, text }: DisplayMessage, modelName?: string) {
  return <div key={`${instance}:${messageId}`} className={role === "user" ? "ml-auto w-fit max-w-[80%] rounded-xl bg-subtle px-3 py-2" : "space-y-1.5"}>
    {role === "assistant" && modelName && <p className="font-mono-code text-[11px] text-secondary">{modelName}</p>}
    <MessageBody text={text} />
  </div>;
}

export function DraftConversation({ projectName, fallbackProject, contextDisabled, onSelectProject, onStarterPrompt }: {
  projectName: string | undefined;
  fallbackProject: { id: string; name: string } | undefined;
  contextDisabled: boolean;
  onSelectProject: (projectId: string | null) => void;
  onStarterPrompt: (text: string) => void;
}) {
  const starterPrompts = projectName
    ? [`梳理 ${projectName} 当前分支的核心改动`, `检查 ${projectName} 的目录结构与关键入口`, "排查一个具体问题并给出修复方案"]
    : ["帮我梳理一个技术方案与边界条件", "对比两种架构选型的取舍与风险", "解释一段报错日志并定位根因"];

  return (
  <div className="my-auto space-y-5 py-10 text-center">
    <div className="space-y-1.5">
      <h1 className="text-[20px]/7 font-semibold tracking-tight text-primary">
        {projectName ? `在 ${projectName} 中要做什么？` : "有什么可以帮忙？"}
      </h1>
      {projectName ? (
        <button type="button" disabled={contextDisabled} onClick={() => onSelectProject(null)}
          className="text-[12px] text-muted transition-colors hover:text-primary disabled:opacity-50">
          或无项目自由对话
        </button>
      ) : fallbackProject && (
        <button type="button" disabled={contextDisabled} onClick={() => onSelectProject(fallbackProject.id)}
          className="text-[12px] text-muted transition-colors hover:text-primary disabled:opacity-50">
          绑定到 {fallbackProject.name}
        </button>
      )}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
      {starterPrompts.map(text => (
        <button key={text} type="button" onClick={() => onStarterPrompt(text)}
          className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-[12px] text-primary transition-colors hover:border-strong hover:bg-hover">
          {text}
        </button>
      ))}
    </div>
  </div>
  );
}

export function PendingConversationMessage({ runId, text }: { runId: string; text: string }) {
  return renderMessage({ instance: "", messageId: runId, role: "user", text });
}

export function ConversationStream({ providers, notices, live, snapshot, isStopping, pendingMessage }: {
  providers: readonly ServerProvider[];
  live: ThreadLiveSnapshot | null;
  notices: readonly SessionNotice[];
  snapshot: ThreadSnapshotWithHistory;
  isStopping: (run: Run) => boolean;
  pendingMessage: { runId: string; text: string } | undefined;
}) {
  const { thread, runs, attempts, history } = snapshot;
  const multiple = new Set(runs.flatMap(r => r.firstContext ? [JSON.stringify([r.firstContext.selection.instanceId, r.firstContext.selection.model])] : [])).size > 1;
  const runsByTurn = new Map<string, string>();
  const attemptsByRun = new Map<string, Attempt[]>();
  const turnKey = (instance: string, turn: string) => `${instance}\0${turn}`;
  for (const attempt of attempts) {
    const group = attemptsByRun.get(attempt.runId);
    if (group) group.push(attempt);
    else attemptsByRun.set(attempt.runId, [attempt]);
    if (attempt.native.kind !== "unobserved") runsByTurn.set(turnKey(attempt.instanceId, attempt.native.turnId), attempt.runId);
  }

  for (const message of live?.streamingMessages ?? []) if (live) runsByTurn.set(turnKey(live.providerId, message.providerTurnId), live.runId);
  const toolsByRun = new Map<string, Map<string, ThreadToolCall>>();
  for (const call of live?.toolCalls ?? []) if (live) runsByTurn.set(turnKey(live.providerId, call.providerTurnId), live.runId);
  const reasoningsByRun = new Map<string, Map<string, ThreadHistoryReasoning>>();
  function addReasoning(runId: string, item: ThreadHistoryReasoning) {
    const group = reasoningsByRun.get(runId) ?? new Map<string, ThreadHistoryReasoning>();
    group.set(item.reasoningId, item);
    reasoningsByRun.set(runId, group);
  }
  for (const item of live?.reasonings ?? []) if (live) runsByTurn.set(turnKey(live.providerId, item.providerTurnId), live.runId);
  const messagesByRun = new Map<string, DisplayMessage[]>();
  const withoutRun: DisplayMessage[] = [];
  for (const entry of history ?? []) {
    if (entry.status !== "available") continue;
    const instance = entry.binding.instanceId;
    for (const call of entry.value.toolCalls) {
      const run = runsByTurn.get(turnKey(instance, call.providerTurnId));
      if (!run) continue;
      const calls = toolsByRun.get(run) ?? new Map<string, ThreadToolCall>();
      calls.set(call.toolCallId, call);
      toolsByRun.set(run, calls);
    }
    for (const item of entry.value.reasonings ?? []) {
      const run = runsByTurn.get(turnKey(instance, item.providerTurnId));
      if (run) addReasoning(run, item);
    }
    for (const message of entry.value.messages) {
      const runId = runsByTurn.get(turnKey(instance, message.providerTurnId));
      const item = { ...message, instance };
      if (!runId) withoutRun.push(item);
      else {
        const group = messagesByRun.get(runId);
        if (group) group.push(item);
        else messagesByRun.set(runId, [item]);
      }
    }
  }

  if (live) for (const item of live.reasonings ?? []) addReasoning(live.runId, item);
  return <>
    {notices.map(n => <Banner key={n.noticeId} tone={n.level === "warning" ? "amber" : n.level === "error" ? "danger" : "neutral"} role={n.level === "info" ? "note" : "alert"}>
      <strong>{n.title}</strong><p className="whitespace-pre-wrap break-words">{n.message}</p>
    </Banner>)}
    {history?.map(entry => entry.status === "unavailable" && (
      <Banner key={entry.binding.instanceId} tone="amber" role="alert">{entry.binding.instanceId} 的历史暂不可读：{entry.message}</Banner>
    ))}
    {withoutRun.map(m => renderMessage(m))}
    {runs.map((run, index) => {
      const change = selectionChange(providers, runs[index - 1]?.firstContext?.selection, run.firstContext?.selection);
      const current = live?.runId === run.id ? live : null;
      const tools = toolsByRun.get(run.id) ?? new Map<string, ThreadToolCall>();
      for (const call of current?.toolCalls ?? []) tools.set(call.toolCallId, call);
      const messages = [...(messagesByRun.get(run.id) ?? [])];
      for (const message of current?.streamingMessages ?? []) {
        if (!current) continue;
        const index = messages.findIndex(m => m.instance === current.providerId && m.role === "assistant" && m.messageId === message.messageId);
        const item = { ...message, instance: current.providerId };
        if (index < 0) messages.push(item);
        else messages[index] = item;
      }
      const firstReply = messages.findIndex(message => message.role === "assistant");
      const split = firstReply < 0 ? messages.length : firstReply;
      const order = new Map<string, number>();
      for (const entry of [...(snapshot.timelineByRun?.[run.id] ?? []), ...(current?.timelineOrder ?? [])])
        order.set(entry.kind + ":" + entry.refId, entry.seq);
      const rows: { id: string; process: boolean; node: ReactNode }[] = [];
      for (const item of reasoningsByRun.get(run.id)?.values() ?? []) rows.push({
        id: "reasoning:" + item.reasoningId, process: true, node: <Collapsible.Root key={item.reasoningId}>
          <Collapsible.Trigger className="group min-h-6 min-w-6 flex max-w-full items-center gap-2 rounded-sm text-left text-xs text-secondary hover:text-primary">
            <Brain className="size-4 shrink-0" aria-hidden="true" /><span className="shrink-0">{item.streaming ? "正在思考" : "思考过程"}</span>
            <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
            {item.text.trim() && <span className="truncate">{item.text.trimStart().split("\n", 1)[0]}</span>}
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-2 whitespace-pre-wrap break-words border-l border-hairline pl-3 text-sm text-secondary">{item.text}</Collapsible.Panel>
        </Collapsible.Root>
      });
      for (const call of tools.values()) rows.push({ id: "tool_call:" + call.toolCallId, process: true, node: <ToolTimeline calls={[call]} /> });
      for (const message of messages.slice(split)) rows.push({ id: message.role + "_message:" + message.messageId, process: false, node: renderMessage(message, multiple && run.firstContext ? recordedModel(providers, run.firstContext.selection)?.name ?? run.firstContext.selection.model : undefined) });
      rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
      const content: ReactNode[] = [];
      for (let i = 0; i < rows.length;) {
        const first = rows[i++]!;
        if (!first.process) { content.push(first.node); continue; }
        const group = [first];
        while (rows[i]?.process) group.push(rows[i++]!);
        if (group.length === 1) { content.push(<Fragment key={first.id}>{first.node}</Fragment>); continue; }
        const active = !("finishedAt" in run);
        content.push(<Collapsible.Root key={first.id + active} defaultOpen={active}>
          <Collapsible.Trigger className="group min-h-6 min-w-6 flex items-center gap-1.5 text-xs text-secondary hover:text-primary">
            查看 {group.length} 步过程 <ChevronRight className="size-3 group-data-[panel-open]:rotate-90" />
          </Collapsible.Trigger>
          <Collapsible.Panel className="mt-2 space-y-2 border-l border-hairline pl-3">
            {group.map(row => <Fragment key={row.id}>{row.node}</Fragment>)}
          </Collapsible.Panel>
        </Collapsible.Root>);
      }
      return <Fragment key={run.id}>
        {change && <div className="text-xs text-secondary">{change}</div>}
        {messages.slice(0, split).map(m => renderMessage(m))}
        {pendingMessage?.runId === run.id && !messages.some(message => message.role === "user") && <PendingConversationMessage {...pendingMessage} />}
        <RunRow live={current} run={run} attempts={attemptsByRun.get(run.id) ?? []} stopping={isStopping(run)}
          needsReview={thread.block?.kind === "needsReconciliation" && thread.block.runId === run.id} />
        {content}
      </Fragment>;
    })}
    {pendingMessage && !runs.some(run => run.id === pendingMessage.runId) && <PendingConversationMessage {...pendingMessage} />}
  </>;
}

export function Reconciliation({ id, block, onReleased }: {
  id: string;
  block: Extract<NonNullable<ThreadSnapshotWithHistory["thread"]["block"]>, { kind: "needsReconciliation" }>;
  onReleased: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function release() {
    setPending(true);
    setError("");
    try {
      await threads.release(id, block.attemptId);
      setOpen(false);
      onReleased();
    } catch (error) {
      setError(getApiErrorMessage(error, "解除失败"));
    } finally {
      setPending(false);
    }
  }

  return (
    <aside className="space-y-2 rounded-lg border border-hairline bg-surface p-3" aria-label="派发待核对">
      <h2 className="flex items-center gap-2 text-[13px] font-semibold"><StatusDot tone="amber" />派发待核对</h2>
      <p className="text-[12px] text-secondary">{lossLabels[block.loss.reason]}。原回合可能仍在运行；核对前，不能发送新消息。</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono-code text-[11px] text-secondary">Run {block.runId}</p>
        <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => { setError(""); setOpen(true); }}>人工解除…</Button>
      </div>
      <Dialog title="确认人工解除" description="解除后可以发送新消息，但不会停止或重试原回合。请先核对原回合，避免重复执行。"
        open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
        {error && <Banner role="alert" tone="danger">{error}</Banner>}
        <div className="flex justify-end">
          <Button variant="outline" disabled={pending} onClick={() => void release()}>{pending ? "正在解除…" : "确认解除"}</Button>
        </div>
      </Dialog>
    </aside>
  );
}
