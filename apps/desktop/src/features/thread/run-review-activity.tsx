import type { PendingRequest, Run } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { actionLabel, activityGroups } from "./review-actions";
import type { ReviewActivity } from "./run-review-model";

const toolStatus = { running: "running", completed: "completed", failed: "toolFailed", declined: "toolDeclined" } as const;

function Text({ activity, finished }: { activity: ReviewActivity; finished: boolean }) {
  const { t } = useTranslation("workbench");
  switch (activity.kind) {
    case "tool": {
      const tool = activity.tool;
      if (!tool) return <>{t("reviewToolUnknown")}</>;
      return <span data-i18n-preserve>{actionLabel(tool, t)}
        {tool.status !== "completed" && <span className={tool.status === "running" ? "text-secondary" : "text-danger"}>
          {" · "}{t(finished && tool.status === "running" ? "reviewToolUnsettled" : toolStatus[tool.status])}
          {tool.detail?.exitCode !== undefined && " · " + t("exitCode", { code: tool.detail.exitCode })}
        </span>}
      </span>;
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
      {activityGroups(items).map(group => {
        const item = group[0]!;
        if (item.kind === "reply") return null;
        const label = <Text activity={item} finished={"finishedAt" in run} />;
        return <li key={item.key} className="min-w-0 py-2">
          {item.kind === "tool" ? <details>
            <summary className="cursor-pointer break-words marker:text-secondary">{label}
              {group.length > 1 && <span className="text-secondary"> × {group.length}</span>}
            </summary>
            {group.map(entry => <pre key={entry.key} className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-subtle p-2 text-meta" data-i18n-preserve>
              {entry.at + "\n" + JSON.stringify(entry.kind === "tool" ? entry.tool ?? entry.key : entry.key, null, 2)}
            </pre>)}
          </details> : label}
          {"request" in item && locate(item.request)}
        </li>;
      })}
      {pending?.filter(request => !recorded.has(request.id)).map(request => <li key={request.id} className="py-2">
        <p>{t(request.kind === "approval" ? "phaseWaitingApproval" : "phaseWaitingAnswer")}</p>{locate(request)}
      </li>)}
    </ol>
    {!items.some(item => item.kind !== "reply") && !pending?.length && <p className="text-secondary">{t("reviewNoActivity")}</p>}
  </section>;
}
