import { useTranslation } from "react-i18next";
import { Activity, ArrowLeft, ChevronRight, CircleAlert, CircleCheck, FileClock, LoaderCircle, Terminal, X } from "lucide-react";
import { type ComponentProps, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { JobView, BackgroundJob as Job } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { WorkingBoardWorkbench } from "./working-board";

type Action = "stop" | "restart" | "retry";
type Props = Omit<ComponentProps<typeof WorkingBoardWorkbench>, "jobs" | "renderParent"> & {
  renderConversation: (content: (thread: string, run: string) => ReactNode, dock: ReactNode, inspect: (id: string) => void) => ReactNode;
  jobs: readonly Job[] | "loading" | "error";
  refresh: () => void;
  threadId: string;
  execute: (threadId: string, id: string, action: Action) => Promise<void>;
  snapshots: JobView["snapshots"];
  snapshot?: ReactNode;
  live?: ReactNode;
  deleted?: boolean;
};
const active = (job: Job) => ["ready", "running", "starting"].includes(job.status);

export function BackgroundJobs(props: Props) {
  return <ThreadJobs key={props.threadId} {...props} />;
}

function ThreadJobs({ threadId, jobs, refresh, execute, snapshots, snapshot, live, deleted, renderConversation, ...workbench }: Props) {
  const { t } = useTranslation("workbench");
  const labels = { completed: t("jobsCompleted"), ready: t("jobsReady"), running: t("jobsRunning"), failed: t("jobsFailed"), stopped: t("jobsStopped"), unknown: t("jobsUnknown"), starting: t("jobsStarting") };
  const [page, setPage] = useState<"list" | "log" | "live" | "snapshot" | null>(null);
  const [id, select] = useState("");
  const [confirmation, confirm] = useState<Action | null>(null);
  const [fromList, setFromList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const rows = typeof jobs === "string" ? [] : jobs.filter(job => job.threadId === threadId);
  const current = rows.find(job => job.id === id);
  const count = rows.filter(active).length;
  const warning = jobs === "error" || rows.some(job => job.status === "failed" || job.status === "unknown");
  const saved = snapshots.find(item => item.id === id);
  const visible = count > 0 || warning || jobs === "loading" || !!page;
  useLayoutEffect(() => {
    if (page) heading.current?.focus();
    else if (opener.current) {
      const target = opener.current.isConnected ? opener.current : document.getElementById("jobs-entry") ?? document.getElementById("jobs-message");
      target?.focus();
    }
  }, [page, confirmation]);
  function navigate(next: typeof page, job?: Job) {
    if (busy) return;
    if (!page) opener.current = document.activeElement as HTMLElement;
    if (job) select(job.id);
    confirm(null);
    setError(false);
    setFromList(false);
    setPage(next);
  }
  async function run(action: Action) {
    setBusy(true);
    setError(false);
    try {
      await execute(threadId, id, action);
      confirm(null);
      if (fromList) { setPage("list"); setFromList(false); }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  function launch(job: Job, label: string) {
    if (!job.preview || job.status !== "ready") return null;
    return live ? <Button variant="outline" onClick={() => navigate("live", job)}>{label}</Button>
      : <a href={job.preview} target="_blank" rel="noreferrer" className="rounded-md border border-hairline px-2 py-1 text-xs hover:bg-hover">{label}</a>;
  }
  function group(title: string, items: readonly Job[]) {
    if (!items.length) return null;
    return <section className="mb-6">
      <h3 className="mb-2 text-xs font-medium text-secondary">{title}</h3>
      <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface">
        {items.map(job => <div key={job.id} className="flex items-center gap-2 p-3">
          <button className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left" onClick={() => navigate("log", job)}>
            <Status job={job} />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block break-words font-medium">{job.name}</span>
              <span className="block break-all text-xs text-secondary">{labels[job.status]} · {job.preview ?? job.tree}</span>
              {job.status === "failed" && job.reason && <span className="block text-xs text-danger">{job.reason}</span>}
            </span>
          </button>
          {job.status === "ready" && job.preview
            ? launch(job, t("jobsOpen"))
            : <Button onClick={() => navigate("log", job)}>{job.status === "failed" ? t("jobsReason") : t("jobsLog")}</Button>}
          {active(job) && <Button variant="danger" aria-label={`${t("jobsStop")} ${job.name}`} onClick={() => {
            navigate("log", job);
            setFromList(true);
            confirm("stop");
          }}>{t("jobsStop")}</Button>}
        </div>)}
      </div>
    </section>;
  }
  const panel = page && <section aria-label={t("jobsDetails")} className="workspace-inspector flex h-full flex-col bg-canvas text-sm text-primary">
    <header className="flex min-h-10 items-center gap-2 border-b border-hairline px-3">
      {page !== "list" && page !== "snapshot" && <Button size="iconSm" aria-label={t("jobsBack")} disabled={busy} onClick={() => navigate("list")}><ArrowLeft /></Button>}
      <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 truncate font-medium outline-none">
        {page === "list" ? t("jobsTitle") : page === "snapshot" ? saved?.name ?? t("jobsVersion") : page === "live" ? t("jobsLive") : confirmation ? t("jobsConfirm") : t("jobsLogs")}
      </h2>
      <Button aria-label={t("jobsClose")} size="iconSm" disabled={busy} onClick={() => navigate(null)}><X /></Button>
    </header>
    <div className="min-h-0 flex-1 overflow-auto p-4">
      {page === "list" ? jobs === "loading" ? <output>{t("jobsLoading")}</output> : jobs === "error" ?
        <p role="alert">{t("jobsError")}<Button variant="outline" onClick={refresh}>{t("jobsReload")}</Button></p> :
        !rows.length ? <p>{t("jobsEmpty")}</p> : group(t("jobsCurrent"), rows) :
        page === "snapshot" ? !saved ? <p>{t("jobsRemoved")}</p> : snapshot ??
          <iframe title={saved.name} sandbox="allow-scripts" className="h-full w-full bg-white" src={saved.url} /> :
        !current ? <p>{t("jobsMissing")}</p> : page === "live" && current.status === "ready" ? live :
        <div className="space-y-4 break-words">
          <div><h3 className="font-medium">{current.name}</h3>
            <p className="mt-1 break-all text-xs text-secondary">{t("jobsCurrent")} · {current.tree}</p>
          </div>
          <output className="flex gap-2"><Status job={current} />{labels[current.status]}</output>
          <pre className="overflow-auto whitespace-pre-wrap break-all rounded-lg border border-hairline bg-surface p-3 font-mono text-xs leading-6">{current.log}</pre>
          {current.status === "unknown" ? <p>{t("jobsUnverified")}</p> :
            confirmation ? <>
              <p>{t(confirmation === "stop" ? "jobsStopImpact" : "jobsRestartImpact", { name: current.name })}</p>
              <Button disabled={busy} onClick={() => { if (fromList) navigate("list"); else confirm(null); }}>{t("jobsCancel")}</Button>
              <Button variant="danger" disabled={busy} onClick={() => void run(confirmation)}>{busy ? t("jobsPending") : t(confirmation === "stop" ? "jobsConfirmStop" : "jobsConfirmRestart")}</Button>
            </> : <div className="flex gap-2">
              {active(current) && <Button variant="outline" disabled={busy} onClick={() => confirm("stop")}>{t("jobsStop")}</Button>}
              <Button variant="secondary" disabled={busy} onClick={() => active(current) ? confirm("restart") : void run("retry")}>{busy ? t("jobsRetrying") : active(current) ? t("jobsRestart") : t("jobsRetry")}</Button>
            </div>}
          {error && <p role="alert">{t("jobsActionError")}</p>}
        </div>}
    </div>
  </section>;
  return <WorkingBoardWorkbench {...workbench} {...(visible && { jobs: {
    close: () => navigate(null), panel,
    entry: (compact: boolean) => <div className={compact ? "" : "p-2"}>
      <Button id="jobs-entry" aria-expanded={!!page} className={compact ? "" : "w-full justify-start text-sm text-primary"} onClick={() => navigate("list")}>
        <Activity />{t("jobsTitle")}{count > 0 && <span className="text-secondary">{count}</span>}
        {warning && <CircleAlert aria-label={t("jobsAlert")} className="text-danger" />}
        {!compact && <ChevronRight className="ml-auto text-secondary" />}
      </Button>
    </div>,
  } })} renderParent={(dock, inspect) => renderConversation((owner, runId) => {
    if (threadId !== owner) return null;
    const tasks = rows.filter(job => job.runId === runId);
    const versions = snapshots.filter(item => item.runId === runId);
    if (!tasks.length && !versions.length && !deleted && !snapshot) return null;
    return <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface text-sm">
      {(tasks.length > 0 || typeof jobs === "string" || !!snapshot) && <div className="flex flex-wrap items-center gap-2 p-3">
        <Terminal className="size-4" /><span className="min-w-0 flex-1 break-words">{tasks.length > 1 ? t("jobsTitle") + " · " + tasks.length : tasks[0]?.name ?? t("jobsTitle")}</span>
        {tasks.length === 1 && <span className="text-xs text-secondary">{labels[tasks[0]!.status]}</span>}
        <Button onClick={() => navigate("list")}>{t("jobsView")}</Button>
        {tasks.map(job => job.status === "ready" && <span key={job.id}>{launch(job, t("jobsLaunch"))}</span>)}
      </div>}
      {versions.map(item => <div key={item.id} className="flex items-center gap-2 p-3">
        <FileClock className="size-4" /><span className="min-w-0 flex-1 break-words">{item.name}</span>
        <Button variant="outline" onClick={() => { select(item.id); navigate("snapshot"); }}>{t("jobsSaved")}</Button>
      </div>)}
      {deleted && <p className="p-3">{t("jobsDeleted")}</p>}
    </div>;
  }, dock, inspect)} />;
}

function Status({ job }: { job: Job }) {
  const issue = job.status === "failed" || job.status === "unknown";
  const Icon = issue ? CircleAlert : job.status === "ready" ? CircleCheck : job.status === "starting" ? LoaderCircle : Terminal;
  return <Icon aria-hidden className={issue ? "mt-0.5 size-4 shrink-0 text-danger" : "mt-0.5 size-4 shrink-0 text-secondary"} />;
}
