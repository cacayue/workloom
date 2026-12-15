import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Conversation } from "@/features/thread/Threads";
import { threads } from "@/features/thread/api";
import { DelegationContext } from "@/features/thread/delegation-context";
import type { MemberView } from "@/features/thread/delegation-member";
import {
  projectDelegationMembers,
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { getView, useThreadView } from "@/features/thread/thread-store";
import { refreshDelegations, useThreadStream } from "@/features/thread/use-thread-stream";
import { DelegationWorkbench } from "./delegation-workbench";

export function ManagedConversation(props: ComponentProps<typeof Conversation>) {
  const { threadId, active, providers, projectList } = props.model;
  const parent = useThreadView(threadId)?.snapshot;
  const [taskId, setTaskId] = useState<string>();
  const [failure, setFailure] = useState("");
  const [cancelling, setCancelling] = useState(new Set<string>());
  const { t } = useTranslation("errors");
  const rows = parent?.delegations?.items ?? [];
  const baseMembers = projectDelegationMembers(threadId ?? "", rows);
  const displayByChild = new Map(baseMembers.map(item => [item.childThreadId, item.displayName]));
  const tasks = rows.map(row => {
    const title = displayByChild.get(row.childThreadId);
    return row.followUpInputId && !row.title && title ? { ...row, title } : row;
  });
  const count = props.model.initialThread?.pendingRequestCount;
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!threadId || !active || !getView(threadId)?.snapshot.delegations?.items.length) return;
    const controller = new AbortController();
    void refreshDelegations(threadId, controller.signal).catch(error => {
      if (!controller.signal.aborted) setFailure(error instanceof Error ? formatApiFailure(error, t) : t("reconnect"));
    });
    return () => controller.abort();
  }, [active, count, revision, threadId, t]);
  const initialSelected = resolveSelectedMember(baseMembers, taskId);
  const selected = initialSelected ? representativeTaskForMember(initialSelected, tasks) : undefined;
  const member = initialSelected?.childThreadId;
  const child = useThreadStream(member, active && !!selected);
  const result = useQuery({
    queryKey: ["delegation-result", threadId, selected?.id, selected?.boundRunId],
    enabled: !!(active && threadId && selected?.resultReady && selected.boundRunId),
    queryFn: ({ signal }) => threads.delegationResult(threadId!, selected!.id, selected!.boundRunId!, signal),
  });
  const message = (error: unknown) => error instanceof Error ? formatApiFailure(error, t) : t("reconnect");
  const view: MemberView = child.error ? { status: "error", message: message(child.error.cause) }
    : child.snapshot ? { status: "ready", snapshot: child.snapshot, live: child.live ?? null } : { status: "loading" };
  const members = projectDelegationMembers(threadId ?? "", rows, member ? { [member]: view } : undefined);
  const requests = tasks.flatMap(task => (task.pendingRequests ?? [])
    .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
    .map(request => ({ task, request })));
  const results = selected && result.data ? { [selected.id]: result.data } : {};
  async function cancel(id: string) {
    if (!threadId || cancelling.has(id)) return;
    setFailure("");
    setCancelling(previous => new Set(previous).add(id));
    try {
      await threads.cancelDelegation(threadId, id);
      setRevision(value => value + 1);
    } catch (error) {
      setFailure(message(error));
    } finally {
      setCancelling(previous => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
    }
  }
  if (!threadId) return <Conversation {...props} />;
  return <DelegationWorkbench title={parent?.thread.title ?? ""} providers={providers}
    project={projectList.data?.find(project => project.id === parent?.thread.projectId)}
    model={undefined} tasks={tasks} members={members} requests={requests} results={results}
    conversations={member ? { [member]: view } : {}} cancellingIds={cancelling}
    agents={[]} events={[]} fileState={{ status: "unbound" }}
    actionError={(failure || result.error) && <Banner role="alert" tone="amber">{failure || message(result.error)}</Banner>}
    onMemberChange={id => { setFailure(""); setTaskId(id); }} onCancel={cancel} onRetry={() => child.refresh(true)}
    onRespond={async (id, requestId, body) => {
      await threads.respondRequest(id, requestId, body);
      setRevision(value => value + 1);
      if (id === member) child.refresh(true);
    }}
    onFollowUp={async command => {
      setFailure("");
      try {
        const response = await threads.followUp(threadId, command);
        if (response.kind === "accepted") {
          setRevision(value => value + 1);
          child.refresh(true);
          return true;
        }
        setFailure(t("sendCommandConflict"));
      } catch (error) {
        setFailure(message(error));
      }
      return false;
    }}
    renderParent={(dock, onInspect) => <DelegationContext.Provider value={{
      items: tasks, notDispatched: parent?.delegations?.notDispatched ?? [], dock,
      results, requests, cancellingIds: cancelling, onCancel: cancel, onInspect,
    }}>
      <Conversation {...props} />
    </DelegationContext.Provider>} />;
}
