import type { PendingRequest, Run } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { clock } from "./run-evidence";
import type { ReviewActivity } from "./run-review-model";

const toolStatus = { running: "running", completed: "completed", failed: "toolFailed", declined: "toolDeclined" } as const;

function Text({ activity, finished }: { activity: ReviewActivity; finished: boolean }) {
  const { t } = useTranslation("workbench");
  switch (activity.kind) {
    case "tool": {
      const tool = activity.tool;
      if (!tool) return <>{t("reviewToolUnknown")}</>;
      const output = tool.detail?.output;
      return <>
        <span className="block break-words" data-i18n-preserve>{tool.title ?? tool.name}</span>
        <span className="text-meta text-secondary">{t("reviewTool")} · {t(finished && tool.status === "running" ? "reviewToolUnsettled" : toolStatus[tool.status])}
          {tool.detail?.exitCode !== undefined && " · " + t("exitCode", { code: tool.detail.exitCode })}</span>
        {output && <details className="mt-1">
          <summary className="cursor-pointer text-meta">{t("reviewToolResult")}</summary>
          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-subtle p-2 text-meta" data-i18n-preserve>{output}</pre>
        </details>}
      </>;
    }
    case "approval": return <>{t("phaseWaitingApproval")}</>;
    case "question": return <>{t("phaseWaitingAnswer")}</>;
    case "request": return <>{t("reviewRequest")}</>;
    case "reply": return <>{t("reviewReply")}</>;
  }
}

export function RunReviewActivity({ run, items, pending, onLocate }: {
  run: Run; items: readonly ReviewActivity[]; pending?: readonly PendingRequest[] | undefined;
  onLocate?: ((request: PendingRequest) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const recorded = new Set(items.flatMap(item => "request" in item ? [item.request.id] : []));
  function locate(request: PendingRequest) {
    return onLocate && <Button size="sm" variant="outline" className="mt-2" onClick={() => onLocate(request)}>{t("reviewLocateRequest")}</Button>;
  }
  return <section className="py-4" aria-label={t("reviewTrace")}>
    <h3 className="mb-2 font-medium">{t("reviewTrace")}</h3>
    <ol className="divide-y divide-hairline">
      {"startedAt" in run && run.startedAt && <li className="flex justify-between gap-3 py-2">
        <span>{t("reviewStarted")}</span><time dateTime={run.startedAt} className="shrink-0 text-meta tabular-nums text-secondary">{clock(run.startedAt).slice(0, 8)}</time>
      </li>}
      {items.map(item => <li key={item.key} className="py-2">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0"><Text activity={item} finished={"finishedAt" in run} /></div>
          <time dateTime={item.at} className="shrink-0 text-meta tabular-nums text-secondary">{clock(item.at).slice(0, 8)}</time>
        </div>
        {"request" in item && locate(item.request)}
      </li>)}
      {pending?.filter(request => !recorded.has(request.id)).map(request => <li key={request.id} className="py-2">
        <p>{t(request.kind === "approval" ? "phaseWaitingApproval" : "phaseWaitingAnswer")}</p>{locate(request)}
      </li>)}
      {"finishedAt" in run && <li className="flex justify-between gap-3 py-2">
        <span>{t(run.status === "failed" ? "runFailed" : run.status === "cancelled" ? "reviewStopped" : "reviewEnded")}</span>
        <time dateTime={run.finishedAt} className="shrink-0 text-meta tabular-nums text-secondary">{clock(run.finishedAt).slice(0, 8)}</time>
      </li>}
    </ol>
    {!items.length && !pending?.length && !("startedAt" in run) && <p className="text-secondary">{t("reviewNoActivity")}</p>}
  </section>;
}
