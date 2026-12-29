import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowLeft, ChartNoAxesColumn, FileDiff } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DiffFileBody } from "@/features/inspector/diff-file-body";
import { insightFixtures, type InsightScene } from "./conversation-insight-fixtures";
import { ConversationInsightPanel, type InsightView } from "@/features/thread/conversation-insight-panel";
import { ReplyCompletionLine, ReplyRunSummary } from "@/features/thread/reply-footer";
import { AssistantTurnFooter } from "@/features/thread/assistant-turn-footer";
import { runElapsed } from "@/features/thread/turn-run-details";
import type { TurnFooterFiles } from "@/features/thread/turn-diff-tree-card";
import { RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { TurnDiffTreeCard } from "@/features/thread/turn-diff-tree-card";
import { projectRunReview } from "@/features/thread/run-review-model";
import { ConversationReadFeedback, type ConversationReadState } from "@/features/thread/conversation-read-feedback";
import { useConversationInsights } from "@/features/thread/use-conversation-insights";

type ReadScene = "snapshot" | "access" | "records" | "waiting" | "reading" | "revoked";

type Surface = { kind: "insights"; view: InsightView } | { kind: "diff" } | null;

function StoryInsightPanel({ data, initial, readScene, ...actions }: Pick<React.ComponentProps<typeof ConversationInsightPanel>,
  "onReturn" | "onRequest" | "onMember" | "visible"> & { data: ReturnType<typeof insightFixtures>; initial: InsightView; readScene: ReadScene | undefined }) {
  const [view, setView] = useState(initial);
  const { snapshot, read, readRun, providers } = data;
  const [recordsFailed, setRecordsFailed] = useState(readScene === "records");
  const owner = { threadId: snapshot.thread.id, projectId: snapshot.thread.projectId };
  const reader = useConversationInsights(owner, read, String(snapshot.throughSeq), false);
  const projection = useMemo(() => projectRunReview(snapshot), [snapshot]);
  const latest = snapshot.runs.findLast(run => run.status !== "queued");
  const selected = view.scope === "run" ? view.runId : undefined;
  const round = projection.rounds.find(item => item.executions.some(execution => execution.run.id === selected));
  const execution = round?.executions.find(item => item.run.id === selected);
  return <ConversationInsightPanel owner={owner} reader={reader} read={read} readRun={readRun} providers={providers}
    view={view} onViewChange={setView} progress={recordsFailed ? undefined : projection}
    overview={recordsFailed ? undefined : projection} round={round} execution={execution}
    overviewFallback={recordsFailed ? <ConversationReadFeedback state={{ kind: "failed", stage: "records", retry: () => setRecordsFailed(false) }} /> : undefined}
    latestRunId={recordsFailed ? undefined : latest?.id} latestStartedAt={latest?.startedAt} revision={snapshot.throughSeq} {...actions} />;
}

function Candidate({ scene, runId, initialRead }: { scene: InsightScene; runId?: string; initialRead?: ReadScene }) {
  const { t } = useTranslation("workbench");
  const [readScene, setReadScene] = useState(initialRead);
  const [threadId, setThreadId] = useState("export-main");
  const [surface, setSurface] = useState<Surface>({ kind: "insights", view: runId ? { scope: "run", runId } : { scope: "thread" } });
  const [memberId, setMemberId] = useState<string | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const memberOrigin = useRef<HTMLButtonElement>(null);
  const insights = useRef<HTMLButtonElement>(null);
  const request = useRef<HTMLElement>(null);
  const sideBack = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [initialRunId] = useState(runId);
  const data = useMemo(() => insightFixtures(scene, threadId), [scene, threadId]);
  const { snapshot } = data;
  const member = memberId && data.children[memberId];
  const bodyRead: ConversationReadState | undefined = readScene === "snapshot" || readScene === "access"
    ? { kind: "failed", stage: readScene, retry: () => { setReadScene(undefined); setSurface(null); } }
    : readScene === "reading" || readScene === "waiting" || readScene === "revoked" ? { kind: readScene } : undefined;
  const open = surface !== null && !bodyRead;
  useLayoutEffect(() => {
    if (!open && wasOpen.current) {
      const target = origin.current?.isConnected ? origin.current : insights.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    }
    wasOpen.current = open;
  }, [open]);
  useLayoutEffect(() => {
    if (surface?.kind === "diff" || memberId) sideBack.current?.focus();
    else if (memberOrigin.current) {
      memberOrigin.current.focus({ preventScroll: true });
      memberOrigin.current = null;
    }
  }, [memberId, surface]);

  const show = (next: Surface, from: HTMLElement) => {
    origin.current = from;
    setSurface(next);
  };
  const close = () => setSurface(null);
  const openDiff = (from: HTMLButtonElement) => show({ kind: "diff" }, from);
  const showDiff = surface?.kind === "diff";
  return <main className="flex h-dvh min-w-0 flex-col bg-canvas text-body text-primary">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2">
      <h1 className="text-page-title">{bodyRead ? t("reviewThread") : snapshot.thread.title}</h1>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" data-switch-thread="" onClick={() => {
          setReadScene(undefined);
          setThreadId(threadId === "export-main" ? "export-follow-up" : "export-main");
          setMemberId(null);
          setSurface({ kind: "insights", view: { scope: "thread" } });
          origin.current = null;
        }}>{threadId === "export-main" ? "切到复核对话" : "返回导出对话"}</Button>
        <Button ref={insights} size="sm" data-open-overview="" disabled={!!bodyRead} onClick={event => show({ kind: "insights", view: { scope: "thread" } }, event.currentTarget)}>
          <ChartNoAxesColumn aria-hidden="true" />{t("reviewTitle")}
        </Button>
      </div>
    </header>
    <div className="flex min-h-0 flex-1">
      <section aria-label="对话消息" className={(open ? "hidden lg:block " : "") + "min-w-0 flex-1 overflow-auto bg-surface"}>
        <div className="mx-auto max-w-[46rem] space-y-8 p-5 lg:px-8 lg:py-7">
          {bodyRead ? <ConversationReadFeedback state={bodyRead} /> : snapshot.runs.map((run, index) => {
            const record = data.records.find(item => item.attempt.runId === run.id);
            const reply = record?.messages[0]?.text;
            const prompt = data.prompts[index];
            const duration = runElapsed(run, t);
            const onOpen = () => show({ kind: "insights", view: { scope: "run", runId: run.id } }, document.activeElement as HTMLElement);
            const footer = (files?: TurnFooterFiles) => run.status === "succeeded"
              ? <ReplyCompletionLine files={files} duration={duration} compactDuration={runElapsed(run, t, true)} onOpen={onOpen}
                actions={diffShortcut => <AssistantTurnFooter compact markdown={reply} timestamp={new Date(run.finishedAt).toLocaleString()}
                  details={false} diffShortcut={diffShortcut} />} />
              : <ReplyRunSummary run={run} duration={duration} onOpen={onOpen} />;
            return <article className="space-y-3" key={run.id}>
              {prompt && <p className="ml-auto w-fit max-w-full rounded-xl bg-subtle px-4 py-2.5 [overflow-wrap:anywhere]">{prompt}</p>}
              {reply && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reply}</p>}
              {run.status === "queued" && <p className="text-secondary">{t("queued")}</p>}
              <div className="empty:hidden" data-story-run={run.id} ref={node => {
                if (node && initialRunId === run.id && !origin.current) origin.current = node.querySelector("[data-review]");
              }}>
                {run.id === data.diff.runId ? <TurnDiffTreeCard summary={data.diff} defaultOpen={false} frame={footer}
                  onOpenDiff={openDiff} onSelectFile={(_, from) => openDiff(from)} /> : footer()}
              </div>
            </article>;
          })}
          {!bodyRead && snapshot.pendingRequests.length > 0 && <section ref={request} tabIndex={-1} aria-label="原操作" data-original-request="">
            {snapshot.pendingRequests.map(item => <RuntimeRequestView key={item.id} request={item} disabled />)}
          </section>}
        </div>
      </section>
      {open && surface?.kind === "insights" && <div key={JSON.stringify([threadId, surface.view])}
        hidden={!!member} className="h-full w-full min-w-0 border-l border-hairline lg:w-[440px] [&>aside]:h-full">
        <StoryInsightPanel data={data} visible={!member} readScene={readScene}
          initial={surface.view} onReturn={close} onRequest={() => {
            if (!request.current) return false;
            origin.current = request.current;
            close();
            return true;
          }} onMember={(item, source) => {
            memberOrigin.current = source;
            setMemberId(item.childThreadId);
          }} />
      </div>}
      {(showDiff || member) && <aside aria-label={showDiff ? "文件差异" : "成员对话"} className="flex w-full min-w-0 flex-col border-l border-hairline bg-surface lg:w-[440px]">
        <header className="flex items-center gap-2 border-b border-hairline px-4 py-2">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 text-section">
            {showDiff && <FileDiff aria-hidden="true" className="size-4" />}{showDiff ? "文件差异" : member && member.thread.title}
          </h2>
          <Button ref={sideBack} size="sm" onClick={showDiff ? close : () => setMemberId(null)}>
            <ArrowLeft aria-hidden="true" />{showDiff ? t("reviewBackMessage") : "返回洞察"}
          </Button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
          {showDiff ? data.diff.files.map(file => <div key={file.path} className="space-y-2">
            <p className="break-all font-mono text-meta">{file.path}</p>
            <DiffFileBody file={file} viewMode="unified" payload={{ status: "ready", patch: data.patch.patch }} />
          </div>) : member && member.history?.flatMap(history => history.status === "available" ?
            history.value.messages.map(message => <p key={message.messageId} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>) : [])}
        </div>
      </aside>}
    </div>
  </main>;
}

export default { title: "Design Only/ConversationInsights", component: Candidate,
  parameters: { layout: "fullscreen" } } satisfies Meta<typeof Candidate>;
function story(scene: InsightScene, runId?: string): StoryObj<typeof Candidate> {
  return { args: { scene, ...(runId && { runId }) } };
}
export const Progress = story("progress");
export const NoticeRun = story("progress", "result-notice");
export const Overview = story("overview");
export const CompletedRun = story("overview", "date-review");
export const CancelledRun = story("cancelled", "filename-review");
export const Collaboration = { ...story("collaboration", "date-review"), name: "成员协作（有委派）" };
export const Retry = story("retry", "filename-review");
export const Approval = story("approval", "filename-review");
export const MissingSamples = story("missing");
export const UsageUnknown = story("missing", "filename-review");
export const UsageLoading = story("usage-loading", "date-review");
export const UsageReadFailed = story("usage-read-failed", "date-review");
export const Loading = story("loading");
export const Empty = story("empty");
export const ReadFailed = story("read-failed");
export const Revoked = story("revoked");

export const SnapshotReadFailed: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "snapshot" } };
export const AccessRecheckFailed: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "access" } };
export const WaitingForTranscriptOwner: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "waiting" } };
export const TranscriptReading: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "reading" } };
export const RecordsReadFailed: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "records" } };
export const TranscriptRevoked: StoryObj<typeof Candidate> = { args: { scene: "overview", initialRead: "revoked" } };
