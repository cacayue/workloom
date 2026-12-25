import { useRightPanelStore } from "@/stores/right-panel-store";
import { ReviewRun } from "@/lib/review-slots";
import { useContext } from "react";
import { requestDockHeight } from "@/features/thread/request-dock-height";
import { isAccessDenied } from "@/features/thread/thread-failure";
import { RUNTIME_ERROR_CODES, type ThreadSnapshotWithHistory, type DelegationSummary, type PendingRequest, type RespondRuntimeRequestBody } from "@workloom/contracts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, FileText } from "lucide-react";
import { ApiClientError } from "@/api/orpc-client";
import { Button } from "@/components/ui/button";
import { type AnswerDrafts, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import { isDelegationActive } from "@/lib/delegation-format";
import { WorkingBoardWorkbench } from "./working-board";
import { DelegationWorkbench, type DelegationWorkbenchProps } from "./delegation-workbench";

type Task = DelegationSummary;
type Entry = { thread: string; request: PendingRequest; task?: Task };
const identity = ({ thread, request }: Entry) => JSON.stringify([thread, request.attemptId, request.id]);
const version = (entry: Entry) => JSON.stringify([identity(entry), entry.task?.id, entry.task?.boundRunId, entry.request]);
const name = (task: Task) => task.title || task.role || task.handle;
type Outcome = "checking" | "pending" | "gone" | "replaced" | "unverified" | "sending" | "expired" | "missing" | "unknown" | "allowed" | "declined" | "answered" | "cancelled";
const outcomeKey = {
  checking: "decisionReading", pending: "decisionStillPending", gone: "decisionGone", replaced: "decisionReplaced",
  unverified: "decisionInconclusive", sending: "decisionSending", expired: "decisionExpired", missing: "decisionMissing", unknown: "decisionUnknown",
  allowed: "decisionAllowed", declined: "decisionDeclined", answered: "decisionAnswered", cancelled: "decisionCancelled",
} as const;
type Receipt = { entry: Entry; outcome: Outcome };

export interface DecisionProps extends Omit<DelegationWorkbenchProps, "renderParent" | "requests" | "onRespond"> {
  state: "ready" | "loading" | "error" | "revoked";
  workingBoard?: React.ComponentProps<typeof WorkingBoardWorkbench>["board"];
  parentReady?: boolean;
  parentId: string;
  parentRequests: readonly PendingRequest[];
  tasks: readonly Task[];
  retry: () => void;
  onDenied: (thread: string) => void;
  retryAccess?: () => void;
  readCurrent: (thread: string, task?: Task) => Promise<ThreadSnapshotWithHistory>;
  renderParent: (dock: ReactNode, inspect: (id: string) => void, content: ReactNode, pending: NonNullable<DelegationWorkbenchProps["requests"]>) => ReactNode;
  respond?: ((thread: string, id: string, body: RespondRuntimeRequestBody) => Promise<{ status: "resolved" }>) | undefined;
}

export function MemberDecisions(props: DecisionProps) {
  const { t } = useTranslation("workbench");
  if (props.state === "revoked" || props.state === "loading") return <output className="block p-6 text-sm">
    {props.state === "loading" ? t("loading") : t("decisionRevoked")}
    {props.state === "revoked" && props.retryAccess && <Button size="sm" onClick={props.retryAccess}>{t("decisionRetry")}</Button>}
  </output>;
  return <Workspace key={props.parentId} {...props} />;
}

function Workspace({ workingBoard, parentReady = true, parentId, parentRequests, tasks, respond, state, retry, onDenied, readCurrent, renderParent, ...shell }: DecisionProps) {
  const { t } = useTranslation("workbench");
  const [visits, setVisits] = useState(() => new Map<string, Entry>());
  const [receipts, update] = useState(() => new Map<string, Receipt>());
  const [answers, save] = useState(() => new Map<string, AnswerDrafts>());
  const retryFrom = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const inbox = retryFrom.current;
    if (!inbox || state !== "ready") return;
    retryFrom.current = null;
    const target = inbox.querySelector<HTMLElement>("[data-recheck]") ?? inbox;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [state]);
  const locks = useRef(new Set<string>());
  const ordered = tasks.filter(task => task.parentThreadId === parentId)
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const entries = new Map<string, Entry>();
  for (const task of ordered) for (const request of task.pendingRequests ?? []) {
    if (!request.attemptId || request.attemptId !== task.boundAttemptId || !isDelegationActive(task.status)) continue;
    const item = { task, thread: task.childThreadId, request };
    entries.set(identity(item), item);
  }
  for (const request of parentRequests) {
    const item = { thread: parentId, request };
    entries.set(identity(item), item);
  }
  const permitted = (entry: Entry) => entry.thread === parentId || ordered.some(task =>
    task.childThreadId === entry.thread && task.id === entry.task?.id);
  const live = [...entries.values()];
  const versions = new Set(live.map(version));
  const interrupted = [...receipts].filter(([key,item]) =>
    (item.outcome === "checking" || item.outcome === "pending") && (!versions.has(key) || state !== "ready"));
  if (interrupted.length) {
    const next = new Map(receipts);
    for (const [key,item] of interrupted) next.set(key,{ ...item, outcome: "unknown" });
    update(next);
  }
  const keepAnswer = (key: string) => {
    const receipt = receipts.get(key);
    return receipt ? permitted(receipt.entry) && !["answered", "expired", "missing"].includes(receipt.outcome) : versions.has(key);
  };
  if ([...answers.keys()].some(key => !keepAnswer(key))) save(new Map([...answers].filter(([key]) => keepAnswer(key))));
  if ([...visits.values()].some(entry => !permitted(entry))) setVisits(new Map([...visits].filter(([,entry]) => permitted(entry))));
  if ([...receipts.values()].some(item => !permitted(item.entry))) update(new Map([...receipts].filter(([,item]) => permitted(item.entry))));
  const writable = (entry: Entry) => !!respond && (!!entry.task || parentReady) && !!entry.request.attemptId;
  const pending = live.filter(entry => !receipts.has(version(entry)) && writable(entry) && state === "ready");
  const requests = pending.flatMap(({ task, request }) => task ? [{ task, request }] : []);
  function toggle(entry: Entry) {
    const key = version(entry);
    setVisits(previous => {
      const next = new Map(previous);
      if (next.has(key)) next.delete(key);
      else next.set(key,entry);
      return next;
    });
  }
  async function submit(entry: Entry, body: RespondRuntimeRequestBody) {
    const key = version(entry);
    if (!respond || !writable(entry) || locks.current.has(key) || receipts.has(key) || state !== "ready" || body.attemptId !== entry.request.attemptId) return;
    locks.current.add(key);
    update(previous => new Map(previous).set(key,{ entry, outcome: "sending" }));
    let outcome: Outcome;
    try {
      const result = await respond(entry.thread, entry.request.id, body);
      outcome = result.status !== "resolved" ? "unknown" : body.kind !== "approval" ? "answered" :
        body.decision === "decline" ? "declined" : body.decision === "cancel" ? "cancelled" : "allowed";
    } catch (error) {
      if (isAccessDenied(error)) onDenied(entry.thread);
      const code = error instanceof ApiClientError ? error.errorInfo.code : undefined;
      outcome = code === RUNTIME_ERROR_CODES.RequestExpired ? "expired" :
        code === RUNTIME_ERROR_CODES.RequestNotFound ? "missing" : "unknown";
    } finally {
      locks.current.delete(key);
    }
    if (outcome !== "unknown") setVisits(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
    update(previous => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next.set(key,{ entry, outcome });
    });
  }

  async function check(entry: Entry) {
    const key = version(entry);
    const reading: Receipt = { entry, outcome: "checking" };
    update(previous => new Map(previous).set(key,reading));
    let outcome: Outcome = "unverified";
    try {
      const snapshot = await readCurrent(entry.thread, entry.task);
      if (snapshot.thread.id === entry.thread) {
        const same = snapshot.pendingRequests.find(request =>
          request.attemptId === entry.request.attemptId && request.id === entry.request.id);
        outcome = same && version({ ...entry, request: same }) === key ? "pending" :
          snapshot.pendingRequests.some(request => request.id === entry.request.id) ? "replaced" : "gone";
      }
    } catch (error) {
      if (isAccessDenied(error)) onDenied(entry.thread);
      // Other read failures say nothing about the preceding write.
    }
    update(previous => previous.get(key) === reading ? new Map(previous).set(key,{ entry, outcome }) : previous);
  }
  function reopen(entry: Entry) {
    const key = version(entry);
    if (!versions.has(key) || receipts.get(key)?.outcome !== "pending" || state !== "ready") return;
    update(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
    setVisits(previous => new Map(previous).set(key,entry));
  }

  function dock(selected?: Task) {
    const visible = (entry: Entry) => permitted(entry) && (!selected || entry.task?.id === selected.id);
    const rows = new Map(live.filter(visible).map(entry => [version(entry),entry]));
    for (const entry of visits.values()) if (visible(entry) && !rows.has(version(entry))) rows.set(version(entry),entry);
    for (const { entry } of receipts.values()) if (visible(entry)) rows.set(version(entry),entry);
    const count = requests.filter(item => !selected || item.task.id === selected.id).length;
    const parentCount = pending.filter(entry => !entry.task && visible(entry)).length;
    function jump(button: HTMLElement, group: string) {
      const row = button.closest("section")?.querySelector<HTMLElement>('[data-group="' + group + '"]');
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "start" });
    }
    const finished = [...receipts].filter(([key,item]) => rows.has(key) &&
      ["expired", "missing", "allowed", "declined", "answered", "cancelled", "gone", "replaced"].includes(item.outcome));
    const earlier = new Set(finished.slice(0,-1).map(([key]) => key));
    if (!rows.size && state !== "error") return null;
    function renderRow([key,entry]: [string,Entry]) {
      const { request, task } = entry;
      const outcome = receipts.get(key)?.outcome;
      const gone = !versions.has(key);
      const replacement = gone && live.some(item => item.thread === entry.thread && item.request.id === request.id);
      const label = task ? name(task) : t("decisionParent");
      const review = outcome === "unknown" || outcome === "unverified" || outcome === "checking" || outcome === "pending";
      const expanded = visits.has(key);
      const prompt = request.kind === "approval" ? request.prompt : request.questions[0]?.prompt;
      const message = outcome && !(review && gone) ? t(outcomeKey[outcome]) : gone ? t(replacement ? "decisionReplaced" : "decisionGone") :
        !writable(entry) ? t("decisionReadOnly") : undefined;
      return <DecisionRow key={key} approval={request.kind === "approval"} group={pending.includes(entry) ? task ? "member" : "parent" : undefined}
        requestAnchor={!task && !gone ? JSON.stringify([request.attemptId, request.id]) : undefined}
        control={review && !gone && <Button size="sm" disabled={!writable(entry) || state !== "ready" || outcome === "checking"}
          onClick={() => outcome === "pending" ? reopen(entry) : void check(entry)}>
          {t(outcome === "pending" ? "decisionReopen" : "decisionRecheck")}
        </Button>} label={label} message={message} prompt={prompt} expanded={expanded}
        toggle={() => toggle(entry)} locked={!!outcome || gone || !writable(entry)}>
        {expanded && ((!gone && (!message || review)) || (outcome !== "sending" && answers.has(key))) && <RuntimeRequestView key={message ? "preview" : "form"} labelled request={request}
          disabled={state !== "ready" || !!message} source={label} saved={answers.get(key)}
          onDraft={value => save(previous => new Map(previous).set(key,value))}
          onRespond={body => submit(entry,body)} />}
      </DecisionRow>;
    }
    return <section tabIndex={-1} aria-label={t("decisionInbox")} className={requestDockHeight +  " relative z-10 mb-2 rounded-xl border border-hairline bg-surface shadow-sm mx-auto w-full max-w-[792px] overflow-y-auto border-t border-hairline px-2 text-sm"}>
      {state === "error" && <div role="alert">{t("decisionOffline")} <Button onClick={event => { retryFrom.current = event.currentTarget.closest("section"); retry(); }}>{t("decisionRetry")}</Button></div>}
      {(count > 0 || parentCount > 0) && <div data-decision-header="" className="[@media(min-height:640px)]:sticky top-0 z-10 flex gap-3 bg-canvas px-2 py-1 font-medium">
        {count > 0 && <button className="hover:underline" onClick={event => jump(event.currentTarget,"member")}>{t("decisionMembers")} · {count}</button>}
        {parentCount > 0 && <button className="hover:underline" onClick={event => jump(event.currentTarget,"parent")}>{t("decisionParentPending")} · {parentCount}</button>}
      </div>}
      {[...rows].filter(([key]) => !earlier.has(key))
        .sort(([,a],[,b]) => Number(pending.includes(b)) - Number(pending.includes(a)) || Number(!a.task) - Number(!b.task))
        .map(renderRow)}
      {earlier.size > 0 && <details>
        <summary className="cursor-pointer px-2 py-1 text-secondary">{t("decisionEarlier")} · {earlier.size}</summary>
        {[...rows].filter(([key]) => earlier.has(key)).map(renderRow)}
      </details>}
    </section>;
  }
  const workbench: DelegationWorkbenchProps = {
    ...shell, tasks: ordered, requests,
    decisionSurface: { dock,
      state: task => {
        if (requests.some(item => item.task.childThreadId === task.childThreadId)) return t("decisionWaiting");
        const receipt = [...receipts.values()].reverse().find(item => item.entry.task?.id === task.id);
        if (receipt && task.status === "blocked") {
          if (receipt.outcome === "expired" || receipt.outcome === "missing" || receipt.outcome === "gone" || receipt.outcome === "replaced") return t("decisionUnavailable");
          if (["sending","unknown","checking","pending","unverified"].includes(receipt.outcome)) return t("decisionChecking");
          return t("decisionSubmitted");
        }
        return task.status === "blocked" ? t("decisionReadOnly") : undefined;
      },
      detail: (task,inspect) => <div className="space-y-2">
        <p>{task.taskSummary}</p>
        <details><summary className="cursor-pointer">{t("decisionRuns")}</summary>
          {[...new Set(ordered.filter(other => other.childThreadId === task.childThreadId).map(other => other.boundRunId))]
            .map(run => run && <p key={run}>{run}</p>)}
        </details>
        {shell.results?.[task.id]?.refs?.filter((path): path is string => typeof path === "string" && path.endsWith(".html")).map(path =>
          <Button key={path} size="sm" onClick={() => useRightPanelStore.getState().openFileTab(parentId, path, undefined, task.childThreadId)}>{path}</Button>)}
        {task.resultReady && <><p data-i18n-preserve className="whitespace-pre-wrap break-words">{shell.results?.[task.id]?.body}</p>
          <p className="text-xs text-secondary">{task.readAt ? t("decisionRead") : t("decisionUnread")} · {task.consumedAt ? t("inspectConsumedShort") : t("decisionUnused")} · {t("decisionUnverified")}</p></>}
        {ordered.filter(other => other.childThreadId === task.childThreadId && other.id !== task.id).map(other =>
          <Button key={other.id} onClick={() => inspect(other.id)}>{t(other.followUpInputId ? "decisionFollow" : "decisionOriginal")}</Button>)}
      </div> },
    renderParent: (lead,inspect) => renderParent(lead,inspect,
      ordered.some(task => task.resultReady) && <Deliveries tasks={ordered} results={shell.results} inspect={inspect} />,requests),
  };
  return workingBoard ? <WorkingBoardWorkbench {...workbench} board={workingBoard} /> : <DelegationWorkbench {...workbench} />;
}

function DecisionRow({ approval, group, control, label, prompt, message, expanded, locked, toggle, children, requestAnchor }: {
  approval: boolean; group: string | undefined; control: ReactNode;
  label: string; prompt: string | undefined; message: string | undefined; expanded: boolean; locked: boolean;
  toggle: () => void; children: ReactNode; requestAnchor?: string | undefined;
}) {
  const row = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current && (document.activeElement === document.body || row.current?.contains(document.activeElement))) {
      row.current?.focus({ preventScroll: true });
      row.current?.scrollIntoView({ block: "nearest" });
    }
  }, [message]);
  return <div ref={row} data-group={group} data-recheck={control ? "" : undefined} tabIndex={-1} onFocusCapture={event => {
      focused.current = true;
      if (expanded && event.target.matches("button:focus-visible") && !event.target.hasAttribute("aria-expanded")) {
        event.currentTarget.scrollIntoView({ block: "nearest" });
      }
    }}
    onClickCapture={event => {
      if (!approval || !expanded || !(event.target instanceof Element) || !event.target.closest("fieldset button")) return;
      const card = event.currentTarget;
      const dock = card.closest("section");
      if (!dock) return;
      // Scroll margin is spacing, not an obstruction. Only intercept a hidden owner.
      const header = dock.querySelector<HTMLElement>("[data-decision-header]");
      const top = Math.max(dock.getBoundingClientRect().top, header?.getBoundingClientRect().bottom ?? 0);
      const owner = card.querySelector("button[aria-expanded]");
      if (owner && owner.getBoundingClientRect().top < top &&
          card.offsetHeight <= dock.getBoundingClientRect().bottom - top) {
        event.preventDefault();
        event.stopPropagation();
        card.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }}
    onBlurCapture={event => { if (event.relatedTarget && !row.current?.contains(event.relatedTarget)) focused.current = false; }}
    className="[@media(min-height:640px)]:scroll-mt-9 break-words rounded-md border-b border-hairline px-2 py-1.5">
    <button type="button" data-runtime-request={requestAnchor} className="flex w-full items-start gap-2 text-left hover:bg-hover" aria-expanded={expanded} onClick={toggle}>
      <ChevronRight aria-hidden className={expanded ? "mt-0.5 size-4 shrink-0 rotate-90" : "mt-0.5 size-4 shrink-0"} />
      <span className="min-w-0 flex-1"><strong className={locked ? "font-medium" : "font-medium text-amber"}>{label}</strong>
        {!expanded && !message && <span className="block whitespace-pre-wrap">{prompt}</span>}</span>
    </button>
    {message && <output className="block pl-6 text-secondary">{message}</output>}
    {message && expanded && !children && <p className="whitespace-pre-wrap pl-6">{prompt}</p>}
    {control}
    {children}
  </div>;
}

function Deliveries({ tasks, results, inspect }: { tasks: Task[]; results: DecisionProps["results"]; inspect: (id: string) => void }) {
  const { t } = useTranslation("workbench");
  const [comparison, setComparison] = useState<string>();
  const run = useContext(ReviewRun);
  const delivered = tasks.filter(task => task.resultReady && (!run || task.parentRunId === run));
  const comparable = delivered.length === 2 &&
    delivered.every(task => results?.[task.id]?.delegationId === task.id && results[task.id]?.body);
  const pair = JSON.stringify(delivered.map(task => [task.id, task.boundRunId, task.resultDisposition]));
  const compare = comparable && comparison === pair;
  if (!delivered.length) return null;
  return <section className="border-b border-hairline pb-3">
    <h2 className="text-base font-medium">{t("decisionResults")} · {delivered.length}</h2>
    <div className={compare ? "grid gap-4 @min-[660px]:grid-cols-2" : ""}>{delivered.map(task =>
      <div key={task.id} className="min-w-0 break-words py-2">
        <button className="flex w-full items-center gap-2 rounded-md text-left hover:bg-hover" onClick={() => inspect(task.id)}>
          <FileText aria-hidden className="size-4 shrink-0"/><span data-i18n-preserve className="min-w-0 flex-1 font-medium">{name(task)}</span>
          {task.resultDisposition?.candidateRef && <span data-i18n-preserve className="max-w-[45%] break-all font-mono-code text-xs text-secondary">{task.resultDisposition.candidateRef}</span>}
          <ChevronRight aria-hidden className="size-4 shrink-0"/>
        </button>
        <p className="pl-6 text-secondary">{task.resultDisposition?.disposition === "adopted" ? t("delegationDispositionAdopted") :
          task.resultDisposition?.disposition === "rejected" ? t("delegationDispositionRejected") : t("delegationDispositionPending")} {task.resultDisposition?.note}</p>
        {compare && <p data-i18n-preserve className="whitespace-pre-wrap break-words pl-6">{results?.[task.id]?.body}</p>}
      </div>)}</div>
    {comparable && <Button onClick={() => setComparison(compare ? undefined : pair)}>{t(compare ? "decisionClose" : "decisionCompare")}</Button>}
  </section>;
}
