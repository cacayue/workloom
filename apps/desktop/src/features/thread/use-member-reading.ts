import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { isMemberDetailDenied, isMemberReadRejected } from "@/api/member-access";
import { checkedHistory, threads } from "./api";
import { getView } from "./thread-store";
import { isThreadRevoked } from "./thread-failure";

// A fresh visit must not inherit a previous grant, even for A → B → A.
export function useMemberReading(parent: string | undefined, child: string | undefined, delegation: string | undefined) {
  const scope = child ? JSON.stringify([parent, child, delegation]) : null;
  const [visit, setVisit] = useState({ scope, generation: 0 });
  if (visit.scope !== scope) setVisit({ scope, generation: visit.generation + 1 });
  const generation = visit.scope === scope ? visit.generation : visit.generation + 1;
  const access = useQuery({
    queryKey: ["member-access", parent, child, delegation, generation],
    enabled: !!parent && !!child,
    gcTime: 0,
    retry: false,
    // Index invalidations are immediate; also cover silent loss of access.
    refetchInterval: 3000,
    queryFn: async ({ signal, client, queryKey }) => {
      const detail = await threads.memberAccess(parent!, child!, delegation, signal);
      const target = detail.member;
      if (target.parentThreadId !== parent || target.childThreadId !== child ||
          (delegation && !target.tasks.some(task => task.delegationId === delegation))) {
        throw new Error("Unexpected member binding");
      }
      // Continue directly to the cursor check instead of mounting an intermediate
      // loading view. A background poll must not re-admit the active stream.
      const cached = !isMemberDetailDenied(detail) && client.getQueryData(queryKey) === undefined
        ? getView(target.childThreadId) : undefined;
      const grant = cached && !cached.seeded && !cached.settling
        ? new WeakRef(await checkedHistory(target.childThreadId, signal, cached.snapshot))
        : undefined;
      return { detail, grant };
    },
  });
  const detail = access.data?.detail;
  const identity = detail?.member;
  const readable = detail && !access.isError && !isMemberDetailDenied(detail);
  const eligibility = useQuery({
    queryKey: ["member-reuse", parent, child, generation, identity?.latestDelegationId, identity?.latestStatus],
    enabled: !!readable,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => threads.memberReuse(parent!, child!, signal),
  });
  const denied = (!delegation && isThreadRevoked(access.error)) || isMemberReadRejected(access.error) || (detail && isMemberDetailDenied(detail)) ||
    isMemberReadRejected(eligibility.error) || eligibility.data?.reasonCode === "caller_not_authorized";
  const member = useMemo(() => readable && identity && !denied ? {
    ...identity,
    reuse: eligibility.isSuccess ? eligibility.data : { canFollowUp: false as const },
  } : undefined, [readable, identity, denied, eligibility.isSuccess, eligibility.data]);
  return {
    denied,
    error: access.error,
    grant: readable ? access.data?.grant : undefined,
    member,
    eligibility,
    retry: () => setVisit(previous => ({ scope, generation: previous.generation + 1 })),
  };
}
