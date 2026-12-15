import type { MemberDetailResponse, MemberDirectoryResponse } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Conversation } from "@/features/thread/Threads";
import { threads } from "@/features/thread/api";
import { DelegationContext } from "@/features/thread/delegation-context";
import type { MemberView } from "@/features/thread/delegation-member";
import {
  representativeTaskForMember,
  resolveSelectedMember,
} from "@/features/thread/member-projection";
import { formatApiFailure } from "@/features/thread/thread-failure";
import { clearView, getView, useThreadView } from "@/features/thread/thread-store";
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
  const memberDirectory = useQuery<MemberDirectoryResponse>({
    queryKey: ["delegation-members", threadId, revision, parent?.throughSeq, rows.length],
    enabled: !!(active && threadId && rows.length > 0),
    placeholderData: previous => (previous && previous.parentThreadId === threadId ? previous : undefined),
    queryFn: ({ signal }) => threads.members(threadId!, signal),
  });
  const baseMembers = rows.length > 0 ? (memberDirectory.data?.members ?? []) : [];
  const initialSelected = resolveSelectedMember(baseMembers, taskId);
  const member = initialSelected?.childThreadId;
  const selectionScope = active && threadId && member ? `${threadId}\0${member}` : null;
  const [authSession, setAuthSession] = useState(() => ({ scope: selectionScope, nonce: 1 }));
  if (authSession.scope !== selectionScope) {
    setAuthSession(prev => ({ scope: selectionScope, nonce: prev.nonce + 1 }));
  }
  const sessionNonce = authSession.scope === selectionScope ? authSession.nonce : authSession.nonce + 1;
  const cachedChild = useThreadView(member)?.snapshot;
  const memberDetail = useQuery<MemberDetailResponse>({
    queryKey: [
      "delegation-member-detail",
      threadId,
      member,
      sessionNonce,
      revision,
      parent?.throughSeq,
      cachedChild?.thread.activeRun?.status ?? null,
      cachedChild?.inputs?.length ?? 0,
    ],
    enabled: !!(active && threadId && member),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    placeholderData: (previous, previousQuery) => (
      previous &&
      previous.member.childThreadId === member &&
      previousQuery?.queryKey[1] === threadId &&
      previousQuery?.queryKey[3] === sessionNonce
        ? previous
        : undefined
    ),
    queryFn: ({ signal }) => threads.memberDetail(threadId!, member!, signal),
  });
  const detailForSelected = memberDetail.data?.member.childThreadId === member ? memberDetail.data : undefined;
  const detailDenied = Boolean(
    active &&
    threadId &&
    member &&
    (memberDetail.isError || (detailForSelected !== undefined && detailForSelected.readable !== true)),
  );
  const authorizedChild = Boolean(
    active &&
    threadId &&
    member &&
    !memberDetail.isError &&
    detailForSelected?.readable === true,
  );
  const members = detailForSelected
    ? baseMembers.map(item => (item.childThreadId === detailForSelected.member.childThreadId ? detailForSelected.member : item))
    : baseMembers;
  const displayByChild = new Map(members.map(item => [item.childThreadId, item.displayName]));
  const tasks = rows.map(row => {
    const title = displayByChild.get(row.childThreadId);
    return row.followUpInputId && !row.title && title ? { ...row, title } : row;
  });
  const selectedMember = resolveSelectedMember(members, taskId);
  const selected = selectedMember ? representativeTaskForMember(selectedMember, tasks) : undefined;
  const canStreamChild = authorizedChild && !!selected && selected.childThreadId === member;
  useEffect(() => {
    if (detailDenied && member) clearView(member);
  }, [detailDenied, member]);
  const child = useThreadStream(canStreamChild ? member : undefined, canStreamChild);
  const result = useQuery({
    queryKey: ["delegation-result", threadId, selected?.id, selected?.boundRunId],
    enabled: !!(canStreamChild && selected?.resultReady && selected.boundRunId),
    queryFn: ({ signal }) => threads.delegationResult(threadId!, selected!.id, selected!.boundRunId!, signal),
  });
  const message = (error: unknown) => error instanceof Error ? formatApiFailure(error, t) : t("reconnect");
  const view: MemberView = memberDetail.isError
    ? { status: "error", message: message(memberDetail.error) }
    : detailForSelected && !detailForSelected.readable
      ? { status: "error", message: detailForSelected.member.reuse.reasonMessage ?? t("reconnect") }
      : !authorizedChild
        ? { status: "loading" }
        : child.error
          ? { status: "error", message: message(child.error.cause) }
          : child.snapshot
            ? { status: "ready", snapshot: child.snapshot, live: child.live ?? null }
            : { status: "loading" };
  const requests = tasks.flatMap(task => (task.pendingRequests ?? [])
    .filter(request => request.attemptId && request.attemptId === task.boundAttemptId)
    .map(request => ({ task, request })));
  const results = canStreamChild && selected && result.data ? { [selected.id]: result.data } : {};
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
    actionError={(failure || result.error || memberDirectory.error) && <Banner role="alert" tone="amber">{failure || message(result.error ?? memberDirectory.error)}</Banner>}
    onMemberChange={id => { setFailure(""); setTaskId(id); }} onCancel={cancel}
    onRetry={() => {
      if (member) clearView(member);
      setAuthSession(prev => ({ scope: selectionScope, nonce: prev.nonce + 1 }));
      void memberDirectory.refetch();
    }}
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
        void memberDetail.refetch();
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
