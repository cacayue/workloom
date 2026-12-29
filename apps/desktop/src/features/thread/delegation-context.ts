import { createContext, useContext, useMemo, type ContextType, type ReactNode } from "react";
import type { BoardBlock, BoardView, DelegationMemberSummary, DelegationNotDispatched, DelegationSummary, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { TaskControls } from "./delegation-inline-card";
import type { MemberIdentityMeta } from "./member-projection";
import type { RespondProposalFn } from "./proposal-card";

export const DelegationContext = createContext<(TaskControls &
  NonNullable<ThreadSnapshotWithHistory["delegations"]> & {
    dock: ReactNode;
    managesDecisions?: boolean;
    originalMemberAccess?: { restricted: Pick<ReadonlySet<string>, "has">; revoke: (id: string) => void };
    members?: readonly DelegationMemberSummary[] | undefined;
    identityByChild?: ReadonlyMap<string, MemberIdentityMeta> | undefined;
    unreadByChild?: Readonly<Record<string, number>> | undefined;
    activeMemberChildId?: string | null | undefined;
    board?: {
      view: BoardView | "loading" | "error";
      onRespondProposal?: RespondProposalFn | undefined;
      onConflictRefresh?: (() => void) | undefined;
      readOnly?: boolean | undefined;
    } | undefined;
  }) | null>(null);

export type TurnDelegation = {
  delegation: NonNullable<ContextType<typeof DelegationContext>>;
  tasks: DelegationSummary[];
  rejected: DelegationNotDispatched[];
  boardView: BoardView | undefined;
  proposals: BoardBlock[];
};

// Subscribe above the memoized turns. A dock or board update need not rebuild
// historical answers with no task, dispatch failure or proposal of their own.
export function useTurnDelegations() {
  const delegation = useContext(DelegationContext);
  return useMemo(() => {
    const turns = new Map<string, TurnDelegation>();
    if (!delegation) return turns;
    const view = delegation.board?.view;
    const boardView = typeof view === "string" ? undefined : view;
    const forRun = (id: string) => {
      let turn = turns.get(id);
      if (!turn) {
        turn = { delegation, boardView, tasks: [], rejected: [], proposals: [] };
        turns.set(id, turn);
      }
      return turn;
    };
    for (const task of delegation.items) forRun(task.parentRunId).tasks.push(task);
    for (const record of delegation.notDispatched) {
      if (record.parentRunId !== null) forRun(record.parentRunId).rejected.push(record);
    }
    for (const block of boardView?.blocks ?? []) {
      if (block.kind === "proposal") forRun(block.authorRunId).proposals.push(block);
    }
    return turns;
  }, [delegation]);
}
