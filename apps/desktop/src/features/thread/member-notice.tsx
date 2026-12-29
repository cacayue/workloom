import { createContext, useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DelegationSummary, ThreadInput } from "@workloom/contracts";
import { boundMember } from "./composer-options";

interface NoticeScope {
  byTask: Map<string, ThreadInput>;
  inlineId: string | undefined;
  attach: (node: HTMLDivElement | null) => void;
}

const Notices = createContext<NoticeScope | null>(null);

export function useMemberNotices(inputs: readonly ThreadInput[] | undefined, tasks: readonly DelegationSummary[] | undefined,
  single: ThreadInput | undefined) {
  const [slot, attach] = useState<HTMLDivElement | null>(null);
  const scope = useMemo(() => {
    const byTask = new Map<string, ThreadInput>();
    for (const input of inputs ?? []) {
      if (input.sourceKind !== "delegation_result") continue;
      for (const binding of input.delegationResults) {
        const task = boundMember(tasks ?? [], binding);
        if (!task) continue;
        const previous = byTask.get(task.id);
        if (!previous || input.status === "queued" ||
          (previous.status !== "queued" && input.createdAt > previous.createdAt)) byTask.set(task.id, input);
      }
    }
    const inlineId = single?.sourceKind === "delegation_result" && single.delegationResults.length === 1
      && !single.lastPreflightError ? single.id : undefined;
    return { byTask, inlineId, attach };
  }, [inputs, tasks, single]);
  // Off-page and collapsed task rows must never take the queue controls with them.
  return { scope, slot: slot && slot.dataset.notice === scope.inlineId ? slot : null };
}

export const MemberNotices = Notices.Provider;


export function MemberNotice({ task }: { task: DelegationSummary }) {
  const scope = useContext(Notices);
  const { t } = useTranslation("workbench");
  const attach = scope?.attach;
  const input = scope?.byTask.get(task.id);
  if (!scope || !input) return null;
  const label = t(input.status === "queued" ? "queuePendingNotice" :
    input.status === "cancelled" ? "queueCancelledNotice" : "queueClaimedNotice");
  if (input.id !== scope.inlineId) return <p className="pl-4 text-xs text-secondary">{label}</p>;
  return <details key={input.id} className="pl-4 text-xs text-secondary">
    <summary className="cursor-pointer py-1">{label}</summary>
    <div data-notice={input.id} ref={attach} />
  </details>;
}
